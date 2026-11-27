// E2E 시나리오 테스트 (데모 모드, 프로덕션 빌드 대상)
// 실행: npm run build && npm run test:e2e   (vite preview 를 자동으로 띄움)
const { chromium, devices } = require('playwright')
const ONLY = process.env.E2E_FAST ? 8000 : 30000
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

const PORT = 4179
const BASE = `http://localhost:${PORT}`
const SHOTS = process.env.E2E_SHOTS || path.join(__dirname, '../test-results/e2e')
fs.mkdirSync(SHOTS, { recursive: true })

const results = []
async function step(name, fn) {
  try {
    await fn()
    results.push({ name, ok: true })
    console.log(`  ✔ ${name}`)
  } catch (e) {
    results.push({ name, ok: false, err: e.message })
    console.log(`  ✘ ${name}\n      ${e.message.split('\n').slice(0, 14).join('\n      ')}`)
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}
const num = (s) => Number((s.match(/-?\d+(\.\d+)?/) || ['NaN'])[0])

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(BASE)
      if (r.ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('preview server did not start')
}

;(async () => {
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' } })
  const errors = []
  try {
    await waitForServer()
    const browser = await chromium.launch()

    // ───────── 모바일 ─────────
    console.log('\n[모바일: iPhone 13]')
    const mctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' })
    const m = await mctx.newPage()
    m.setDefaultTimeout(ONLY)
    m.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
    m.on('console', (msg) => msg.type() === 'error' && !/fonts|pretendard|Failed to load resource/i.test(msg.text()) && errors.push(`console: ${msg.text()}`))

    await step('시작 화면 표시 + 데모 체험 진입', async () => {
      await m.goto(BASE)
      await m.getByText('나에게 필요한 자격증부터,').waitFor()
      await m.screenshot({ path: `${SHOTS}/m-01-landing.png` })
      await m.getByRole('button', { name: /데모 체험하기/ }).click()
      await m.waitForURL('**/home')
      await m.getByText(/안녕하세요, 데모 사용자님/).waitFor()
    })

    await step('대시보드: 저장 데이터 기반 요약 카드 (SQLD D-35, 오늘 학습)', async () => {
      await m.getByText('SQLD D-35').waitFor()
      const card = await m.getByText(/\d+\/\d+ 완료/).first().textContent()
      assert(/1\/\d+ 완료/.test(card), `오늘의 학습 카드: ${card}`)
      await m.getByText(/완료하지 못한 학습 \d+건/).waitFor()
      await m.screenshot({ path: `${SHOTS}/m-02-dashboard.png`, fullPage: true })
    })

    let beforePct = 0
    await step('시나리오 C: 오늘 학습 체크 → 진도율 즉시 반영', async () => {
      await m.goto(`${BASE}/study`)
      beforePct = num(await m.getByText(/개 완료 · 진도/).textContent())
      const box = m.getByRole('checkbox', { checked: false }).last()
      await box.click()
      await m.waitForTimeout(150)
      const after = num(await m.getByText(/개 완료 · 진도/).textContent())
      assert(after > beforePct, `진도 ${beforePct} → ${after}`)
      await m.screenshot({ path: `${SHOTS}/m-03-study.png`, fullPage: true })
    })

    await step('시나리오 E: 새로고침 후에도 체크 상태 유지', async () => {
      const done1 = await m.getByRole('checkbox', { checked: true }).count()
      await m.reload()
      await m.getByText(/개 완료 · 진도/).waitFor()
      const done2 = await m.getByRole('checkbox', { checked: true }).count()
      assert(done1 === done2 && done2 >= 2, `완료 수 ${done1} vs ${done2}`)
    })

    await step('REQ-PRG-007 실제 학습 시간 두 번 기록 → 합산 표시', async () => {
      await m.getByRole('button', { name: '실제 공부 시간 입력' }).last().click() // 오늘 목록의 항목
      const input = m.getByLabel('이번에 공부한 시간 (분)')
      await input.fill('20')
      await m.getByRole('button', { name: '시간 추가' }).click()
      await m.getByText('합계 20분').waitFor()
      await input.fill('27')
      await m.getByRole('button', { name: '시간 추가' }).click()
      await m.getByText('합계 47분').waitFor()
      await input.fill('721')
      assert(await m.getByRole('button', { name: '시간 추가' }).isDisabled(), '범위 밖 입력이 허용됨')
      await m.keyboard.press('Escape')
      await m.getByText('실제 47분 (2회 합산)').waitFor()
    })

    await step('시나리오 D: 미완료 학습 자동 재배분 (변경 전후 비교 후 적용)', async () => {
      await m.goto(`${BASE}/reschedule`)
      await m.getByText('변경 전 · 미완료').first().waitFor()
      await m.getByText('변경 후 · 새 배정').first().waitFor()
      await m.screenshot({ path: `${SHOTS}/m-04-reschedule-preview.png`, fullPage: true })
      await m.getByRole('button', { name: /재배분/ }).last().click()
      await m.getByText('일정을 재조정했어요').waitFor()
      await m.goto(`${BASE}/home`)
      assert((await m.getByText(/완료하지 못한 학습 \d+건/).count()) === 0, '재배분 후에도 미완료 배너가 남아 있음')
      await m.goto(`${BASE}/notifications`)
      await m.getByText(/학습 일정이 변경되었어요/).first().waitFor()
    })

    await step('시나리오 A: 데이터 분석가 → 관련 자격증 우선 추천', async () => {
      await m.goto(`${BASE}/recommend`)
      await m.getByText('추천 점수').first().waitFor()
      const names = await m.locator('ol > li h3').allTextContents()
      const top = names.slice(0, 4).join(' | ')
      assert(/ADsP|SQL|빅데이터/.test(top), `상위 추천: ${top}`)
      await m.screenshot({ path: `${SHOTS}/m-05-recommend.png` })
    })

    await step('시나리오 B/H: 정보처리기사 학습 계획 생성 (하루 총 시간 준수)', async () => {
      await m.goto(`${BASE}/roadmap`)
      await m.getByRole('link', { name: /학습 계획 만들기/ }).first().click()
      await m.waitForURL('**/plan/new**')
      await m.getByText('일별 학습 계획 미리보기').waitFor()
      await m.screenshot({ path: `${SHOTS}/m-06-plan-create.png`, fullPage: true })
      await m.getByRole('button', { name: /저장/ }).last().click()
      await m.waitForURL(/\/plan\/[0-9a-f-]{36}$/)
      await m.getByText('날짜별 학습').waitFor()
      // 저장된 데이터로 하루 총 시간 검증
      const over = await m.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('certiplan.demo.users.v1'))
        const u = s['demo-user']
        const active = new Set(u.plans.filter((p) => p.status === 'active').map((p) => p.id))
        const per = {}
        for (const t of u.tasks) if (active.has(t.plan_id) && (t.status === 'pending' || t.status === 'done')) per[t.scheduled_date] = (per[t.scheduled_date] || 0) + t.estimated_minutes
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date())
        return Object.entries(per).filter(([d, v]) => d > today && v > u.profile.daily_study_minutes)
      })
      assert(over.length === 0, `하루 총 시간 초과: ${JSON.stringify(over.slice(0, 3))}`)
    })

    await step('시나리오 I: 부족한 기간 → 경고와 대안 표시', async () => {
      // 로드맵에 정처기 외 계획 없는 자격증이 없으면 추천에서 하나 추가
      await m.goto(`${BASE}/recommend`)
      await m.getByText('추천 점수').first().waitFor()
      const add = m.getByRole('button', { name: /내 로드맵에 추가/ }).first()
      if (await add.count()) { await add.click(); await m.waitForTimeout(150) }
      await m.goto(`${BASE}/roadmap`)
      await m.getByRole('link', { name: /학습 계획 만들기/ }).first().click()
      await m.waitForURL('**/plan/new**')
      const tomorrow3 = await m.evaluate(() => { const d = new Date(Date.now() + 9 * 3600e3 + 4 * 86400e3); return d.toISOString().slice(0, 10) })
      await m.getByLabel('목표 시험일').fill(tomorrow3)
      await m.getByText(/이 부족해요/).waitFor()
      await m.getByRole('button', { name: /시험일을 .* 이후로/ }).waitFor()
      await m.screenshot({ path: `${SHOTS}/m-07-plan-shortage.png`, fullPage: true })
    })

    await step('시나리오 F: 시험일 변경 → 계획 재계산', async () => {
      await m.goto(`${BASE}/home`)
      await m.getByRole('link', { name: /SQL 개발자/ }).first().click()
      await m.waitForURL(/\/plan\//)
      await m.getByRole('button', { name: /시험일 변경·재계산/ }).click()
      const later = await m.evaluate(() => new Date(Date.now() + 9 * 3600e3 + 70 * 86400e3).toISOString().slice(0, 10))
      await m.getByLabel('새 목표 시험일').fill(later)
      await m.getByText(/남은 학습/).first().waitFor()
      await m.getByRole('button', { name: '변경 확인하고 적용' }).click()
      await m.getByText(/D-70/).first().waitFor()
    })

    await step('시나리오 G: 취득 완료 → 로드맵 반영', async () => {
      await m.goto(`${BASE}/roadmap`)
      const before = num(await m.getByText(/\/ \d+ 취득/).textContent())
      await m.getByRole('button', { name: /취득 완료/ }).last().click()
      await m.getByRole('dialog').getByRole('button', { name: '저장' }).click()
      await m.waitForTimeout(200)
      const after = num(await m.getByText(/\/ \d+ 취득/).textContent())
      assert(after === before + 1, `취득 ${before} → ${after}`)
      await m.screenshot({ path: `${SHOTS}/m-08-roadmap.png`, fullPage: true })
    })

    await step('캘린더·통계·설정 화면 렌더링', async () => {
      await m.goto(`${BASE}/calendar`)
      await m.getByRole('heading', { name: '학습 캘린더' }).waitFor()
      await m.getByText('완료', { exact: true }).first().waitFor()
      await m.screenshot({ path: `${SHOTS}/m-09-calendar.png`, fullPage: true })
      await m.goto(`${BASE}/stats`)
      await m.getByText('계획 대비 실제 학습 시간').waitFor()
      await m.locator('.recharts-bar-rectangle').first().waitFor()
      await m.screenshot({ path: `${SHOTS}/m-10-stats.png`, fullPage: true })
      await m.goto(`${BASE}/settings`)
      await m.getByText('푸시 알림 (Web Push').waitFor()
      await m.getByText('미설정').waitFor()
    })


    // ───────── 요구사항 v2 시나리오 ─────────
    const iso = (days) => new Date(Date.now() + 9 * 3600e3 + days * 86400e3).toISOString().slice(0, 10)

    await step('REQ-PRG-006 미완료 학습 목록: 우선순위·중요도 표시, 재조정으로 이동', async () => {
      await m.goto(`${BASE}/tasks`)
      await m.getByText(/우선순위/).first().waitFor()
      await m.getByText('#1', { exact: true }).waitFor()
      await m.getByText(/중요도 (높음|보통|낮음)/).first().waitFor()
      await m.getByRole('button', { name: /학습 이력/ }).click()
      await m.getByText(/완료$/).first().waitFor()
      await m.screenshot({ path: `${SHOTS}/m-12-tasks.png`, fullPage: true })
    })

    await step('REQ-PLN-010 학습 계획 일시 중지 → 재개 → 재계산', async () => {
      await m.goto(`${BASE}/home`)
      await m.getByRole('link', { name: /SQL 개발자/ }).first().click()
      await m.waitForURL(/\/plan\//)
      await m.getByRole('button', { name: /일시 중지/ }).click()
      await m.getByText(/일시 중지 중/).waitFor()
      await m.goto(`${BASE}/tasks`)
      await m.getByText('일시 중지된 계획').first().waitFor()
      await m.goto(`${BASE}/home`)
      await m.getByText('일시 중지·완료한 목표').waitFor()
      await m.getByRole('link', { name: /일시 중지 · 재개하기/ }).click()
      await m.getByRole('button', { name: /재개하기/ }).click()
      await m.getByRole('dialog').getByText('변경 전 남은 날').waitFor()
      await m.screenshot({ path: `${SHOTS}/m-13-resume.png`, fullPage: true })
      await m.getByRole('button', { name: '재개하고 일정 다시 계산' }).click()
      await m.getByText('진행 중', { exact: true }).waitFor()
      await m.getByText('일시 중지', { exact: true }).first().waitFor() // 이력 배지
      await m.getByText(/후 재개했습니다/).waitFor()
    })

    await step('REQ-PLN-006 시험일 변경 → 변경 전후 비교 후 적용', async () => {
      await m.getByRole('button', { name: /시험일 변경·재계산/ }).click()
      await m.getByLabel(/새 목표 시험일/).fill(iso(90))
      await m.getByRole('dialog').getByRole('columnheader', { name: '변경 전' }).waitFor()
      await m.getByRole('dialog').getByRole('columnheader', { name: '변경 후' }).waitFor()
      await m.getByRole('button', { name: '변경 확인하고 적용' }).click()
      await m.getByText('D-90').first().waitFor()
    })

    await step('REQ-PRG-004 목표 완료 → REQ-PRG-008 목표 재개 (완료 기록 유지)', async () => {
      // ADsP 계획의 대기 학습을 1개만 남기고 완료 처리 (UI 로 수십 개를 체크하는 대신 저장 데이터 준비)
      await m.evaluate((today) => {
        const k = 'certiplan.demo.users.v1'
        const s = JSON.parse(localStorage.getItem(k))
        const u = s['demo-user']
        const uc = u.userCerts.find((x) => x.certification_id === 'adsp')
        const plan = u.plans.find((p) => p.user_certification_id === uc.id && p.status === 'active')
        const pend = u.tasks.filter((t) => t.plan_id === plan.id && t.status === 'pending')
        pend.forEach((t, i) => { if (i === 0) { t.scheduled_date = today } else { t.status = 'done'; t.completed_at = new Date().toISOString() } })
        localStorage.setItem(k, JSON.stringify(s))
      }, iso(0))
      await m.goto(`${BASE}/study`)
      await m.getByRole('checkbox', { name: /완료$/ }).filter({ hasNot: m.locator('[aria-checked="true"]') }).first().waitFor()
      // ADsP 남은 1개 체크
      const adspTask = m.locator('li', { hasText: 'ADsP' }).getByRole('checkbox', { checked: false }).first()
      await adspTask.click()
      await m.getByText(/ADsP 학습 목표를 완료했어요/).first().waitFor()
      await m.goto(`${BASE}/home`)
      await m.getByRole('link', { name: /목표 완료/ }).click()
      await m.getByText(/학습 목표 완료 🎉/).waitFor()
      await m.getByRole('button', { name: /목표 다시 진행/ }).click()
      await m.getByRole('button', { name: /새 복습 계획 만들기/ }).click()
      await m.getByRole('dialog').getByText(/개 학습 ·/).waitFor()
      await m.getByRole('button', { name: '다시 진행하기' }).click()
      await m.getByText('진행 중', { exact: true }).waitFor()
      await m.getByText('목표 재개').first().waitFor()
      await m.getByText(/필수 학습 \d+개를 모두 완료/).waitFor() // 이전 완료 이력 유지
    })

    await step('REQ-JOB-004 관리자 기업 정보 수정 → 기업 정보 조회에 반영', async () => {
      await m.goto(`${BASE}/admin`)
      await m.getByRole('button', { name: /^기업 \(/ }).click()
      await m.locator('li', { hasText: '가나핀테크' }).getByRole('button', { name: /수정/ }).click()
      await m.getByLabel('업종').fill('핀테크·결제')
      await m.getByRole('dialog').getByRole('button', { name: '저장' }).click()
      await m.getByText('기업 정보를 저장했어요.').waitFor()
      await m.goto(`${BASE}/info?tab=companies`)
      await m.getByText(/핀테크·결제/).first().waitFor()
      await m.getByText('샘플 (실제 기업 아님)').first().waitFor()
      await m.screenshot({ path: `${SHOTS}/m-14-companies.png`, fullPage: true })
    })

    await step('REQ-QLT-008 문의 등록 → 관리자 처리 → 사용자 상태 확인', async () => {
      await m.goto(`${BASE}/support`)
      await m.getByLabel('제목').fill('SQLD 과목 명칭 확인 요청')
      await m.getByLabel('내용').fill('자격증 상세의 시험 과목 명칭이 최신인지 확인 부탁드립니다.')
      await m.getByRole('button', { name: '문의 보내기' }).click()
      await m.getByText('접수됨').first().waitFor()
      await m.goto(`${BASE}/admin`)
      await m.getByRole('button', { name: '문의' }).click()
      await m.locator('li', { hasText: 'SQLD 과목 명칭 확인 요청' }).getByRole('button', { name: '처리 상태 변경' }).click()
      await m.getByLabel('처리 상태').selectOption('resolved')
      await m.getByLabel(/답변/).fill('확인 후 최신 명칭으로 수정했습니다.')
      await m.getByRole('dialog').getByRole('button', { name: '저장' }).click()
      await m.getByText('문의 상태를 변경했어요.').waitFor()
      await m.goto(`${BASE}/support`)
      await m.getByText('처리 완료').first().waitFor()
      await m.getByText(/확인 후 최신 명칭으로 수정했습니다/).waitFor()
    })

    await step('REQ-NTF-005 검증된 접수 일정만 D-3 알림 생성 (미확인 일정은 알림 없음)', async () => {
      await m.goto(`${BASE}/admin`)
      await m.getByRole('button', { name: /^접수 일정/ }).click()
      const add = async (round, status) => {
        await m.getByRole('button', { name: /접수 일정 추가/ }).click()
        await m.getByLabel('자격증').selectOption('sqld')
        await m.getByLabel('회차명').fill(round)
        await m.getByLabel('접수 시작일').fill(iso(3))
        await m.getByLabel('공식 출처 링크').fill('https://www.dataq.or.kr')
        await m.getByLabel('검증 상태').selectOption(status)
        await m.getByRole('dialog').getByRole('button', { name: '저장' }).click()
        await m.getByText('접수 일정을 저장했어요.').last().waitFor()
      }
      await add('E2E 확인 회차', 'verified')
      await add('E2E 미확인 회차', 'pending_review')
      await m.goto(`${BASE}/home`)
      await m.waitForTimeout(800)
      await m.goto(`${BASE}/notifications`)
      await m.getByText(/SQLD 원서 접수 D-3/).waitFor()
      const n = await m.getByText(/원서 접수 D-3/).count()
      assert(n === 1, `접수 알림 ${n}건 (검증된 1건만 기대)`)
      const msg = await m.getByText(/E2E 확인 회차 원서 접수가 3일 후/).textContent()
      assert(/dataq\.or\.kr/.test(msg), `링크 미포함: ${msg}`)
    })

    await step('REQ-PLN-002 요일별 학습 시간 / REQ-NTF-001 알림 시각 08~22시 검증', async () => {
      await m.goto(`${BASE}/settings`)
      await m.getByText('요일별 0~12시간, 30분 단위', { exact: false }).waitFor()
      await m.getByRole('button', { name: '일요일 30분 늘리기' }).click()
      await m.getByLabel('학습 시작 알림 시각').fill('23:00')
      await m.getByText('알림 시각은 08:00~22:00 사이로 설정하세요.').waitFor()
      assert(await m.getByRole('button', { name: /저장/ }).first().isDisabled(), '잘못된 시각인데 저장 가능')
      await m.getByLabel('학습 시작 알림 시각').fill('21:00')
      await m.getByRole('button', { name: /저장/ }).first().click()
      await m.getByText('저장했어요.').first().waitFor()
    })

    await step('온보딩 전체 흐름(약관 동의 포함): 데이터 삭제 → 정보 입력 → 추천 → 로드맵', async () => {
      await m.goto(`${BASE}/settings`)
      await m.getByRole('button', { name: /학습 데이터 삭제/ }).click()
      await m.getByLabel(/삭제.*입력/).fill('삭제')
      await m.getByRole('button', { name: '영구 삭제' }).click()
      await m.waitForURL('**/onboarding')
      // 약관 동의 전 신규 가입 상태를 만들어 가입 절차 전체를 검증 (REQ-USR-003)
      await m.evaluate(() => { const k = 'certiplan.demo.users.v1'; const s = JSON.parse(localStorage.getItem(k)); s['demo-user'].profile.terms_agreed_at = null; localStorage.setItem(k, JSON.stringify(s)) })
      await m.reload()
      await m.getByText('서비스 이용을 위해 약관에 동의해 주세요').waitFor()
      assert(await m.getByRole('button', { name: /동의하고 계속/ }).isDisabled(), '약관 미동의 상태에서 진행 가능')
      await m.getByRole('button', { name: '전체 동의' }).click()
      await m.getByRole('button', { name: /동의하고 계속/ }).click()
      await m.getByLabel('이름 또는 닉네임').fill('김서티')
      await m.getByRole('button', { name: /다음/ }).click()
      await m.getByLabel('전공').fill('통계학과')
      await m.getByRole('button', { name: '3학년' }).click()
      await m.getByRole('button', { name: /다음/ }).click()
      await m.getByRole('button', { name: '데이터 분석가을 대표 희망 직무로' }).click()
      await m.getByRole('button', { name: /다음/ }).click()
      await m.getByRole('button', { name: /다음/ }).click() // 보유 자격증 없음
      await m.getByRole('button', { name: /^입문/ }).click()
      await m.getByRole('button', { name: /다음/ }).click()
      await m.getByRole('button', { name: '평일 2시간' }).click()
      await m.screenshot({ path: `${SHOTS}/m-11-onboarding.png` })
      await m.getByRole('button', { name: /완료하고 추천 받기/ }).click()
      await m.waitForURL('**/recommend')
      await m.getByRole('button', { name: /로드맵 만들기/ }).click()
      await m.waitForURL('**/roadmap')
      const chain = await m.locator('ol li').count()
      assert(chain >= 2, `로드맵 항목 ${chain}`)
      await m.goto(`${BASE}/home`)
      await m.getByText('안녕하세요, 김서티님').waitFor()
      await m.getByText('아직 학습 계획이 없어요').waitFor()
      const terms = await m.evaluate(() => JSON.parse(localStorage.getItem('certiplan.demo.users.v1'))['demo-user'].profile)
      assert(terms.terms_agreed_at && terms.grade === '3' && terms.primary_job_role_id === 'data_analyst' && terms.weekday_minutes.join() === '0,120,120,120,120,120,0', `프로필 저장값: ${JSON.stringify(terms)}`)
    })
    await mctx.close()

    // ───────── 데스크톱 ─────────
    console.log('\n[데스크톱: 1440x900]')
    const dctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' })
    const d = await dctx.newPage()
    d.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
    await step('데스크톱 사이드바 레이아웃 + 주요 화면', async () => {
      await d.goto(BASE)
      await d.getByRole('button', { name: /데모 체험하기/ }).click()
      await d.waitForURL('**/home')
      await d.getByRole('navigation', { name: '주 메뉴' }).waitFor()
      assert(!(await d.getByRole('navigation', { name: '하단 탭' }).isVisible()), '데스크톱에서 하단 탭이 보임')
      await d.screenshot({ path: `${SHOTS}/d-01-dashboard.png`, fullPage: true })
      for (const [p, name] of [['/reschedule', 'reschedule'], ['/calendar', 'calendar'], ['/stats', 'stats'], ['/certs/sqld', 'cert'], ['/info?tab=jobs', 'jobs'], ['/admin', 'admin']]) {
        await d.goto(BASE + p)
        await d.waitForTimeout(400)
        await d.screenshot({ path: `${SHOTS}/d-${name}.png`, fullPage: true })
      }
    })
    await step('가로 스크롤 없음 (모바일 폭 375px 전 화면)', async () => {
      const nctx = await browser.newContext({ viewport: { width: 375, height: 800 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' })
      const n = await nctx.newPage()
      await n.goto(BASE)
      await n.getByRole('button', { name: /데모 체험하기/ }).click()
      await n.waitForURL('**/home')
      const bad = []
      for (const p of ['/home', '/recommend', '/roadmap', '/study', '/reschedule', '/calendar', '/stats', '/info', '/info?tab=jobs', '/info?tab=companies', '/certs/sqld', '/settings', '/me', '/notifications', '/admin', '/plan/new', '/tasks', '/tasks?tab=history', '/support']) {
        await n.goto(BASE + p)
        await n.waitForTimeout(350)
        const w = await n.evaluate(() => document.documentElement.scrollWidth)
        if (w > 376) bad.push(`${p}:${w}`)
      }
      await nctx.close()
      assert(bad.length === 0, `가로 넘침: ${bad.join(', ')}`)
    })
    await dctx.close()
    await browser.close()
  } finally {
    server.kill()
  }

  if (errors.length) console.log('\n브라우저 오류:\n  ' + [...new Set(errors)].join('\n  '))
  const failed = results.filter((r) => !r.ok)
  console.log(`\nE2E 결과: ${results.length - failed.length}/${results.length} 통과${errors.length ? `, 브라우저 오류 ${errors.length}건` : ''}`)
  console.log(`스크린샷: ${SHOTS}`)
  process.exit(failed.length || errors.length ? 1 : 0)
})()
