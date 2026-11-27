// RLS·제약 조건 검증 (시나리오 J) — 실제 PostgreSQL 에 마이그레이션을 적용한 뒤 실행한다.
// 실행: npm run test:db  (DATABASE_URL 이 없으면 건너뜀)
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const url = process.env.DATABASE_URL
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

describe.skipIf(!url)('Supabase RLS (시나리오 J)', () => {
  const db = new pg.Client({ connectionString: url })
  let planA = ''
  let taskA = ''

  async function as(user: string | null, fn: () => Promise<void>) {
    await db.query('reset role')
    if (user) {
      await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', 'authenticated', false)`, [user])
      await db.query('set role authenticated')
    } else {
      await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
      await db.query('set role anon')
    }
    try {
      await fn()
    } finally {
      await db.query('reset role')
    }
  }

  beforeAll(async () => {
    await db.connect()
    await db.query('reset role')
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'a@test', '{"full_name":"사용자A"}'), ($2, 'b@test', '{"full_name":"사용자B"}') on conflict do nothing`, [A, B])
  })
  afterAll(async () => {
    await db.end()
  })

  it('가입 시 프로필이 자동 생성된다', async () => {
    const r = await db.query('select id, name, role from public.profiles where id = any($1) order by name', [[A, B]])
    expect(r.rows.map((x) => x.name)).toEqual(['사용자A', '사용자B'])
    expect(r.rows.every((x) => x.role === 'user')).toBe(true)
  })

  it('사용자 A는 자기 학습 데이터를 만들 수 있다', async () => {
    await as(A, async () => {
      const uc = await db.query(`insert into public.user_certifications (user_id, certification_id, status, priority, target_exam_date) values ($1, 'sqld', 'studying', 1, '2026-12-28') returning id`, [A])
      const plan = await db.query(`insert into public.study_plans (user_id, user_certification_id, start_date, target_date, daily_minutes, study_weekdays, level) values ($1, $2, '2026-11-23', '2026-12-28', 120, '{1,2,3,4,5}', 'beginner') returning id`, [A, uc.rows[0].id])
      planA = plan.rows[0].id
      const t = await db.query(`insert into public.study_tasks (plan_id, user_id, topic_id, title, scheduled_date, estimated_minutes) values ($1, $2, 'sqld-01', '데이터 모델링', '2026-11-23', 60) returning id`, [planA, A])
      taskA = t.rows[0].id
      const mine = await db.query('select count(*)::int as n from public.study_tasks')
      expect(mine.rows[0].n).toBe(1)
    })
  })

  it('사용자 B는 A의 학습 기록을 읽을 수 없다', async () => {
    await as(B, async () => {
      for (const table of ['study_tasks', 'study_plans', 'user_certifications', 'notifications', 'study_schedule_changes']) {
        const r = await db.query(`select count(*)::int as n from public.${table}`)
        expect(r.rows[0].n, table).toBe(0)
      }
      const prof = await db.query('select id from public.profiles')
      expect(prof.rows.map((r) => r.id)).toEqual([B])
    })
  })

  it('사용자 B는 A의 학습 기록을 수정·삭제할 수 없다', async () => {
    await as(B, async () => {
      const u = await db.query(`update public.study_tasks set status = 'done', completed_at = now() where id = $1`, [taskA])
      expect(u.rowCount).toBe(0)
      const d = await db.query('delete from public.study_tasks where id = $1', [taskA])
      expect(d.rowCount).toBe(0)
      const p = await db.query(`update public.profiles set name = '해킹' where id = $1`, [A])
      expect(p.rowCount).toBe(0)
    })
    const check = await db.query('select status from public.study_tasks where id = $1', [taskA])
    expect(check.rows[0].status).toBe('pending')
  })

  it('사용자 B는 A의 계획에 작업을 끼워 넣을 수 없다', async () => {
    await as(B, async () => {
      await expect(db.query(`insert into public.study_tasks (plan_id, user_id, title, scheduled_date, estimated_minutes) values ($1, $2, 'x', '2026-11-24', 30)`, [planA, B])).rejects.toThrow()
      await expect(db.query(`insert into public.study_tasks (plan_id, user_id, title, scheduled_date, estimated_minutes) values ($1, $2, 'x', '2026-11-24', 30)`, [planA, A])).rejects.toThrow(/row-level security|계획 소유자/)
    })
  })

  it('apply_task_changes RPC 로 다른 사용자의 작업을 바꿀 수 없다', async () => {
    await as(B, async () => {
      const payload = JSON.stringify([{ id: taskA, plan_id: planA, user_id: A, topic_id: 'sqld-01', kind: 'study', title: '변조', scheduled_date: '2026-11-23', estimated_minutes: 1, actual_minutes: null, status: 'pending', completed_at: null, origin_task_id: null }])
      await expect(db.query('select public.apply_task_changes($1::jsonb, $2::uuid[], null)', [payload, [taskA]])).rejects.toThrow()
    })
    const check = await db.query('select title from public.study_tasks where id = $1', [taskA])
    expect(check.rows[0].title).toBe('데이터 모델링')
  })

  it('일반 사용자는 스스로 관리자가 될 수 없고 카탈로그를 수정할 수 없다', async () => {
    await as(B, async () => {
      await expect(db.query(`update public.profiles set role = 'admin' where id = $1`, [B])).rejects.toThrow(/관리자만/)
      await expect(db.query(`insert into public.certifications (id, name, provider, category, difficulty, estimated_study_hours) values ('fake', '가짜', 'x', 'private', 1, 1)`)).rejects.toThrow(/row-level security/)
      const u = await db.query(`update public.certifications set name = '변조' where id = 'sqld'`)
      expect(u.rowCount).toBe(0)
    })
  })

  it('비로그인(anon)은 카탈로그만 읽을 수 있다', async () => {
    await as(null, async () => {
      const c = await db.query('select count(*)::int as n from public.certifications')
      expect(c.rows[0].n).toBe(12)
      // anon 에는 사용자 테이블 권한 자체가 없다 (RLS 이전 단계에서 차단)
      for (const table of ['study_tasks', 'profiles', 'user_certifications', 'notifications']) {
        await expect(db.query(`select count(*) from public.${table}`), table).rejects.toThrow(/permission denied/)
      }
    })
  })

  it('관리자는 카탈로그를 수정할 수 있다', async () => {
    await db.query(`update public.profiles set role = 'admin' where id = $1`, [A]) // SQL Editor(postgres)에서 지정
    await as(A, async () => {
      const u = await db.query(`update public.certifications set verified_at = '2026-11-23' where id = 'sqld'`)
      expect(u.rowCount).toBe(1)
    })
  })

  it('중복 배정 방지·데이터 정합성 제약', async () => {
    await as(A, async () => {
      // 같은 날 같은 단원 대기 작업 중복 불가
      await expect(db.query(`insert into public.study_tasks (plan_id, user_id, topic_id, title, scheduled_date, estimated_minutes) values ($1, $2, 'sqld-01', '중복', '2026-11-23', 30)`, [planA, A])).rejects.toThrow(/duplicate key/)
      // 완료 상태에는 완료 시각이 필요
      await expect(db.query(`update public.study_tasks set status = 'done' where id = $1`, [taskA])).rejects.toThrow(/check constraint/)
      // 시험일은 시작일 이후
      await expect(db.query(`update public.study_plans set target_date = '2026-11-01' where id = $1`, [planA])).rejects.toThrow(/check constraint/)
      // 하루 공부 시간 범위
      await expect(db.query(`update public.profiles set daily_study_minutes = 2000 where id = $1`, [A])).rejects.toThrow(/check constraint/)
    })
  })

  it('apply_task_changes 가 재배분 결과를 원자적으로 적용한다', async () => {
    await as(A, async () => {
      const newId = '33333333-3333-4333-8333-333333333333'
      const ups = [
        { id: taskA, plan_id: planA, user_id: A, topic_id: 'sqld-01', kind: 'study', title: '데이터 모델링', scheduled_date: '2026-11-23', estimated_minutes: 60, actual_minutes: null, status: 'rescheduled', completed_at: null, origin_task_id: null },
        { id: newId, plan_id: planA, user_id: A, topic_id: 'sqld-01', kind: 'study', title: '데이터 모델링 (이월)', scheduled_date: '2026-11-24', estimated_minutes: 60, actual_minutes: null, status: 'pending', completed_at: null, origin_task_id: taskA },
      ]
      const change = { plan_id: planA, change_type: 'reschedule', change_reason: '테스트', before_data: [{ task_id: taskA }], after_data: [{ task_id: newId }] }
      await db.query('select public.apply_task_changes($1::jsonb, $2::uuid[], $3::jsonb)', [JSON.stringify(ups), [], JSON.stringify(change)])
      const r = await db.query('select id, status, origin_task_id from public.study_tasks order by scheduled_date')
      expect(r.rows).toEqual([
        { id: taskA, status: 'rescheduled', origin_task_id: null },
        { id: newId, status: 'pending', origin_task_id: taskA },
      ])
      const ch = await db.query('select count(*)::int as n from public.study_schedule_changes')
      expect(ch.rows[0].n).toBe(1)
    })
  })

  it('save_profile RPC 는 프로필과 관심 직무를 함께 저장한다', async () => {
    await as(B, async () => {
      await db.query(`select public.save_profile($1::jsonb, $2::text[])`, [JSON.stringify({ name: 'B수정', major: '통계학', onboarded: true, terms_agreed: true, terms_version: '2026-11' }), ['data_analyst', 'data_engineer']])
      const p = await db.query('select name, study_weekdays, onboarded from public.profiles')
      expect(p.rows[0]).toEqual({ name: 'B수정', study_weekdays: [1, 2, 3, 4, 5], onboarded: true })
      const j = await db.query('select count(*)::int as n from public.user_job_roles')
      expect(j.rows[0].n).toBe(2)
    })
  })

  it('계정 삭제 시 사용자 데이터가 모두 삭제된다', async () => {
    await as(A, async () => {
      await db.query('select public.delete_my_account()')
    })
    for (const table of ['profiles', 'user_certifications', 'study_plans', 'study_tasks', 'study_schedule_changes']) {
      const r = await db.query(`select count(*)::int as n from public.${table} where ${table === 'profiles' ? 'id' : 'user_id'} = $1`, [A])
      expect(r.rows[0].n, table).toBe(0)
    }
    const users = await db.query('select count(*)::int as n from auth.users where id = $1', [A])
    expect(users.rows[0].n).toBe(0)
  })
})
