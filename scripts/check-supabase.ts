// Supabase 연결 진단: npm run check:supabase
// 공개(anon) 키만 사용한다. service_role 키는 필요 없고 사용하지도 않는다.
import { createClient } from '@supabase/supabase-js'
import { loadEnv } from './load-env'

const env = loadEnv()
const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_ANON_KEY
let failed = 0
const ok = (m: string) => console.log(`  ✔ ${m}`)
const bad = (m: string, hint?: string) => { failed++; console.log(`  ✘ ${m}${hint ? `\n      → ${hint}` : ''}`) }

async function main() {
  console.log('\nCertiPlan · Supabase 연결 진단\n')
  if (!url || !key || url.includes('YOUR-PROJECT')) {
    bad('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY 가 설정되지 않았습니다.', '.env.local 파일에 값을 넣으세요 (docs/SUPABASE_SETUP.md 3단계)')
    return
  }
  if (key.startsWith('sb_secret_') || /service_role/.test(Buffer.from(key.split('.')[1] ?? '', 'base64').toString())) {
    bad('VITE_SUPABASE_ANON_KEY 에 service_role 키가 들어 있습니다!', '즉시 Publishable(sb_publishable_…) 또는 anon 키로 바꾸세요. 비밀 키는 브라우저에 노출되면 안 됩니다. 이미 노출됐다면 대시보드에서 키를 재발급하세요.')
    return
  }
  ok(`프로젝트 URL: ${url}`)
  const sb = createClient(url, key, { auth: { persistSession: false } })

  const counts: Array<[string, number]> = [['job_roles', 10], ['certifications', 12], ['certification_topics', 82], ['certification_job_roles', 1], ['job_postings', 1]]
  for (const [t, min] of counts) {
    const { count, error } = await sb.from(t).select('*', { count: 'exact', head: true })
    if (error || count === null) bad(`${t} 조회 실패: ${error?.message ?? '테이블 없음'}`, error?.code === '42P01' || /does not exist|schema cache/.test(error?.message ?? '') || count === null ? '마이그레이션 SQL 을 실행했는지 확인하세요 (2단계)' : undefined)
    else if ((count ?? 0) < min) bad(`${t}: ${count}건 (기대 ${min}건 이상)`, '시드 SQL(supabase/seed.sql)을 실행하세요 (2단계)')
    else ok(`${t}: ${count}건`)
  }

  for (const t of ['profiles', 'study_tasks', 'user_certifications']) {
    const { data, error } = await sb.from(t).select('*').limit(1)
    if (error && /fetch failed|network|Failed to fetch/i.test(error.message)) bad(`${t} 접근 검사 불가 (네트워크 오류: ${error.message})`)
    else if (error ? error.code === '42501' || /permission denied/i.test(error.message) : (data ?? []).length === 0) ok(`비로그인 상태에서 ${t} 접근 차단됨${error ? ' (권한 없음)' : ' (0건)'}`)
    else if (error) bad(`${t} 예상하지 못한 오류: ${error.message}`)
    else bad(`비로그인 상태에서 ${t} 데이터가 보입니다!`, 'RLS 가 꺼져 있습니다. 마이그레이션을 다시 확인하세요.')
  }

  // 요구사항 v2 마이그레이션(20261127000000_requirements_v2.sql) 적용 여부
  const v2 = await sb.from('companies').select('*', { count: 'exact', head: true })
  if (v2.error || v2.count === null) bad('v2 마이그레이션 미적용: companies 테이블이 없습니다', 'SQL Editor 에서 supabase/migrations/20261127000000_requirements_v2.sql 실행 후 seed.sql 을 다시 실행하세요')
  else if ((v2.count ?? 0) < 6) bad(`companies: ${v2.count}건 (샘플 6건 기대)`, 'v2 마이그레이션 후 supabase/seed.sql 을 다시 실행하세요')
  else ok(`v2 마이그레이션 적용됨 (companies ${v2.count}건)`)
  const sched = await sb.from('certification_exam_schedules').select('*', { count: 'exact', head: true })
  if (sched.error || sched.count === null) bad('certification_exam_schedules 테이블이 없습니다 (v2 미적용)')
  else ok(`접수 일정 테이블: ${sched.count}건 (확인된 일정만 알림에 사용)`)
  const ens = await sb.rpc('ensure_my_profile')
  if (ens.error && /Could not find the function|does not exist/.test(ens.error.message)) bad('ensure_my_profile 함수가 없습니다', 'v2 마이그레이션을 실행하세요')
  else if (ens.error) ok('ensure_my_profile 함수 존재, 비로그인 실행 차단됨')
  const inq = await sb.from('inquiries').select('*').limit(1)
  if (inq.error && /permission denied|row-level/.test(inq.error.message)) ok('비로그인 상태에서 inquiries 접근 차단됨')
  else if (inq.error && /schema cache|does not exist/.test(inq.error.message)) bad('inquiries 테이블이 없습니다 (v2 미적용)')
  else if (inq.error) bad(`inquiries 검사 실패: ${inq.error.message}`)
  else if ((inq.data ?? []).length === 0) ok('비로그인 상태에서 inquiries 접근 차단됨 (0건)')
  else bad('비로그인 상태에서 문의가 보입니다!', 'RLS 확인 필요')

  const rpc = await sb.rpc('apply_task_changes', { p_upserts: [], p_deletes: [], p_change: null })
  if (!rpc.error) bad('비로그인 상태에서 RPC 실행이 허용됩니다', '마이그레이션의 revoke/grant 구문을 확인하세요')
  else if (/fetch failed|network/i.test(rpc.error.message)) bad(`RPC 검사 불가 (네트워크 오류: ${rpc.error.message})`)
  else if (/Could not find the function|does not exist/.test(rpc.error.message)) bad('RPC 함수가 없습니다', '마이그레이션 SQL 전체를 실행했는지 확인하세요')
  else ok(`RPC 함수 존재, 비로그인 실행 차단됨 (${rpc.error.code ?? rpc.error.message})`)

  const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
  if (!res.ok) bad(`인증 설정 조회 실패 (HTTP ${res.status})`)
  else {
    const s = (await res.json()) as { external?: Record<string, boolean> }
    if (s.external?.google) ok('Google 로그인 제공자 활성화됨')
    else bad('Google 로그인 제공자가 꺼져 있습니다', 'Authentication → Sign In / Providers → Google 활성화 (5단계)')
  }
}

main()
  .catch((e) => bad(`네트워크 오류: ${e instanceof Error ? e.message : e}`, 'URL 이 올바른지, 프로젝트가 일시 중지(paused) 상태가 아닌지 확인하세요'))
  .finally(() => {
    console.log(failed ? `\n${failed}개 항목을 확인하세요.\n` : '\n모든 진단 통과 ✅\n')
    process.exit(failed ? 1 : 0)
  })
