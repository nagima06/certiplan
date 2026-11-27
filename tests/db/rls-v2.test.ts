// 요구사항 v2 마이그레이션(20261127000000_requirements_v2.sql) DB·RLS 테스트 — 실제 PostgreSQL 에서 실행
// 실행: npm run test:db
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const url = process.env.DATABASE_URL
const C = '33333333-0000-4000-8000-000000000003' // 일반 사용자
const D = '44444444-0000-4000-8000-000000000004' // 다른 일반 사용자
const ADM = '55555555-0000-4000-8000-000000000005' // 관리자

describe.skipIf(!url)('요구사항 v2 — DB 제약·RLS', () => {
  const db = new pg.Client({ connectionString: url })
  async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
    await db.query('reset role')
    if (user) {
      await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
      await db.query('set role authenticated')
    } else {
      await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
      await db.query('set role anon')
    }
    try { return await fn() } finally { await db.query('reset role') }
  }
  let planC = ''
  let taskC1 = ''
  let taskC2 = ''

  beforeAll(async () => {
    await db.connect()
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'c@t','{"full_name":"C"}'),($2,'d@t','{"full_name":"D"}'),($3,'adm@t','{"full_name":"관리자"}') on conflict do nothing`, [C, D, ADM])
    await db.query(`update public.profiles set role = 'admin' where id = $1`, [ADM])
  })
  afterAll(async () => { await db.end() })

  it('REQ-USR-003 ensure_my_profile: 반복 호출해도 프로필은 1개, 최초 가입 여부 구분', async () => {
    await as(C, async () => {
      const r1 = await db.query('select * from public.ensure_my_profile()')
      const r2 = await db.query('select * from public.ensure_my_profile()')
      expect(r1.rows[0]).toMatchObject({ profile_id: C, created: false, is_new_user: true }) // 가입 트리거가 이미 만듦
      expect(r2.rows[0].created).toBe(false)
      const n = await db.query('select count(*)::int as n from public.profiles where id = $1', [C])
      expect(n.rows[0].n).toBe(1)
    })
    // 트리거가 없던 시절 가입자(프로필 없음)도 1개만 생성
    await db.query('delete from public.profiles where id = $1', [D])
    await as(D, async () => {
      const r = await db.query('select * from public.ensure_my_profile()')
      expect(r.rows[0]).toMatchObject({ created: true, is_new_user: true })
      const again = await db.query('select * from public.ensure_my_profile()')
      expect(again.rows[0].created).toBe(false)
    })
    await expect(as(null, () => db.query('select * from public.ensure_my_profile()'))).rejects.toThrow()
  })

  it('REQ-USR-003 필수 약관 동의 없이 가입 완료 불가, 동의 시각은 서버 시각으로 1회만 기록', async () => {
    await as(C, async () => {
      await expect(db.query(`select public.save_profile($1::jsonb, null)`, [JSON.stringify({ onboarded: true })])).rejects.toThrow(/약관/)
      await db.query(`select public.save_profile($1::jsonb, $2::text[])`, [JSON.stringify({ name: 'C', onboarded: true, terms_agreed: true, terms_version: '2026-11', grade: '3', primary_job_role_id: 'data_analyst', weekday_minutes: [0, 60, 60, 60, 60, 60, 120] }), ['data_analyst', 'security']])
      const p = await db.query('select onboarded, terms_agreed_at is not null as agreed, terms_version, grade, primary_job_role_id, weekday_minutes from public.profiles')
      expect(p.rows[0]).toEqual({ onboarded: true, agreed: true, terms_version: '2026-11', grade: '3', primary_job_role_id: 'data_analyst', weekday_minutes: [0, 60, 60, 60, 60, 60, 120] })
    })
  })

  it('REQ-USR-004 / REQ-PLN-002 / REQ-NTF-001 입력값 서버 검증', async () => {
    await as(C, async () => {
      await expect(db.query(`update public.profiles set grade = '5' where id = $1`, [C])).rejects.toThrow(/check/)
      await expect(db.query(`update public.profiles set weekday_minutes = '{0,45,0,0,0,0,0}' where id = $1`, [C])).rejects.toThrow(/weekday_minutes/)
      await expect(db.query(`update public.profiles set weekday_minutes = '{0,750,0,0,0,0,0}' where id = $1`, [C])).rejects.toThrow(/weekday_minutes/)
      await expect(db.query(`update public.profiles set notification_settings = jsonb_set(notification_settings, '{studyStartTime}', '"23:00"') where id = $1`, [C])).rejects.toThrow(/notify_time/)
      await db.query(`update public.profiles set notification_settings = jsonb_set(notification_settings, '{studyStartTime}', '"08:00"') where id = $1`, [C])
    })
  })

  it('REQ-JOB-004 기업 정보: 관리자만 추가·수정, 일반 사용자·비로그인은 조회만', async () => {
    let id = ''
    await as(C, async () => {
      await expect(db.query(`insert into public.companies (name, verification_status) values ('해킹회사', 'verified')`)).rejects.toThrow(/row-level security/)
    })
    await as(ADM, async () => {
      const r = await db.query(`insert into public.companies (name, industry, source_name, source_url, verification_status, verified_at) values ('테스트기업', 'IT', '공식 채용 페이지', 'https://example.com/jobs', 'verified', '2026-11-27') returning id`)
      id = r.rows[0].id
      await db.query(`insert into public.company_job_roles (company_id, job_role_id, required_skills) values ($1, 'data_analyst', '{SQL,통계}')`, [id])
      await db.query(`update public.companies set industry = '핀테크' where id = $1`, [id])
      // 출처 없이 '검증됨'으로 표시할 수 없다
      await expect(db.query(`insert into public.companies (name, verification_status) values ('출처없음', 'verified')`)).rejects.toThrow(/check/)
    })
    await as(C, async () => {
      const r = await db.query(`select c.name, c.industry, m.job_role_id from public.companies c join public.company_job_roles m on m.company_id = c.id where c.id = $1`, [id])
      expect(r.rows[0]).toEqual({ name: '테스트기업', industry: '핀테크', job_role_id: 'data_analyst' })
      const u = await db.query(`update public.companies set industry = '변조' where id = $1`, [id])
      expect(u.rowCount).toBe(0)
      // 일반 사용자는 변경 이력을 볼 수 없다
      const log = await db.query(`select count(*)::int as n from public.catalog_change_log`)
      expect(log.rows[0].n).toBe(0)
    })
    await as(null, async () => {
      const r = await db.query(`select count(*)::int as n from public.companies where id = $1`, [id])
      expect(r.rows[0].n).toBe(1)
    })
    await as(ADM, async () => {
      const log = await db.query(`select action, changed_by from public.catalog_change_log where table_name = 'companies' and row_id = $1 order by id`, [id])
      expect(log.rows.map((x) => x.action)).toEqual(['INSERT', 'UPDATE'])
      expect(log.rows[0].changed_by).toBe(ADM)
    })
  })

  it('REQ-NTF-005 / REQ-EXT-002 접수 일정: 검증 상태는 출처·확인일이 있어야 하고, 관리자만 등록', async () => {
    await as(C, async () => {
      await expect(db.query(`insert into public.certification_exam_schedules (certification_id, round_name, registration_start) values ('sqld', '가짜 회차', '2026-12-01')`)).rejects.toThrow(/row-level security/)
    })
    await as(ADM, async () => {
      await expect(db.query(`insert into public.certification_exam_schedules (certification_id, round_name, registration_start, verification_status) values ('sqld', '출처 없는 회차', '2026-12-01', 'verified')`)).rejects.toThrow(/check/)
      await expect(db.query(`insert into public.certification_exam_schedules (certification_id, round_name, registration_start, registration_end) values ('sqld', '날짜 역전', '2026-12-10', '2026-12-01')`)).rejects.toThrow(/check/)
      await db.query(`insert into public.certification_exam_schedules (certification_id, round_name, registration_start) values ('sqld', '수집 대기 회차', '2026-12-01')`)
      const r = await db.query(`select verification_status from public.certification_exam_schedules where round_name = '수집 대기 회차'`)
      expect(r.rows[0].verification_status).toBe('pending_review') // 기본값: 검증 전
    })
  })

  it('REQ-PLN-010 / REQ-PRG-004 계획 상태: 일시 중지 기록, 미완료 학습이 있으면 목표 완료 불가', async () => {
    await as(C, async () => {
      const uc = await db.query(`insert into public.user_certifications (user_id, certification_id, status) values ($1, 'sqld', 'studying') returning id`, [C])
      const p = await db.query(`insert into public.study_plans (user_id, user_certification_id, start_date, target_date, daily_minutes, study_weekdays, level) values ($1, $2, '2026-11-23', '2026-12-28', 60, '{1,2,3,4,5}', 'beginner') returning id`, [C, uc.rows[0].id])
      planC = p.rows[0].id
      const t = await db.query(`insert into public.study_tasks (plan_id, user_id, topic_id, title, scheduled_date, estimated_minutes) values ($1,$2,'sqld-01','A','2026-11-23',30),($1,$2,'sqld-02','B','2026-11-24',30) returning id`, [planC, C])
      taskC1 = t.rows[0].id
      taskC2 = t.rows[1].id
      await expect(db.query(`update public.study_plans set status = 'paused' where id = $1`, [planC])).rejects.toThrow(/paused_at/)
      const plan = (s: string, extra: object = {}) => JSON.stringify({ id: planC, status: s, paused_at: null, ...extra })
      const ev = (e: string, f: string, to: string) => JSON.stringify({ event: e, from_status: f, to_status: to, note: e })
      await db.query(`select public.apply_plan_transition($1::jsonb, $2::jsonb, '[]'::jsonb, '{}'::uuid[], null)`, [plan('paused', { paused_at: '2026-11-24T00:00:00Z' }), ev('pause', 'active', 'paused')])
      await db.query(`select public.apply_plan_transition($1::jsonb, $2::jsonb, '[]'::jsonb, '{}'::uuid[], null)`, [plan('active'), ev('resume', 'paused', 'active')])
      await expect(db.query(`select public.apply_plan_transition($1::jsonb, $2::jsonb, '[]'::jsonb, '{}'::uuid[], null)`, [plan('completed'), ev('complete', 'active', 'completed')])).rejects.toThrow(/완료하지 않은 학습/)
      await db.query(`update public.study_tasks set status = 'done', completed_at = now() where plan_id = $1`, [planC])
      await db.query(`select public.apply_plan_transition($1::jsonb, $2::jsonb, '[]'::jsonb, '{}'::uuid[], null)`, [plan('completed', { completion_percent: 100 }), ev('complete', 'active', 'completed')])
      const r = await db.query(`select status, completed_at is not null as has_completed_at, completion_percent::float as pct from public.study_plans where id = $1`, [planC])
      expect(r.rows[0]).toEqual({ status: 'completed', has_completed_at: true, pct: 100 })
      const evs = await db.query(`select event from public.plan_status_events where plan_id = $1 order by occurred_at, event`, [planC])
      expect(evs.rows.map((x) => x.event).sort()).toEqual(['complete', 'pause', 'resume'])
    })
    await as(D, async () => {
      const r = await db.query(`select count(*)::int as n from public.plan_status_events`)
      expect(r.rows[0].n).toBe(0)
      await expect(db.query(`insert into public.plan_status_events (plan_id, user_id, event, from_status, to_status) values ($1, $2, 'pause', 'active', 'paused')`, [planC, D])).rejects.toThrow(/row-level security/)
      await expect(db.query(`select public.apply_plan_transition($1::jsonb, null, '[]'::jsonb, '{}'::uuid[], null)`, [JSON.stringify({ id: planC, status: 'active', paused_at: null })])).rejects.toThrow(/찾을 수 없습니다/)
    })
  })

  it('REQ-PRG-007 실제 학습 시간: 여러 번 기록하면 합산, 범위·소유자 검증', async () => {
    await as(C, async () => {
      await db.query(`insert into public.study_time_logs (task_id, user_id, minutes, studied_on) values ($1, $2, 25, '2026-11-23'), ($1, $2, 40, '2026-11-24')`, [taskC1, C])
      let r = await db.query(`select actual_minutes, estimated_minutes from public.study_tasks where id = $1`, [taskC1])
      expect(r.rows[0]).toEqual({ actual_minutes: 65, estimated_minutes: 30 })
      await expect(db.query(`insert into public.study_time_logs (task_id, user_id, minutes, studied_on) values ($1, $2, 0, '2026-11-24')`, [taskC1, C])).rejects.toThrow(/check/)
      await expect(db.query(`insert into public.study_time_logs (task_id, user_id, minutes, studied_on) values ($1, $2, 721, '2026-11-24')`, [taskC1, C])).rejects.toThrow(/check/)
      await db.query(`insert into public.study_time_logs (task_id, user_id, minutes, studied_on) values ($1, $2, 700, '2026-11-24'), ($1, $2, 700, '2026-11-25')`, [taskC2, C])
      await expect(db.query(`insert into public.study_time_logs (task_id, user_id, minutes, studied_on) values ($1, $2, 60, '2026-11-26')`, [taskC2, C])).rejects.toThrow(/1440/)
      const del = await db.query(`delete from public.study_time_logs where task_id = $1 and minutes = 25`, [taskC1])
      expect(del.rowCount).toBe(1)
      r = await db.query(`select actual_minutes from public.study_tasks where id = $1`, [taskC1])
      expect(r.rows[0].actual_minutes).toBe(40)
    })
    await as(D, async () => {
      await expect(db.query(`insert into public.study_time_logs (task_id, user_id, minutes, studied_on) values ($1, $2, 30, '2026-11-24')`, [taskC1, D])).rejects.toThrow()
      const r = await db.query(`select count(*)::int as n from public.study_time_logs`)
      expect(r.rows[0].n).toBe(0)
    })
  })

  it('REQ-QLT-008 문의: 등록 → 관리자 처리 → 작성자 상태 확인, 다른 사용자 접근 차단', async () => {
    let id = ''
    await as(C, async () => {
      // 사용자가 상태·답변을 직접 넣어도 '접수'로 강제
      const r = await db.query(`insert into public.inquiries (user_id, category, title, content, status, admin_note) values ($1, 'cert_info_error', 'SQLD 시험 과목 오류', 'SQLD 과목 명칭이 바뀐 것 같아요.', 'resolved', '자체 처리') returning id, status, admin_note`, [C])
      id = r.rows[0].id
      expect(r.rows[0]).toMatchObject({ status: 'received', admin_note: null })
      await expect(db.query(`insert into public.inquiries (user_id, category, title, content) values ($1, 'other', 'x', '내용은 충분합니다')`, [C])).rejects.toThrow(/check/)
      await expect(db.query(`insert into public.inquiries (user_id, category, title, content) values ($1, 'other', '남의 이름', '다른 사용자로 작성')`, [D])).rejects.toThrow(/row-level security/)
      const u = await db.query(`update public.inquiries set status = 'resolved' where id = $1`, [id])
      expect(u.rowCount).toBe(0)
    })
    await as(D, async () => {
      const r = await db.query(`select count(*)::int as n from public.inquiries`)
      expect(r.rows[0].n).toBe(0)
    })
    await as(ADM, async () => {
      const all = await db.query(`select count(*)::int as n from public.inquiries`)
      expect(all.rows[0].n).toBeGreaterThanOrEqual(1)
      await db.query(`update public.inquiries set status = 'in_progress', admin_note = '확인 중입니다' where id = $1`, [id])
      await db.query(`update public.inquiries set status = 'resolved', admin_note = '수정했습니다' where id = $1`, [id])
      await expect(db.query(`update public.inquiries set content = '관리자가 내용 변조' where id = $1`, [id])).rejects.toThrow(/수정할 수 없습니다/)
    })
    await as(C, async () => {
      const r = await db.query(`select status, admin_note, resolved_at is not null as resolved from public.inquiries where id = $1`, [id])
      expect(r.rows[0]).toEqual({ status: 'resolved', admin_note: '수정했습니다', resolved: true })
    })
  })

  it('REQ-QLT-007 푸시 발송 기록: 사용자는 쓸 수 없고 본인 것만 조회, 같은 알림 성공 기록은 1번만', async () => {
    await as(C, async () => {
      await expect(db.query(`insert into public.push_delivery_log (user_id, dedupe_key, status) values ($1, 'x', 'sent')`, [C])).rejects.toThrow(/permission denied/)
    })
    const sub = await db.query(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://push.example/1', 'k', 'a') returning id`, [C])
    await db.query(`insert into public.push_delivery_log (user_id, subscription_id, dedupe_key, status) values ($1, $2, 'study_start:2026-11-27', 'sent')`, [C, sub.rows[0].id])
    await expect(db.query(`insert into public.push_delivery_log (user_id, subscription_id, dedupe_key, status) values ($1, $2, 'study_start:2026-11-27', 'sent')`, [C, sub.rows[0].id])).rejects.toThrow(/duplicate key/)
    await db.query(`insert into public.push_delivery_log (user_id, subscription_id, dedupe_key, status, error) values ($1, $2, 'overdue:2026-11-27', 'failed', '410 Gone')`, [C, sub.rows[0].id])
    await as(D, async () => {
      const r = await db.query(`select count(*)::int as n from public.push_delivery_log`)
      expect(r.rows[0].n).toBe(0)
    })
  })

  it('기존 학습 데이터 보존: 새 컬럼은 기존 행에서 NULL, 기존 계획 상태 유지', async () => {
    const r = await db.query(`select count(*)::int as n from public.study_plans where status not in ('active','paused','completed','archived')`)
    expect(r.rows[0].n).toBe(0)
    const seed = await db.query(`select count(*)::int as c, count(source_name)::int as s from public.certifications`)
    expect(seed.rows[0]).toEqual({ c: 12, s: 12 })
    const comp = await db.query(`select count(*)::int as n from public.companies where verification_status = 'sample'`)
    expect(comp.rows[0].n).toBe(6)
    const linked = await db.query(`select count(*)::int as n from public.job_postings where company_id is not null`)
    expect(linked.rows[0].n).toBe(6)
  })
})
