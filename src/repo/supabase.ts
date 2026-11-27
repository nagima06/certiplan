// 실서비스 저장소 — Supabase(PostgreSQL + RLS). 모든 쿼리는 로그인 사용자의 JWT 로 실행되어 본인 데이터만 접근된다.
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import type {
  AppNotification,
  Company,
  CompanyJobRole,
  ExamSchedule,
  Inquiry,
  PlanStatusEvent,
  StudyTimeLog,
  CertificationRelation,
  JobRole,
  StudyScheduleChange,
  Catalog,
  Certification,
  CertificationJobRole,
  CertificationTopic,
  JobPosting,
  Profile,
  StudyPlan,
  StudyTask,
  UserCertification,
  UserData,
} from '../domain/types'
import { RepoError, type PushSubscriptionInput, type Repository, type TaskChangeSet } from './types'

function check<T>(res: { data: T; error: PostgrestError | null }, what: string): T {
  if (res.error) {
    const schemaMissing = ['42703', '42P01', 'PGRST204', 'PGRST205', 'PGRST202'].includes(res.error.code ?? '') || /schema cache|does not exist/.test(res.error.message)
    const msg = schemaMissing
      ? '데이터베이스 업데이트가 필요합니다. 관리자가 supabase/migrations/20261127000000_requirements_v2.sql 을 실행해야 합니다.'
      : res.error.code === '42501' ? '권한이 없습니다.' : res.error.code === '23505' ? '이미 존재하는 데이터입니다.' : res.error.code === '23514' ? `입력값이 규칙에 맞지 않습니다: ${res.error.message}` : res.error.message
    throw new RepoError(`${what} 실패: ${msg}`, res.error)
  }
  return res.data
}

function rows<T>(res: { data: unknown; error: PostgrestError | null }, what: string): T[] {
  return (check(res, what) as T[] | null) ?? []
}

const PROFILE_COLUMNS = 'id, name, major, skill_level, daily_study_minutes, study_weekdays, rest_dates, role, onboarded, auto_reschedule, notification_settings, created_at, grade, primary_job_role_id, weekday_minutes, terms_agreed_at, terms_version'
const TASK_COLUMNS = 'id, plan_id, user_id, topic_id, kind, title, scheduled_date, estimated_minutes, actual_minutes, status, completed_at, origin_task_id, created_at'

export class SupabaseRepository implements Repository {
  readonly mode = 'supabase' as const
  private sb: SupabaseClient
  constructor(sb: SupabaseClient) {
    this.sb = sb
  }

  async loadCatalog(): Promise<Catalog> {
    const [roles, certs, cjr, rel, topics, posts, comps, cjobs, scheds] = await Promise.all([
      this.sb.from('job_roles').select('*').order('sort_order'),
      this.sb.from('certifications').select('*').order('name'),
      this.sb.from('certification_job_roles').select('*'),
      this.sb.from('certification_relations').select('*'),
      this.sb.from('certification_topics').select('*').order('sequence_order'),
      this.sb.from('job_postings').select('*').order('deadline', { ascending: true, nullsFirst: false }),
      this.sb.from('companies').select('*').order('name'),
      this.sb.from('company_job_roles').select('*'),
      this.sb.from('certification_exam_schedules').select('*').order('registration_start'),
    ])
    return {
      jobRoles: rows<JobRole>(roles, '직무 불러오기'),
      certifications: rows<Certification>(certs, '자격증 불러오기').map((c) => ({ ...c, estimated_study_hours: Number(c.estimated_study_hours) })),
      certJobRoles: rows<CertificationJobRole>(cjr, '직무 연관도 불러오기'),
      relations: rows<CertificationRelation>(rel, '자격증 관계 불러오기'),
      topics: rows<CertificationTopic>(topics, '학습 단원 불러오기'),
      jobPostings: rows<JobPosting>(posts, '채용 정보 불러오기'),
      companies: rows<Company>(comps, '기업 정보 불러오기 (마이그레이션 20261127000000 적용 필요)'),
      companyJobRoles: rows<CompanyJobRole>(cjobs, '기업-직무 정보 불러오기'),
      examSchedules: rows<ExamSchedule>(scheds, '접수 일정 불러오기'),
    }
  }

