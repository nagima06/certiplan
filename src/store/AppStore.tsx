/* eslint-disable react-refresh/only-export-components */
// 앱 전역 상태 — 세션(데모/Supabase), 카탈로그, 사용자 데이터, 모든 변경 동작을 제공한다.
// 변경은 낙관적으로 화면에 먼저 반영하고, 저장 실패 시 이전 상태로 되돌린 뒤 오류를 알린다.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createDemoUserData, DEFAULT_NOTIFICATION_SETTINGS, DEMO_USER_ID } from '../data/demo'
import { SEED_CATALOG } from '../data/catalog'
import { evaluateNotificationRules, goalCompleteNotification, scheduleChangeNotification, type NotificationDraft } from '../domain/notifications'
import { completePlan, makeEvent, pausePlan as pausePlanDomain, type ReopenResult, type ResumeResult } from '../domain/goal'
import { findOverdueTasks } from '../domain/reschedule'
import { validateLogMinutes } from '../domain/timelog'
import { draftToTasks, type PlanDraft } from '../domain/planner'
import type { RescheduleResult } from '../domain/reschedule'
import type { ReplanResult } from '../domain/replan'
import type {
  AppNotification,
  Catalog,
  Company,
  CompanyJobRole,
  ExamSchedule,
  Inquiry,
  InquiryCategory,
  JobRole,
  PlanStatusEvent,
  StudyTimeLog,
  Certification,
  CertificationJobRole,
  CertificationTopic,
  JobPosting,
  Profile,
  SkillLevel,
  StudyPlan,
  StudyTask,
  UserCertification,
  UserData,
  Weekday,
} from '../domain/types'
import { todayKst } from '../lib/date'
import { uuid } from '../lib/id'
import { getSupabase } from '../lib/supabase'
import { showBrowserNotification } from '../lib/push'
import { LocalRepository } from '../repo/local'
import { SupabaseRepository } from '../repo/supabase'
import type { Repository } from '../repo/types'
import { useToast } from '../components/ui/Toast'

const MODE_KEY = 'certiplan.mode'

export type SessionMode = 'demo' | 'supabase'
export interface Session {
  mode: SessionMode
  userId: string
  email: string | null
}

type Status = 'booting' | 'signed_out' | 'loading' | 'ready' | 'error'

const EMPTY: UserData = { profile: null, jobRoleIds: [], userCerts: [], plans: [], tasks: [], changes: [], notifications: [], timeLogs: [], planEvents: [], inquiries: [] }

export interface CreatePlanParams {
  userCert: UserCertification
  draft: PlanDraft
  startDate: string
  targetDate: string
  dailyMinutes: number
  weekdays: Weekday[]
  level: SkillLevel
}

