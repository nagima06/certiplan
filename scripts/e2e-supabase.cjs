// 실제 Supabase 대상 브라우저 E2E — 실제 앱 화면으로 프로필 생성 → 온보딩 → 계획 저장 → 체크 → 새로고침·재로그인 유지 → 사용자 분리 검증
// 실행: (개발 서버 실행 중) npm run test:e2e:supabase
// 필요: .env.local 의 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY / TEST_USER_A_* / TEST_USER_B_* (Auto Confirm 된 테스트 계정)
// Google 로그인 화면은 사람이 직접 계정을 입력해야 하므로, 테스트 계정으로 같은 Supabase 세션을 만들어 브라우저에 넣는다.
// (앱 입장에서는 Google 로그인 직후와 동일한 상태: localStorage 의 Supabase 세션)
const { chromium } = require('playwright')
const fs = require('fs')

const env = {}
for (const f of ['.env', '.env.local']) {
  if (!fs.existsSync(f)) continue
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) env[m[1]] = m[2]
  }
}
Object.assign(env, Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(VITE_|TEST_|APP_URL)/.test(k))))
const APP = env.APP_URL || 'http://localhost:5173'
const SB = env.VITE_SUPABASE_URL
const KEY = env.VITE_SUPABASE_ANON_KEY
const REF = new URL(SB || 'https://x.supabase.co').hostname.split('.')[0]
const STORAGE_KEY = `sb-${REF}-auth-token`

const results = []
async function step(name, fn) {
  try { await fn(); results.push(true); console.log(`  ✔ ${name}`) }
  catch (e) { results.push(false); console.log(`  ✘ ${name}\n      ${String(e.message).split('\n').slice(0, 4).join('\n      ')}`) }
}
const assert = (c, m) => { if (!c) throw new Error(m) }