  async loadUserData(userId: string): Promise<UserData> {
    const [profile, roles, ucs, plans, tasks, changes, notis, logs, events, inqs] = await Promise.all([
      this.sb.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle(),
      this.sb.from('user_job_roles').select('job_role_id').eq('user_id', userId),
      this.sb.from('user_certifications').select('*').eq('user_id', userId).order('priority'),
      this.sb.from('study_plans').select('*').eq('user_id', userId),
      this.loadAllTasks(userId),
      this.sb.from('study_schedule_changes').select('*').eq('user_id', userId).order('changed_at', { ascending: false }).limit(50),
      this.sb.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(100),
      this.sb.from('study_time_logs').select('*').eq('user_id', userId).order('created_at').limit(5000),
      this.sb.from('plan_status_events').select('*').eq('user_id', userId).order('occurred_at', { ascending: false }).limit(500),
      this.sb.from('inquiries').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    ])
    return {
      profile: check(profile, '프로필 불러오기') as Profile | null,
      jobRoleIds: rows<{ job_role_id: string }>(roles, '관심 직무 불러오기').map((r) => r.job_role_id),
      userCerts: rows<UserCertification>(ucs, '로드맵 불러오기'),
      plans: rows<StudyPlan>(plans, '학습 계획 불러오기'),
      tasks,
      changes: rows<StudyScheduleChange>(changes, '일정 변경 이력 불러오기'),
      notifications: rows<AppNotification>(notis, '알림 불러오기'),
      timeLogs: rows<StudyTimeLog>(logs, '학습 시간 기록 불러오기'),
      planEvents: rows<PlanStatusEvent>(events, '계획 상태 이력 불러오기'),
      inquiries: rows<Inquiry>(inqs, '문의 불러오기'),
    }
  }

  /** Supabase Data API 는 기본적으로 한 번에 최대 1000행만 돌려주므로 범위를 나눠 모두 불러온다 */
  private async loadAllTasks(userId: string): Promise<StudyTask[]> {
    const PAGE = 1000
    const out: StudyTask[] = []
    for (let from = 0; ; from += PAGE) {
      const res = await this.sb.from('study_tasks').select(TASK_COLUMNS).eq('user_id', userId)
        .order('scheduled_date').order('id').range(from, from + PAGE - 1)
      const page = rows<StudyTask>(res, '학습 항목 불러오기')
      out.push(...page)
      if (page.length < PAGE) return out
    }
  }

  async saveProfile(profile: Profile, jobRoleIds: string[]) {
    const { role: _role, id: _id, created_at: _c, terms_agreed_at, ...fields } = profile
    // 약관 동의 시각은 서버가 기록한다 (클라이언트 시각을 신뢰하지 않음)
    check(await this.sb.rpc('save_profile', { p_profile: { ...fields, terms_agreed: !!terms_agreed_at }, p_job_role_ids: jobRoleIds }), '프로필 저장')
  }

  async upsertUserCerts(ucs: UserCertification[]) {
    if (ucs.length === 0) return
    check(await this.sb.from('user_certifications').upsert(ucs, { onConflict: 'id' }), '로드맵 저장')
  }

  async deleteUserCert(id: string) {
    check(await this.sb.from('user_certifications').delete().eq('id', id), '자격증 삭제')
  }

  async createPlan(plan: StudyPlan, tasks: StudyTask[], archivePlanIds: string[]) {
    if (archivePlanIds.length > 0) {
      check(await this.sb.from('study_plans').update({ status: 'archived' }).in('id', archivePlanIds), '기존 계획 보관')
      check(await this.sb.from('study_tasks').update({ status: 'skipped' }).in('plan_id', archivePlanIds).eq('status', 'pending'), '기존 계획 작업 정리')
    }
    check(await this.sb.from('study_plans').insert(plan), '학습 계획 저장')
    try {
      await this.applyTaskChanges({ upserts: tasks, deletes: [] })
    } catch (e) {
      await this.sb.from('study_plans').delete().eq('id', plan.id) // 작업 저장 실패 시 계획도 되돌림
      throw e
    }
  }

  async updatePlan(plan: StudyPlan) {
    const { id, user_id: _u, created_at: _c, ...fields } = plan
    check(await this.sb.from('study_plans').update(fields).eq('id', id), '학습 계획 수정')
  }

  async updateTask(task: StudyTask) {
    const { id, user_id: _u, plan_id: _p, created_at: _c, ...fields } = task
    check(await this.sb.from('study_tasks').update(fields).eq('id', id), '학습 항목 저장')
  }

  async applyTaskChanges(set: TaskChangeSet) {
    check(await this.sb.rpc('apply_task_changes', { p_upserts: set.upserts, p_deletes: set.deletes, p_change: set.change ?? null }), '일정 변경 저장')
  }

  async addNotifications(_userId: string, ns: AppNotification[]) {
    if (ns.length === 0) return []
    const res = await this.sb.from('notifications').upsert(ns, { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true }).select('*')
    return rows<AppNotification>(res, '알림 저장')
  }

  async markNotificationsRead(ids: string[]) {
    check(await this.sb.from('notifications').update({ is_read: true }).in('id', ids), '알림 읽음 처리')
  }

  async deleteNotifications(ids: string[]) {
    check(await this.sb.from('notifications').delete().in('id', ids), '알림 삭제')
  }