interface AppStore {
  status: Status
  error: string | null
  session: Session | null
  catalog: Catalog
  data: UserData
  today: string
  repo: Repository | null
  // 인증
  startDemo(): Promise<void>
  signInWithGoogle(): Promise<void>
  signOut(): Promise<void>
  reload(): Promise<void>
  resetDemo(): Promise<void>
  // 프로필
  saveProfile(profile: Profile, jobRoleIds: string[]): Promise<boolean>
  // 로드맵
  addToRoadmap(certificationId: string): Promise<UserCertification | null>
  updateUserCerts(ucs: UserCertification[]): Promise<boolean>
  removeUserCert(id: string): Promise<boolean>
  // 계획·작업
  createPlan(p: CreatePlanParams): Promise<StudyPlan | null>
  updatePlan(plan: StudyPlan): Promise<boolean>
  /** REQ-PLN-010 */
  pausePlan(plan: StudyPlan): Promise<boolean>
  resumePlan(result: Extract<ResumeResult, { ok: true }>): Promise<boolean>
  /** REQ-PRG-008 */
  reopenPlan(result: ReopenResult): Promise<boolean>
  /** 자격증 취득 등으로 계획 보관 (목표 완료와 구분) */
  archivePlan(plan: StudyPlan, note: string): Promise<boolean>
  /** REQ-PRG-007 */
  addTimeLog(task: StudyTask, minutes: number, studiedOn: string): Promise<boolean>
  deleteTimeLog(log: StudyTimeLog): Promise<boolean>
  /** REQ-QLT-008 */
  createInquiry(input: { category: InquiryCategory; title: string; content: string }): Promise<boolean>
  listAllInquiries(): Promise<Inquiry[]>
  updateInquiryStatus(inq: Inquiry): Promise<boolean>
  saveJobRole(role: JobRole): Promise<boolean>
  saveCompany(company: Company, roles: CompanyJobRole[]): Promise<boolean>
  deleteCompany(id: string): Promise<boolean>
  saveExamSchedule(s: ExamSchedule): Promise<boolean>
  deleteExamSchedule(id: string): Promise<boolean>
  setTaskDone(task: StudyTask, done: boolean, actualMinutes?: number | null): Promise<boolean>
  updateTask(task: StudyTask): Promise<boolean>
  applyReschedule(result: RescheduleResult): Promise<boolean>
  applyReplan(plan: StudyPlan, result: ReplanResult): Promise<boolean>
  // 알림
  pushNotifications(drafts: NotificationDraft[]): Promise<void>
  markRead(ids: string[]): Promise<void>
  deleteNotifications(ids: string[]): Promise<void>
  // 계정
  deleteAllData(): Promise<boolean>
  deleteAccount(): Promise<boolean>
  // 관리자
  saveCertification(cert: Certification, topics: CertificationTopic[], roles: CertificationJobRole[]): Promise<boolean>
  deleteCertification(id: string): Promise<boolean>
  saveJobPosting(p: JobPosting): Promise<boolean>
  deleteJobPosting(id: string): Promise<boolean>
}

const Ctx = createContext<AppStore | null>(null)

