// 실제 Supabase 프로젝트 대상 통합 테스트: npm run test:supabase
// 앱과 똑같은 SupabaseRepository 코드로 사용자별 저장 → 재로그인(새 클라이언트) 후 유지 → 타 사용자 차단을 검증한다.
// 준비: Supabase 대시보드 → Authentication → Users → "Add user"(Auto Confirm) 로 테스트 계정 2개 생성 후
//       .env.local 에 TEST_USER_A_EMAIL / TEST_USER_A_PASSWORD / TEST_USER_B_EMAIL / TEST_USER_B_PASSWORD 입력
// 테스트가 만든 학습 데이터는 마지막에 delete_my_data 로 정리한다. (테스트 계정 자체는 남음)
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { draftToTasks, generatePlan } from '../src/domain/planner'
import { progressOf } from '../src/domain/stats'
import type { Profile, StudyPlan, UserCertification } from '../src/domain/types'
import { todayKst, addDays } from '../src/lib/date'
import { uuid } from '../src/lib/id'
import { SupabaseRepository } from '../src/repo/supabase'
import { loadEnv } from './load-env'

const env = loadEnv()
let pass = 0
let fail = 0
async function step(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    pass++
    console.log(`  ✔ ${name}`)
  } catch (e) {
    fail++
    console.log(`  ✘ ${name}\n      ${e instanceof Error ? e.message : e}`)
  }
}
function assert(c: unknown, m: string): asserts c {
  if (!c) throw new Error(m)
}

async function login(email: string, password: string): Promise<{ sb: SupabaseClient; uid: string }> {
  const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await sb.auth.signInWithPassword({ email, password })
  if (error || !data.user) throw new Error(`${email} 로그인 실패: ${error?.message}. Authentication → Sign In / Providers 에서 Email 이 켜져 있는지, 계정이 확인(Confirmed)되었는지 확인하세요.`)
  return { sb, uid: data.user.id }
}