async function signIn(email, password) {
  const r = await fetch(`${SB}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
  const j = await r.json()
  if (!r.ok) throw new Error(`${email} 로그인 실패: ${j.error_description || j.msg || r.status}`)
  return { ...j, expires_at: Math.floor(Date.now() / 1000) + j.expires_in }
}
async function rpc(session, name, body = {}) {
  const r = await fetch(`${SB}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`${name}: ${r.status} ${await r.text()}`)
}
async function rest(session, path) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${session.access_token}` } })
  return r.json()
}

/** 브라우저의 Supabase 요청을 Node 의 fetch 로 중계 (이 개발 컨테이너의 프록시 환경 대응. 일반 PC 에서는 영향 없음) */
async function relay(ctx) {
  await ctx.route(`${SB}/**`, async (route) => {
    const req = route.request()
    try {
      const headers = { ...req.headers() }
      delete headers['host']; delete headers['content-length']
      const res = await fetch(req.url(), { method: req.method(), headers, body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postDataBuffer() ?? undefined })
      const h = Object.fromEntries(res.headers.entries())
      delete h['content-encoding']; delete h['content-length']; delete h['transfer-encoding']
      h['access-control-allow-origin'] = APP
      h['access-control-allow-credentials'] = 'true'
      await route.fulfill({ status: res.status, headers: h, body: Buffer.from(await res.arrayBuffer()) })
    } catch (e) { await route.abort('failed') }
  })
}

async function openAs(browser, session) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' })
  await relay(ctx)
  await ctx.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v) }, [STORAGE_KEY, JSON.stringify(session)])
  const page = await ctx.newPage()
  page.setDefaultTimeout(15000)
  return { ctx, page }
}

;(async () => {
  const need = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'TEST_USER_A_EMAIL', 'TEST_USER_A_PASSWORD', 'TEST_USER_B_EMAIL', 'TEST_USER_B_PASSWORD']
  const missing = need.filter((k) => !env[k])
  if (missing.length) { console.log(`필요한 값이 없습니다: ${missing.join(', ')} (docs/SUPABASE_SETUP.md 7단계)`); process.exit(1) }
  console.log(`\nCertiPlan · 실제 Supabase 브라우저 E2E (${APP})\n`)
  const A = await signIn(env.TEST_USER_A_EMAIL, env.TEST_USER_A_PASSWORD)
  const B = await signIn(env.TEST_USER_B_EMAIL, env.TEST_USER_B_PASSWORD)
  await rpc(A, 'delete_my_data'); await rpc(B, 'delete_my_data') // 깨끗한 상태에서 시작
  const browser = await chromium.launch()
  const errors = []
  let checkedTitle = ''

  const a = await openAs(browser, A)
  a.page.on('pageerror', (e) => errors.push(e.message))

  await step('로그인 세션으로 앱 진입 → 신규 사용자는 온보딩으로 이동 (프로필 자동 생성됨)', async () => {
    await a.page.goto(`${APP}/home`)
    await a.page.waitForURL('**/onboarding')
    const prof = await rest(A, `profiles?select=id,onboarded&id=eq.${A.user.id}`)
    assert(prof.length === 1, '프로필 행이 없습니다 (가입 트리거 확인)')
  })

  await step('온보딩 입력 → Supabase 에 프로필·관심 직무 저장', async () => {
    const p = a.page
    // v2 가입 절차: 약관 동의(최초 1회) → 이름 → 전공·학년 → 대표 희망 직무 → 보유 자격 → 역량 → 요일별 시간
    if (await p.getByText('서비스 이용을 위해 약관에 동의해 주세요').isVisible().catch(() => false)) {
      await p.getByRole('button', { name: '전체 동의' }).click()
      await p.getByRole('button', { name: /동의하고 계속/ }).click()
    }
    await p.getByLabel('이름 또는 닉네임').fill('E2E사용자A'); await p.getByRole('button', { name: /다음/ }).click()
    await p.getByLabel('전공').fill('정보시스템학과'); await p.getByRole('button', { name: '3학년' }).click(); await p.getByRole('button', { name: /다음/ }).click()
    await p.getByRole('button', { name: '데이터 분석가을 대표 희망 직무로' }).click(); await p.getByRole('button', { name: /다음/ }).click()
    await p.getByRole('button', { name: /다음/ }).click()
    await p.getByRole('button', { name: /^입문/ }).click(); await p.getByRole('button', { name: /다음/ }).click()
    await p.getByRole('button', { name: '매일 1시간 30분' }).click() // 오늘(요일 무관) 학습이 배정되도록
    await p.getByRole('button', { name: /완료하고 추천 받기/ }).click()
    await p.waitForURL('**/recommend')
    const prof = await rest(A, `profiles?select=name,major,onboarded,grade,primary_job_role_id,weekday_minutes,terms_agreed_at&id=eq.${A.user.id}`)
    assert(prof[0]?.name === 'E2E사용자A' && prof[0].onboarded === true && prof[0].grade === '3' && prof[0].primary_job_role_id === 'data_analyst' && prof[0].terms_agreed_at, `DB 프로필: ${JSON.stringify(prof)}`)
    assert(JSON.stringify(prof[0].weekday_minutes) === '[90,90,90,90,90,90,90]', `요일별 시간: ${JSON.stringify(prof[0].weekday_minutes)}`)
    const roles = await rest(A, 'user_job_roles?select=job_role_id')
    assert(roles.some((r) => r.job_role_id === 'data_analyst'), `관심 직무: ${JSON.stringify(roles)}`)
  })

  await step('추천 → 로드맵 생성 → 학습 계획 생성·저장', async () => {
    const p = a.page
    await p.getByText('추천 점수').first().waitFor()
    await p.getByRole('button', { name: /로드맵 만들기/ }).click()
    await p.waitForURL('**/roadmap')
    await p.getByRole('link', { name: /학습 계획 만들기/ }).first().click()
    await p.waitForURL('**/plan/new**')
    await p.getByText('일별 학습 계획 미리보기').waitFor()
    await p.getByRole('button', { name: /저장/ }).last().click()
    await p.waitForURL(/\/plan\/[0-9a-f-]{36}$/)
    const plans = await rest(A, 'study_plans?select=id,status')
    const tasks = await rest(A, 'study_tasks?select=id&limit=2000')
    assert(plans.length === 1 && tasks.length > 10, `DB 계획 ${plans.length}, 작업 ${tasks.length}`)
  })

  await step('오늘 학습 완료 체크 → DB 반영', async () => {
    const p = a.page
    await p.goto(`${APP}/study`)
    const box = p.getByRole('checkbox', { checked: false }).first()
    await box.waitFor()
    checkedTitle = (await box.getAttribute('aria-label')).replace(/ 완료$/, '')
    await box.click()
    await p.waitForTimeout(1500)
    const done = await rest(A, 'study_tasks?select=title,status&status=eq.done')
    assert(done.some((t) => t.title === checkedTitle), `DB 완료 작업: ${JSON.stringify(done)}`)
  })

  await step('새로고침 후에도 완료 상태 유지', async () => {
    await a.page.reload()
    await a.page.getByRole('checkbox', { name: `${checkedTitle} 완료 취소` }).waitFor()
  })

  await step('완전히 새 브라우저에서 다시 로그인해도 데이터 유지', async () => {
    const A2 = await signIn(env.TEST_USER_A_EMAIL, env.TEST_USER_A_PASSWORD)
    const a2 = await openAs(browser, A2)
    await a2.page.goto(`${APP}/home`)
    await a2.page.getByText('안녕하세요, E2E사용자A님').waitFor()
    await a2.page.goto(`${APP}/study`)
    await a2.page.getByRole('checkbox', { name: `${checkedTitle} 완료 취소` }).waitFor()
    await a2.ctx.close()
  })

  await step('다른 사용자(B)에게는 A의 데이터가 보이지 않음', async () => {
    const b = await openAs(browser, B)
    await b.page.goto(`${APP}/home`)
    await b.page.waitForURL('**/onboarding') // B 는 데이터 없는 신규 상태
    const tasks = await rest(B, 'study_tasks?select=id')
    assert(Array.isArray(tasks) && tasks.length === 0, `B 에게 보이는 작업 ${tasks.length}`)
    await b.ctx.close()
  })

  await step('데모 모드는 실제 계정과 분리되어 그대로 동작', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const p = await ctx.newPage()
    await p.goto(APP)
    await p.getByRole('button', { name: /데모 체험하기/ }).click()
    await p.getByText(/안녕하세요, 데모 사용자님/).waitFor()
    const demoInDb = await rest(A, 'profiles?select=name')
    assert(!demoInDb.some((x) => x.name === '데모 사용자'), '데모 데이터가 DB에 들어감')
    await ctx.close()
  })

  await a.ctx.close()
  await browser.close()
  await rpc(A, 'delete_my_data'); await rpc(B, 'delete_my_data')
  console.log('  ✔ 테스트 데이터 정리 완료 (테스트 계정은 유지)')
  if (errors.length) console.log('브라우저 오류:', errors)
  const failed = results.filter((x) => !x).length
  console.log(`\n결과: ${results.length - failed}/${results.length} 통과\n`)
  process.exit(failed || errors.length ? 1 : 0)
})().catch((e) => { console.error(`✘ ${e.message}`); process.exit(1) })