function errMsg(e: unknown): string {
  if (e instanceof Error) {
    if (/Failed to fetch|NetworkError|network/i.test(e.message)) return '네트워크 연결을 확인해 주세요. 서버에 연결할 수 없습니다.'
    return e.message
  }
  return '알 수 없는 오류가 발생했습니다.'
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const toast = useToast()
  const [status, setStatus] = useState<Status>('booting')
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [catalog, setCatalog] = useState<Catalog>(SEED_CATALOG)
  const [data, setData] = useState<UserData>(EMPTY)
  const [today, setToday] = useState(todayKst())
  const dataRef = useRef(data)
  dataRef.current = data
  const sessionRef = useRef<Session | null>(null)
  sessionRef.current = session

  const local = useMemo(() => {
    const s = safeStorage()
    const mem = new Map<string, string>()
    return new LocalRepository(
      s ?? { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) },
    )
  }, [])
  const remote = useMemo(() => {
    const sb = getSupabase()
    return sb ? new SupabaseRepository(sb) : null
  }, [])
  const repo: Repository | null = session?.mode === 'demo' ? local : session?.mode === 'supabase' ? remote : null

  // 자정(KST)이 지나면 '오늘'을 갱신
  useEffect(() => {
    const id = window.setInterval(() => setToday(todayKst()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const loadSeq = useRef(0)
  const load = useCallback(
    async (s: Session) => {
      const r = s.mode === 'demo' ? local : remote
      if (!r) return
      // 데모↔실제 계정, 계정↔계정 전환 시 이전 불러오기 결과가 새 세션 화면에 섞이지 않게 한다
      const seq = ++loadSeq.current
      const stale = () => seq !== loadSeq.current
      setStatus('loading')
      setError(null)
      try {
        const cat = await r.loadCatalog()
        if (stale()) return
        setCatalog(cat)
        if (s.mode === 'demo' && !local.hasUser(DEMO_USER_ID)) {
          local.seedUser(DEMO_USER_ID, createDemoUserData(cat, todayKst()))
        }
        // REQ-USR-003: 로그인마다 프로필을 '없으면 생성, 있으면 그대로' 확인 — 반복 로그인·중복 인증 요청에도 1개만 유지
        if (s.mode === 'supabase') await r.ensureProfile(s.userId)
        if (stale()) return
        const ud = await r.loadUserData(s.userId)
        if (stale()) return
        if (s.mode === 'supabase' && ud.profile && ud.profile.id !== s.userId) throw new Error('세션과 다른 사용자의 데이터가 반환되었습니다. 다시 로그인해 주세요.')
        if (!ud.profile && s.mode === 'supabase') {
          // 트리거로 생성되지 않은 경우(마이그레이션 이전 가입자 등)를 대비
          throw new Error('프로필이 아직 생성되지 않았습니다. 잠시 후 다시 시도하거나 관리자에게 문의하세요.')
        }
        if (ud.profile) ud.profile.notification_settings = { ...DEFAULT_NOTIFICATION_SETTINGS, ...ud.profile.notification_settings }
        setData(ud)
        setStatus('ready')
      } catch (e) {
        if (stale()) return
        setError(errMsg(e))
        setStatus('error')
      }
    },
    [local, remote],
  )

  // 부팅: 저장된 모드/세션 복원
  useEffect(() => {
    const storage = safeStorage()
    const sb = getSupabase()
    if (storage?.getItem(MODE_KEY) === 'demo') {
      const s: Session = { mode: 'demo', userId: DEMO_USER_ID, email: null }
      setSession(s)
      void load(s)
      return
    }
    if (!sb) {
      setStatus('signed_out')
      return
    }
    let active = true
    sb.auth.getSession().then(({ data: d, error: e }) => {
      if (!active) return
      if (e || !d.session) {
        setStatus('signed_out')
        return
      }
      const s: Session = { mode: 'supabase', userId: d.session.user.id, email: d.session.user.email ?? null }
      setSession(s)
      void load(s)
    })
    const { data: sub } = sb.auth.onAuthStateChange((event, sess) => {
      if (event === 'SIGNED_IN' && sess) {
        // 데모 체험 중에는 브라우저에 남은 실제 로그인 세션이 있어도 전환하지 않는다 (데모/실제 데이터 분리)
        if (sessionRef.current?.mode === 'demo' || safeStorage()?.getItem(MODE_KEY) === 'demo') return
        const prev = sessionRef.current
        if (prev?.mode === 'supabase' && prev.userId === sess.user.id) return
        const s: Session = { mode: 'supabase', userId: sess.user.id, email: sess.user.email ?? null }
        sessionRef.current = s
        setSession(s)
        // onAuthStateChange 콜백 안에서 Supabase 호출을 바로 하면 교착될 수 있어 다음 틱으로 미룬다
        window.setTimeout(() => void load(s), 0)
      } else if (event === 'SIGNED_OUT') {
        if (sessionRef.current?.mode !== 'supabase') return
        sessionRef.current = null
        setSession(null)
        setData(EMPTY)
        setStatus((st) => (st === 'ready' || st === 'loading' ? 'signed_out' : st))
      }
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [load])

  /** 낙관적 변경 + 실패 시 롤백 */
  const mutate = useCallback(
    async (next: (d: UserData) => UserData, persist: (r: Repository) => Promise<void>, successMsg?: string): Promise<boolean> => {
      if (!repo) return false
      const prev = dataRef.current
      const updated = next(prev)
      dataRef.current = updated
      setData(updated)
      try {
        await persist(repo)
        if (successMsg) toast.success(successMsg)
        return true
      } catch (e) {
        dataRef.current = prev
        setData(prev)
        toast.error(errMsg(e))
        return false
      }
    },
    [repo, toast],
  )

  const pushNotifications = useCallback(
    async (drafts: NotificationDraft[]) => {
      const uid = session?.userId
      if (!repo || !uid || drafts.length === 0) return
      const existing = new Set(dataRef.current.notifications.map((n) => n.dedupe_key))
      const fresh = drafts.filter((d) => !d.dedupe_key || !existing.has(d.dedupe_key))
      if (fresh.length === 0) return
      const rows: AppNotification[] = fresh.map((d) => ({ ...d, id: uuid(), user_id: uid, is_read: false, created_at: new Date().toISOString() }))
      try {
        const added = await repo.addNotifications(uid, rows)
        if (added.length === 0) return
        setData((d) => ({ ...d, notifications: [...added, ...d.notifications.filter((n) => !added.some((a) => a.id === n.id))] }))
        const settings = dataRef.current.profile?.notification_settings
        if (settings?.browser) for (const n of added) void showBrowserNotification(n.title, n.message, n.link ?? '/notifications')
      } catch {
        /* 알림 저장 실패는 학습 흐름을 막지 않는다 */
      }
    },
    [repo, session?.userId],
  )

  const applyReschedule = useCallback(
    async (result: RescheduleResult) => {
      if (result.upserts.length === 0) return false
      const ok = await mutate(
        (d) => {
          const byId = new Map(d.tasks.map((t) => [t.id, t]))
          result.upserts.forEach((t) => byId.set(t.id, t))
          return { ...d, tasks: [...byId.values()], changes: [...result.changes, ...d.changes] }
        },
        async (r) => {
          // 계획별로 원자적 적용 (첫 계획에 변경 이력 포함)
          const byPlan = new Map<string, StudyTask[]>()
          result.upserts.forEach((t) => byPlan.set(t.plan_id, [...(byPlan.get(t.plan_id) ?? []), t]))
          for (const [planId, ups] of byPlan) {
            await r.applyTaskChanges({ upserts: ups, deletes: [], change: result.changes.find((c) => c.plan_id === planId) ?? null })
          }
        },
        `미완료 학습 ${result.placedMinutes}분을 재배분했어요.`,
      )
      if (ok && dataRef.current.profile?.notification_settings.scheduleChange) {
        const names = new Map(catalog.certifications.map((c) => [c.id, c.short_name || c.name]))
        const drafts = result.changes.map((c) => {
          const plan = dataRef.current.plans.find((p) => p.id === c.plan_id)
          const uc = dataRef.current.userCerts.find((u) => u.id === plan?.user_certification_id)
          return scheduleChangeNotification(c, names.get(uc?.certification_id ?? '') ?? '자격증')
        })
        void pushNotifications(drafts)
      }
      return ok
    },
    [mutate, catalog.certifications, pushNotifications],
  )

  // 알림 규칙 평가 (데이터 준비 후, 5분마다)
  // REQ-PLN-008: 재조정은 사용자가 변경 전후를 확인하고 승인해야 적용된다 → '자동 재조정 제안'은 알림만 보낸다.
  useEffect(() => {
    if (status !== 'ready' || !data.profile?.onboarded) return
    const run = () => {
      const d = dataRef.current
      if (!d.profile) return
      const now = new Date()
      const hhmm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(now)
      // 일시 중지·완료·보관된 계획의 작업은 학습 알림에서 제외 (REQ-PLN-010, REQ-PRG-004)
      const activeIds = new Set(d.plans.filter((p) => p.status === 'active').map((p) => p.id))
      const activeTasks = d.tasks.filter((t) => activeIds.has(t.plan_id))
      const drafts = evaluateNotificationRules({ today, nowHHmm: hhmm, settings: d.profile.notification_settings, tasks: activeTasks, userCerts: d.userCerts, certifications: catalog.certifications, examSchedules: catalog.examSchedules, plans: d.plans })
      if (d.profile.auto_reschedule && findOverdueTasks(activeTasks, today, false).length > 0) {
        drafts.push({ type: 'overdue', title: '재조정안을 확인해 주세요', message: '밀린 학습을 남은 일정에 나누는 재조정안이 준비되어 있어요. 변경 전후를 확인하고 적용 여부를 정하세요.', dedupe_key: `reschedule_suggest:${today}`, link: '/reschedule' })
      }
      void pushNotifications(drafts)
    }
    run()
    const id = window.setInterval(run, 5 * 60_000)
    return () => window.clearInterval(id)
  }, [status, data.profile?.onboarded, today, catalog.certifications, catalog.examSchedules, pushNotifications])

  /** 계획 상태 전환: 작업 변경 + 계획 + 이력을 한 번에 (낙관적 반영 후 실패 시 롤백) */
  const transition = useCallback(
    (plan: StudyPlan, event: PlanStatusEvent | null, upserts: StudyTask[], deletes: string[], change: UserData['changes'][number] | null, msg?: string) => {
      const del = new Set(deletes)
      return mutate(
        (d) => {
          const byId = new Map(d.tasks.filter((t) => !del.has(t.id)).map((t) => [t.id, t]))
          upserts.forEach((t) => byId.set(t.id, t))
          return {
            ...d,
            plans: d.plans.map((p) => (p.id === plan.id ? plan : p)),
            userCerts: d.userCerts.map((u) => (u.id === plan.user_certification_id && plan.status === 'active' ? { ...u, target_exam_date: plan.target_date } : u)),
            tasks: [...byId.values()],
            planEvents: event ? [event, ...d.planEvents] : d.planEvents,
            changes: change ? [change, ...d.changes] : d.changes,
          }
        },
        async (r) => {
          await r.applyPlanTransition(plan, event, { upserts, deletes, change })
          const uc = dataRef.current.userCerts.find((u) => u.id === plan.user_certification_id)
          if (uc && plan.status === 'active') await r.upsertUserCerts([uc])
        },
        msg,
      )
    },
    [mutate],
  )

  /** REQ-PRG-004: 필수 학습이 모두 끝나면 목표 완료로 전환하고 안내 */
  const maybeCompleteGoal = useCallback(
    async (planId: string) => {
      const d = dataRef.current
      const plan = d.plans.find((p) => p.id === planId)
      if (!plan) return
      const r = completePlan(plan, d.tasks, new Date().toISOString())
      if (!r) return
      const ok = await transition(r.plan, r.event, [], [], null)
      if (!ok) return
      const uc = d.userCerts.find((u) => u.id === plan.user_certification_id)
      const name = catalog.certifications.find((c) => c.id === uc?.certification_id)?.short_name ?? '자격증'
      toast.success(`🎉 ${name} 학습 목표를 완료했어요! 진도율 ${r.plan.completion_percent}%`)
      void pushNotifications([goalCompleteNotification(r.plan, name)])
    },
    [transition, catalog.certifications, toast, pushNotifications],
  )

  const adminCall = useCallback(
    async (fn: (r: Repository) => Promise<void>, msg: string) => {
      if (!repo) return false
      try {
        await fn(repo)
        setCatalog(await repo.loadCatalog())
        toast.success(msg)
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },
    [repo, toast],
  )

  const store: AppStore = {
    status,
    error,
    session,
    catalog,
    data,
    today,
    repo,

    async startDemo() {
      safeStorage()?.setItem(MODE_KEY, 'demo')
      const s: Session = { mode: 'demo', userId: DEMO_USER_ID, email: null }
      sessionRef.current = s
      setData(EMPTY)
      setSession(s)
      await load(s)
    },
    async signInWithGoogle() {
      const sb = getSupabase()
      if (!sb) {
        toast.error('Google 로그인이 아직 설정되지 않았습니다. 데모 체험을 이용해 주세요.')
        return
      }
      safeStorage()?.removeItem(MODE_KEY)
      const { error: e } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      })
      if (e) toast.error(`로그인을 시작하지 못했습니다: ${errMsg(e)}`)
    },
    async signOut() {
      if (session?.mode === 'supabase') await getSupabase()?.auth.signOut()
      safeStorage()?.removeItem(MODE_KEY)
      loadSeq.current++
      sessionRef.current = null
      setSession(null)
      setData(EMPTY)
      setStatus('signed_out')
    },
    async reload() {
      if (session) await load(session)
    },
    async resetDemo() {
      local.resetAll()
      if (session?.mode === 'demo') await load(session)
      toast.success('데모 데이터를 처음 상태로 되돌렸어요.')
    },

    saveProfile(profile, jobRoleIds) {
      return mutate((d) => ({ ...d, profile, jobRoleIds }), (r) => r.saveProfile(profile, jobRoleIds), '저장했어요.')
    },

    async addToRoadmap(certificationId) {
      const uid = session?.userId
      if (!uid) return null
      const existing = dataRef.current.userCerts.find((u) => u.certification_id === certificationId)
      if (existing) {
        toast.info('이미 로드맵에 있는 자격증이에요.')
        return existing
      }
      const priority = Math.max(0, ...dataRef.current.userCerts.filter((u) => u.status !== 'acquired').map((u) => u.priority)) + 1
      const uc: UserCertification = { id: uuid(), user_id: uid, certification_id: certificationId, status: 'planned', priority, target_exam_date: null, acquired_at: null, created_at: new Date().toISOString() }
      const ok = await mutate((d) => ({ ...d, userCerts: [...d.userCerts, uc] }), (r) => r.upsertUserCerts([uc]), '로드맵에 추가했어요.')
      return ok ? uc : null
    },
    updateUserCerts(ucs) {
      return mutate(
        (d) => {
          const byId = new Map(d.userCerts.map((u) => [u.id, u]))
          ucs.forEach((u) => byId.set(u.id, u))
          return { ...d, userCerts: [...byId.values()].sort((a, b) => a.priority - b.priority) }
        },
        (r) => r.upsertUserCerts(ucs),
      )
    },
    removeUserCert(id) {
      return mutate(
        (d) => {
          const planIds = new Set(d.plans.filter((p) => p.user_certification_id === id).map((p) => p.id))
          return {
            ...d,
            userCerts: d.userCerts.filter((u) => u.id !== id),
            plans: d.plans.filter((p) => !planIds.has(p.id)),
            tasks: d.tasks.filter((t) => !planIds.has(t.plan_id)),
          }
        },
        (r) => r.deleteUserCert(id),
        '로드맵에서 삭제했어요.',
      )
    },

    async createPlan(p) {
      const uid = session?.userId
      if (!uid) return null
      const nowIso = new Date().toISOString()
      const plan: StudyPlan = {
        id: uuid(), user_id: uid, user_certification_id: p.userCert.id, start_date: p.startDate, target_date: p.targetDate,
        daily_minutes: p.dailyMinutes, study_weekdays: p.weekdays, level: p.level, status: 'active', created_at: nowIso,
        completed_at: null, completion_percent: null, paused_at: null,
      }
      const tasks = draftToTasks(p.draft, plan.id, uid, nowIso)
      const archive = dataRef.current.plans.filter((x) => x.user_certification_id === p.userCert.id && (x.status === 'active' || x.status === 'paused')).map((x) => x.id)
      const uc: UserCertification = { ...p.userCert, status: 'studying', target_exam_date: p.targetDate }
      const ok = await mutate(
        (d) => ({
          ...d,
          userCerts: d.userCerts.map((u) => (u.id === uc.id ? uc : u)),
          plans: [...d.plans.map((x) => (archive.includes(x.id) ? { ...x, status: 'archived' as const } : x)), plan],
          tasks: [...d.tasks.map((t) => (archive.includes(t.plan_id) && t.status === 'pending' ? { ...t, status: 'skipped' as const } : t)), ...tasks],
        }),
        async (r) => {
          await r.upsertUserCerts([uc])
          await r.createPlan(plan, tasks, archive)
        },
        '학습 계획을 저장했어요.',
      )
      return ok ? plan : null
    },

    updatePlan(plan) {
      return mutate((d) => ({ ...d, plans: d.plans.map((p) => (p.id === plan.id ? plan : p)) }), (r) => r.updatePlan(plan))
    },
    pausePlan(plan) {
      const r = pausePlanDomain(plan, new Date().toISOString())
      return transition(r.plan, r.event, [], [], null, '학습 계획을 일시 중지했어요. 중지 기간에는 학습이 배정되지 않고 학습 알림도 보내지 않아요.')
    },
    resumePlan(result) {
      return transition(result.plan, result.event, result.replan.upserts, result.replan.deletes, result.replan.change, '학습 계획을 재개하고 남은 일정을 다시 계산했어요.')
    },
    reopenPlan(result) {
      return transition(result.plan, result.event, result.upserts, [], null, '목표를 다시 진행 상태로 바꿨어요. 이전 완료 기록은 그대로 남아요.')
    },
    archivePlan(plan, note) {
      const ev = makeEvent(plan, 'archive', 'archived', new Date().toISOString(), note)
      return transition({ ...plan, status: 'archived', paused_at: null }, ev, [], [], null)
    },
    async addTimeLog(task, minutes, studiedOn) {
      const uid = session?.userId
      if (!uid) return false
      const total = dataRef.current.timeLogs.filter((l) => l.task_id === task.id).reduce((a, l) => a + l.minutes, 0)
      const err = validateLogMinutes(minutes, total)
      if (err) { toast.error(err); return false }
      const log: StudyTimeLog = { id: uuid(), task_id: task.id, user_id: uid, minutes, studied_on: studiedOn, created_at: new Date().toISOString() }
      return mutate(
        (d) => ({ ...d, timeLogs: [...d.timeLogs, log], tasks: d.tasks.map((t) => (t.id === task.id ? { ...t, actual_minutes: total + minutes } : t)) }),
        (r) => r.addTimeLog(log),
        `${minutes}분을 기록했어요. 합계 ${total + minutes}분`,
      )
    },
    deleteTimeLog(log) {
      return mutate(
        (d) => {
          const left = d.timeLogs.filter((l) => l.id !== log.id)
          const mine = left.filter((l) => l.task_id === log.task_id)
          return { ...d, timeLogs: left, tasks: d.tasks.map((t) => (t.id === log.task_id ? { ...t, actual_minutes: mine.length ? mine.reduce((a, l) => a + l.minutes, 0) : null } : t)) }
        },
        (r) => r.deleteTimeLog(log),
        '기록을 삭제했어요.',
      )
    },
    createInquiry(input) {
      const uid = session?.userId
      if (!uid) return Promise.resolve(false)
      const now = new Date().toISOString()
      const inq: Inquiry = { id: uuid(), user_id: uid, category: input.category, title: input.title.trim(), content: input.content.trim(), status: 'received', admin_note: null, created_at: now, updated_at: now, resolved_at: null }
      return mutate((d) => ({ ...d, inquiries: [inq, ...d.inquiries] }), (r) => r.createInquiry(inq), '문의를 접수했어요. 처리 상태는 이 화면에서 확인할 수 있어요.')
    },
    async listAllInquiries() {
      if (!repo) return []
      try { return await repo.listAllInquiries() } catch (e) { toast.error(errMsg(e)); return [] }
    },
    async updateInquiryStatus(inq) {
      if (!repo) return false
      try {
        await repo.updateInquiryStatus(inq)
        // 데모에서 관리자가 자기 문의를 처리한 경우 화면에도 반영
        setData((d) => ({ ...d, inquiries: d.inquiries.map((x) => (x.id === inq.id ? { ...x, status: inq.status, admin_note: inq.admin_note } : x)) }))
        toast.success('문의 상태를 변경했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },
    saveJobRole: (role) => adminCall((r) => r.saveJobRole(role), '직무 정보를 저장했어요.'),
    saveCompany: (c, roles) => adminCall((r) => r.saveCompany(c, roles), '기업 정보를 저장했어요.'),
    deleteCompany: (id) => adminCall((r) => r.deleteCompany(id), '기업 정보를 삭제했어요.'),
    saveExamSchedule: (sc) => adminCall((r) => r.saveExamSchedule(sc), '접수 일정을 저장했어요.'),
    deleteExamSchedule: (id) => adminCall((r) => r.deleteExamSchedule(id), '접수 일정을 삭제했어요.'),
    async setTaskDone(task, done) {
      // REQ-PRG-007: 예상 시간과 실제 시간은 분리 — 완료 체크는 실제 시간을 바꾸지 않는다 (실제 시간은 기록 합계)
      const updated: StudyTask = done
        ? { ...task, status: 'done', completed_at: task.completed_at ?? new Date().toISOString() }
        : { ...task, status: 'pending', completed_at: null }
      const ok = await mutate((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === task.id ? updated : t)) }), (r) => r.updateTask(updated))
      if (ok && done) await maybeCompleteGoal(task.plan_id)
      return ok
    },
    updateTask(task) {
      return mutate((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === task.id ? task : t)) }), (r) => r.updateTask(task), '저장했어요.')
    },
    applyReschedule,
    applyReplan(plan, result) {
      const del = new Set(result.deletes)
      return mutate(
        (d) => {
          const byId = new Map(d.tasks.filter((t) => !del.has(t.id)).map((t) => [t.id, t]))
          result.upserts.forEach((t) => byId.set(t.id, t))
          return {
            ...d,
            plans: d.plans.map((p) => (p.id === plan.id ? plan : p)),
            userCerts: d.userCerts.map((u) => (u.id === plan.user_certification_id ? { ...u, target_exam_date: plan.target_date } : u)),
            tasks: [...byId.values()],
            changes: [result.change, ...d.changes],
          }
        },
        async (r) => {
          await r.updatePlan(plan)
          const uc = dataRef.current.userCerts.find((u) => u.id === plan.user_certification_id)
          if (uc) await r.upsertUserCerts([uc])
          await r.applyTaskChanges({ upserts: result.upserts, deletes: result.deletes, change: result.change })
        },
        '학습 계획을 다시 계산했어요.',
      )
    },

    pushNotifications,
    async markRead(ids) {
      if (ids.length === 0) return
      await mutate((d) => ({ ...d, notifications: d.notifications.map((n) => (ids.includes(n.id) ? { ...n, is_read: true } : n)) }), (r) => r.markNotificationsRead(ids))
    },
    async deleteNotifications(ids) {
      await mutate((d) => ({ ...d, notifications: d.notifications.filter((n) => !ids.includes(n.id)) }), (r) => r.deleteNotifications(ids))
    },

    async deleteAllData() {
      if (!repo || !session) return false
      try {
        await repo.deleteAllUserData(session.userId)
        await load(session)
        toast.success('학습 데이터를 모두 삭제했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },
    async deleteAccount() {
      if (!repo || !session) return false
      try {
        await repo.deleteAccount(session.userId)
        safeStorage()?.removeItem(MODE_KEY)
        setSession(null)
        setData(EMPTY)
        setStatus('signed_out')
        toast.success('계정과 모든 데이터를 삭제했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },

    async saveCertification(cert, topics, roles) {
      if (!repo) return false
      try {
        await repo.saveCertification(cert, topics, roles)
        setCatalog(await repo.loadCatalog())
        toast.success('자격증 정보를 저장했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },
    async deleteCertification(id) {
      if (!repo) return false
      try {
        await repo.deleteCertification(id)
        setCatalog(await repo.loadCatalog())
        toast.success('삭제했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },
    async saveJobPosting(p) {
      if (!repo) return false
      try {
        await repo.saveJobPosting(p)
        setCatalog(await repo.loadCatalog())
        toast.success('채용 정보를 저장했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },
    async deleteJobPosting(id) {
      if (!repo) return false
      try {
        await repo.deleteJobPosting(id)
        setCatalog(await repo.loadCatalog())
        toast.success('삭제했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },
  }

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function useApp(): AppStore {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp must be used within AppStoreProvider')
  return v
}

/** 자주 쓰는 파생 데이터 */
export function useDerived() {
  const { catalog, data } = useApp()
  return useMemo(() => {
    const certById = new Map(catalog.certifications.map((c) => [c.id, c]))
    const ucById = new Map(data.userCerts.map((u) => [u.id, u]))
    const activePlans = data.plans.filter((p) => p.status === 'active')
    // 자격증별 현재 계획: 진행 중 > 일시 중지 > 목표 완료 순 (보관된 계획 제외)
    const rank = { active: 0, paused: 1, completed: 2, archived: 3 } as const
    const planByUc = new Map<string, StudyPlan>()
    for (const p of [...data.plans].filter((x) => x.status !== 'archived').sort((a, b) => rank[b.status] - rank[a.status] || a.created_at.localeCompare(b.created_at))) planByUc.set(p.user_certification_id, p)
    const planById = new Map(data.plans.map((p) => [p.id, p]))
    const certOfPlan = (planId: string) => {
      const plan = planById.get(planId)
      const uc = plan ? ucById.get(plan.user_certification_id) : undefined
      return uc ? certById.get(uc.certification_id) : undefined
    }
    const activeTasks = data.tasks.filter((t) => planById.get(t.plan_id)?.status === 'active')
    return { certById, ucById, activePlans, planByUc, planById, certOfPlan, activeTasks }
  }, [catalog, data])
}