async function main() {
  const need = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'TEST_USER_A_EMAIL', 'TEST_USER_A_PASSWORD', 'TEST_USER_B_EMAIL', 'TEST_USER_B_PASSWORD']
  const missing = need.filter((k) => !env[k])
  if (missing.length) {
    console.log(`\n필요한 환경변수가 없습니다: ${missing.join(', ')}\ndocs/SUPABASE_SETUP.md 7단계를 참고하세요.\n`)
    process.exit(1)
  }
  console.log('\nCertiPlan · 실제 Supabase 통합 테스트\n')
  const today = todayKst()
  const A = await login(env.TEST_USER_A_EMAIL, env.TEST_USER_A_PASSWORD)
  const B = await login(env.TEST_USER_B_EMAIL, env.TEST_USER_B_PASSWORD)
  const repoA = new SupabaseRepository(A.sb)
  const repoB = new SupabaseRepository(B.sb)
  await repoA.deleteAllUserData()
  await repoB.deleteAllUserData()

  const catalog = await repoA.loadCatalog()
  let planId = ''
  let firstTaskId = ''

  await step('가입 시 프로필 자동 생성 (트리거)', async () => {
    const d = await repoA.loadUserData(A.uid)
    assert(d.profile?.id === A.uid, '프로필이 없습니다. handle_new_user 트리거를 확인하세요.')
    assert(d.profile.role === 'user' || d.profile.role === 'admin', 'role 값 이상')
  })

  await step('사용자 A: 온보딩 프로필·관심 직무 저장', async () => {
    const d = await repoA.loadUserData(A.uid)
    const profile: Profile = { ...d.profile!, name: '통합테스트A', major: '통계학과', skill_level: 'beginner', daily_study_minutes: 120, study_weekdays: [1, 2, 3, 4, 5, 6], onboarded: true }
    await repoA.saveProfile(profile, ['data_analyst'])
  })

  await step('사용자 A: 로드맵 추가 + SQLD 학습 계획 생성·저장', async () => {
    const uc: UserCertification = { id: uuid(), user_id: A.uid, certification_id: 'sqld', status: 'studying', priority: 1, target_exam_date: addDays(today, 40), acquired_at: null, created_at: new Date().toISOString() }
    await repoA.upsertUserCerts([uc])
    const draft = generatePlan({ certName: 'SQLD', topics: catalog.topics.filter((t) => t.certification_id === 'sqld'), level: 'beginner', startDate: today, examDate: uc.target_exam_date!, planDailyMinutes: 120, globalDailyMinutes: 120, weekdays: [1, 2, 3, 4, 5, 6], restDates: [], otherTasks: [] })
    assert(draft.feasible && draft.tasks.length > 0, '계획 생성 실패')
    const plan: StudyPlan = { id: uuid(), user_id: A.uid, user_certification_id: uc.id, start_date: today, target_date: uc.target_exam_date!, daily_minutes: 120, study_weekdays: [1, 2, 3, 4, 5, 6], level: 'beginner', status: 'active', created_at: new Date().toISOString() }
    const tasks = draftToTasks(draft, plan.id, A.uid, plan.created_at)
    await repoA.createPlan(plan, tasks, [])
    planId = plan.id
    firstTaskId = tasks[0].id
  })

  await step('사용자 A: 학습 완료 체크 + 실제 시간 저장', async () => {
    const d = await repoA.loadUserData(A.uid)
    const t = d.tasks.find((x) => x.id === firstTaskId)!
    await repoA.updateTask({ ...t, status: 'done', completed_at: new Date().toISOString(), actual_minutes: 42 })
  })

  await step('재로그인(새 세션) 후에도 프로필·계획·완료 기록 유지 (새로고침과 동일)', async () => {
    const A2 = await login(env.TEST_USER_A_EMAIL, env.TEST_USER_A_PASSWORD)
    const d = await new SupabaseRepository(A2.sb).loadUserData(A2.uid)
    assert(d.profile?.name === '통합테스트A' && d.profile.onboarded, '프로필이 유지되지 않음')
    assert(d.jobRoleIds.join() === 'data_analyst', `관심 직무: ${d.jobRoleIds}`)
    assert(d.plans.some((p) => p.id === planId), '계획이 유지되지 않음')
    const t = d.tasks.find((x) => x.id === firstTaskId)
    assert(t?.status === 'done' && t.actual_minutes === 42, `완료 기록: ${JSON.stringify(t)}`)
    assert(progressOf(d.tasks).percent > 0, '진도율이 0')
  })

  await step('사용자 B는 A의 데이터를 볼 수 없음', async () => {
    const d = await repoB.loadUserData(B.uid)
    assert(d.tasks.length === 0 && d.plans.length === 0, `B 에게 보이는 작업 ${d.tasks.length}, 계획 ${d.plans.length}`)
    const direct = await B.sb.from('study_tasks').select('id').eq('user_id', A.uid)
    assert((direct.data ?? []).length === 0, 'B 가 A 의 작업을 직접 조회함')
  })

  await step('사용자 B는 A의 학습 기록을 수정할 수 없음', async () => {
    const res = await B.sb.from('study_tasks').update({ title: '변조' }).eq('id', firstTaskId).select('id')
    assert((res.data ?? []).length === 0, 'B 가 A 의 작업을 수정함')
    const d = await repoA.loadUserData(A.uid)
    assert(d.tasks.find((x) => x.id === firstTaskId)?.title !== '변조', '실제로 변경됨')
  })

  await step('일반 사용자는 스스로 관리자가 될 수 없음', async () => {
    const res = await B.sb.from('profiles').update({ role: 'admin' }).eq('id', B.uid)
    assert(res.error, '권한 상승이 허용됨')
  })

  await step('테스트 데이터 정리', async () => {
    await repoA.deleteAllUserData()
    const d = await repoA.loadUserData(A.uid)
    assert(d.plans.length === 0 && d.tasks.length === 0, '정리 실패')
  })

  console.log(`\n결과: ${pass} 통과 / ${fail} 실패\n`)
  process.exit(fail ? 1 : 0)
}

main().catch((e) => {
  console.error(`\n✘ ${e instanceof Error ? e.message : e}\n`)
  process.exit(1)
})