  async ensureProfile() {
    const res = await this.sb.rpc('ensure_my_profile')
    const row = (check(res, '프로필 확인') as Array<{ created: boolean; is_new_user: boolean }> | null)?.[0]
    return { created: !!row?.created, isNewUser: row ? row.is_new_user : true }
  }

  async applyPlanTransition(plan: StudyPlan, event: PlanStatusEvent | null, set: TaskChangeSet) {
    check(
      await this.sb.rpc('apply_plan_transition', { p_plan: plan, p_event: event, p_upserts: set.upserts, p_deletes: set.deletes, p_change: set.change ?? null }),
      '학습 계획 상태 저장',
    )
  }

  async addTimeLog(log: StudyTimeLog) {
    check(await this.sb.from('study_time_logs').insert(log), '학습 시간 기록') // actual_minutes 는 DB 트리거가 합산
  }

  async deleteTimeLog(log: StudyTimeLog) {
    check(await this.sb.from('study_time_logs').delete().eq('id', log.id), '학습 시간 기록 삭제')
  }

  async createInquiry(inq: Inquiry) {
    const { status: _s, admin_note: _a, resolved_at: _r, updated_at: _u, ...fields } = inq
    check(await this.sb.from('inquiries').insert(fields), '문의 등록')
  }

  async listAllInquiries() {
    return rows<Inquiry>(await this.sb.from('inquiries').select('*').order('created_at', { ascending: false }), '문의 목록 불러오기')
  }

  async updateInquiryStatus(inq: Inquiry) {
    check(await this.sb.from('inquiries').update({ status: inq.status, admin_note: inq.admin_note }).eq('id', inq.id), '문의 상태 변경')
  }

  async saveJobRole(role: JobRole) {
    check(await this.sb.from('job_roles').upsert(role, { onConflict: 'id' }), '직무 정보 저장')
  }

  async saveCompany(company: Company, roles: CompanyJobRole[]) {
    check(await this.sb.from('companies').upsert(company, { onConflict: 'id' }), '기업 정보 저장')
    check(await this.sb.from('company_job_roles').delete().eq('company_id', company.id), '기업 관련 직무 정리')
    if (roles.length) check(await this.sb.from('company_job_roles').insert(roles), '기업 관련 직무 저장')
  }

  async deleteCompany(id: string) {
    check(await this.sb.from('companies').delete().eq('id', id), '기업 정보 삭제')
  }

  async saveExamSchedule(s: ExamSchedule) {
    check(await this.sb.from('certification_exam_schedules').upsert(s, { onConflict: 'id' }), '접수 일정 저장')
  }

  async deleteExamSchedule(id: string) {
    check(await this.sb.from('certification_exam_schedules').delete().eq('id', id), '접수 일정 삭제')
  }

  async savePushSubscription(userId: string, sub: PushSubscriptionInput) {
    check(
      await this.sb.from('push_subscriptions').upsert(
        { user_id: userId, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, user_agent: sub.userAgent },
        { onConflict: 'endpoint' },
      ),
      '푸시 구독 저장',
    )
  }

  async deletePushSubscriptions(userId: string) {
    check(await this.sb.from('push_subscriptions').delete().eq('user_id', userId), '푸시 구독 해제')
  }

  async deleteAllUserData() {
    check(await this.sb.rpc('delete_my_data'), '학습 데이터 삭제')
  }

  async deleteAccount() {
    check(await this.sb.rpc('delete_my_account'), '계정 삭제')
    await this.sb.auth.signOut({ scope: 'local' })
  }

  async saveCertification(cert: Certification, topics: CertificationTopic[], jobRoles: CertificationJobRole[]) {
    check(await this.sb.from('certifications').upsert(cert, { onConflict: 'id' }), '자격증 저장')
    const keepIds = topics.map((t) => t.id)
    const del = this.sb.from('certification_topics').delete().eq('certification_id', cert.id)
    check(await (keepIds.length ? del.not('id', 'in', `(${keepIds.map((i) => `"${i}"`).join(',')})`) : del), '기존 단원 정리')
    if (topics.length) check(await this.sb.from('certification_topics').upsert(topics, { onConflict: 'id' }), '학습 단원 저장')
    check(await this.sb.from('certification_job_roles').delete().eq('certification_id', cert.id), '직무 연관도 정리')
    if (jobRoles.length) check(await this.sb.from('certification_job_roles').insert(jobRoles), '직무 연관도 저장')
  }

  async deleteCertification(id: string) {
    check(await this.sb.from('certifications').delete().eq('id', id), '자격증 삭제 (사용 중이면 비활성화하세요)')
  }

  async saveJobPosting(p: JobPosting) {
    check(await this.sb.from('job_postings').upsert(p, { onConflict: 'id' }), '채용 정보 저장')
  }

  async deleteJobPosting(id: string) {
    check(await this.sb.from('job_postings').delete().eq('id', id), '채용 정보 삭제')
  }
}
