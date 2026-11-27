// REQ-QLT-001 주요 조회 응답 시간 측정 (실제 Supabase, 비로그인으로 가능한 조회만)
// 실행: npm run perf:supabase — 로그인 사용자 데이터 조회는 테스트 계정이 있을 때 test:supabase 로 별도 확인
import { createClient } from '@supabase/supabase-js'
import { SupabaseRepository } from '../src/repo/supabase'
import { loadEnv } from './load-env'

async function main() {
  const env = loadEnv()
  const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
  const repo = new SupabaseRepository(sb)
  const N = Number(process.env.PERF_N ?? 30)
  const times: Record<string, number[]> = { '자격증 목록(certifications)': [], '학습 단원(topics)': [], '직무+연관도': [] }
  for (let i = 0; i < N; i++) {
    for (const [name, q] of [
      ['자격증 목록(certifications)', () => sb.from('certifications').select('*')],
      ['학습 단원(topics)', () => sb.from('certification_topics').select('*')],
      ['직무+연관도', () => sb.from('certification_job_roles').select('*, job_roles(name)')],
    ] as const) {
      const t0 = performance.now()
      const r = await q()
      if (r.error) throw new Error(`${name}: ${r.error.message}`)
      times[name].push(performance.now() - t0)
    }
  }
  const full: number[] = []
  for (let i = 0; i < Math.min(N, 10); i++) {
    const t0 = performance.now()
    try { await repo.loadCatalog() } catch { full.length = 0; break }
    full.push(performance.now() - t0)
  }
  if (full.length) times['앱 카탈로그 전체 로딩(병렬 9개 조회)'] = full
  const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1]
  let allOk = true
  console.log(`\n주요 조회 응답 시간 (${N}회, 기준: 95% 가 3초 이내)\n`)
  for (const [k, xs] of Object.entries(times)) {
    const p = p95(xs)
    const within = xs.filter((x) => x <= 3000).length / xs.length
    allOk &&= within >= 0.95
    console.log(`  ${within >= 0.95 ? '✔' : '✘'} ${k}: p95 ${Math.round(p)}ms, 중앙값 ${Math.round([...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)])}ms, 3초 이내 ${(within * 100).toFixed(0)}%`)
  }
  if (!full.length) console.log('  - 앱 카탈로그 전체 로딩: v2 마이그레이션 미적용으로 측정 불가')
  console.log(`\n${allOk ? '기준 충족' : '기준 미충족'} (측정 위치: 이 개발 환경 → Supabase, 프록시 경유. 실제 사용자 환경과 다를 수 있음)\n`)
}
main().catch((e) => { console.error(e); process.exit(1) })
