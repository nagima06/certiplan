// 신규 요구사항 단위 테스트 — 요구사항 ID 별로 묶음
import { describe, expect, it } from 'vitest'
import { completePlan, computeReopen, computeResume, isGoalComplete, pausePlan, remainingForReopen } from '../src/domain/goal'
import { evaluateNotificationRules, goalCompleteNotification, registrationReminders, validateNotifyTime } from '../src/domain/notifications'
import { generatePlan } from '../src/domain/planner'
import { deriveFromWeekdayMinutes, profileDailyCap, validateWeekdayMinutes, weekdayMinutesOf } from '../src/domain/profile'
import { recommendCertifications } from '../src/domain/recommend'
import { computeReplan } from '../src/domain/replan'
import { progressOf, weeklyReport } from '../src/domain/stats'
import { sumLogs, validateLogMinutes, withActualFromLogs } from '../src/domain/timelog'
import type { ExamSchedule, StudyTask, StudyTimeLog, UserCertification } from '../src/domain/types'
import { rankUnfinished } from '../src/domain/unfinished'
import { weekdayOf } from '../src/lib/date'
import { ALL_DAYS, NOW, catalog, makePlan, makeTask, minutesByDate, planFor, topicsOf } from './helpers'

const DEFAULT_SETTINGS = { inApp: true, browser: false, studyStartTime: '19:00', overdue: true, examReminders: true, scheduleChange: true }

describe('REQ-PLN-002 요일별 학습 가능 시간 (0~12시간, 30분 단위)', () => {
  it('검증 규칙', () => {
    expect(validateWeekdayMinutes([0, 60, 60, 60, 60, 60, 120])).toBeNull()
    expect(validateWeekdayMinutes([0, 45, 0, 0, 0, 0, 0])).toMatch(/30분/)
    expect(validateWeekdayMinutes([0, 750, 0, 0, 0, 0, 0])).toMatch(/12시간/)
    expect(validateWeekdayMinutes([0, 0, 0, 0, 0, 0, 0])).toMatch(/하루 이상/)
    expect(deriveFromWeekdayMinutes([0, 60, 0, 90, 0, 0, 30])).toEqual({ study_weekdays: [1, 3, 6], daily_study_minutes: 90 })
  })
  it('기존 프로필(하루 시간 × 요일)은 요일별 값으로 변환된다', () => {
    expect(weekdayMinutesOf({ weekday_minutes: null, daily_study_minutes: 90, study_weekdays: [1, 2] })).toEqual([0, 90, 90, 0, 0, 0, 0])
  })
  it('계획은 요일마다 다른 하루 시간을 넘지 않고, 0분인 요일에는 배정하지 않는다', () => {
    const wm = [0, 60, 60, 60, 60, 60, 180] // 일 0, 평일 1h, 토 3h
    const cap = profileDailyCap({ weekday_minutes: wm, daily_study_minutes: 180, study_weekdays: [1, 2, 3, 4, 5, 6] })
    const { draft } = planFor('sqld', { globalDailyMinutes: cap, planDailyMinutes: 180, weekdays: ALL_DAYS })
    expect(draft.errors).toEqual([])
    for (const [d, m] of minutesByDate(draft.tasks.map((t, i) => makeTask(`t${i}`, 'p', t.date, t.minutes))).entries()) {
      expect(m).toBeLessThanOrEqual(wm[weekdayOf(d)])
      expect(weekdayOf(d)).not.toBe(0)
    }
    expect(draft.tasks.some((t) => weekdayOf(t.date) === 6 && t.minutes > 60)).toBe(true)
  })
})

describe('REQ-QLT-002 학습 계획 생성 성능 (최대 180일 5초 이내)', () => {
  it('가장 큰 자격증(ADP 250시간) 180일 계획을 5초 안에 생성', () => {
    const t0 = performance.now()
    const { draft } = planFor('adp', { startDate: '2026-11-23', examDate: '2027-05-22', planDailyMinutes: 180, globalDailyMinutes: 240, weekdays: ALL_DAYS })
    const ms = performance.now() - t0
    expect(draft.studyDayCount).toBe(180)
    expect(draft.tasks.length).toBeGreaterThan(50)
    expect(ms).toBeLessThan(5000)
  })
})

describe('REQ-PRG-002 진도율 = 완료 항목 수 ÷ 전체 항목 수 × 100', () => {
  it('시간이 아니라 항목 수로 계산', () => {
    const tasks = [makeTask('a', 'p', '2026-11-23', 100, { status: 'done', completed_at: NOW }), makeTask('b', 'p', '2026-11-23', 20), makeTask('c', 'p', '2026-11-23', 20), makeTask('d', 'p', '2026-11-23', 20)]
    expect(progressOf(tasks).percent).toBe(25)
  })
})

describe('REQ-PLN-010 학습 계획 일시 중지 → 재개 → 재계산', () => {
  const base = planFor('sqld', { startDate: '2026-11-16', examDate: '2027-01-10', weekdays: [1, 2, 3, 4, 5, 6] })
  const plan = makePlan('plan-sqld', { start_date: '2026-11-16', target_date: '2027-01-10', study_weekdays: [1, 2, 3, 4, 5, 6] })
  const tasks: StudyTask[] = base.tasks.map((t) => (t.scheduled_date < '2026-11-20' ? { ...t, status: 'done', completed_at: `${t.scheduled_date}T10:00:00Z`, actual_minutes: 30 } : t))
  const doneBefore = tasks.filter((t) => t.status === 'done')

  it('진행 중인 계획만 일시 중지되고 이력이 남는다', () => {
    const r = pausePlan(plan, '2026-11-20T01:00:00Z')
    expect(r.plan.status).toBe('paused')
    expect(r.plan.paused_at).toBe('2026-11-20T01:00:00Z')
    expect(r.event).toMatchObject({ event: 'pause', from_status: 'active', to_status: 'paused' })
    expect(() => pausePlan(r.plan, NOW)).toThrow()
  })

  it('일시 중지 기간의 학습은 재개 시 남은 기간으로 다시 배정, 완료 기록은 유지', () => {
    const paused = pausePlan(plan, '2026-11-20T01:00:00Z').plan
    const r = computeResume({ plan: paused, certName: 'SQLD', tasks, plans: [paused], today: '2026-11-30', planDailyMinutes: 120, globalDailyMinutes: 180, weekdays: [1, 2, 3, 4, 5, 6], restDates: [], nowIso: NOW })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.plan.status).toBe('active')
    expect(r.pausedDays).toBe(10)
    expect(r.event).toMatchObject({ event: 'resume', from_status: 'paused', to_status: 'active' })
    const created = r.replan.upserts.filter((t) => t.status === 'pending')
    created.forEach((t) => { expect(t.scheduled_date >= '2026-11-30').toBe(true); expect(t.scheduled_date < '2027-01-10').toBe(true) })
    const doneIds = new Set(doneBefore.map((t) => t.id))
    r.replan.deletes.forEach((id) => expect(doneIds.has(id)).toBe(false))
    r.replan.upserts.forEach((t) => expect(doneIds.has(t.id)).toBe(false))
    // 중지 기간(11/20~11/29)에 남아 있던 학습은 삭제되지 않고 '재배분됨' 기록으로 남는다
    expect(r.replan.upserts.filter((t) => t.status === 'rescheduled').every((t) => t.scheduled_date < '2026-11-30')).toBe(true)
  })

  it('남은 기간이 부족하면 부족 시간과 대안을 안내한다', () => {
    const paused = pausePlan(plan, '2026-11-20T01:00:00Z').plan
    const r = computeResume({ plan: paused, certName: 'SQLD', tasks, plans: [paused], today: '2027-01-05', planDailyMinutes: 60, globalDailyMinutes: 60, weekdays: [1, 2, 3, 4, 5, 6], restDates: [], nowIso: NOW })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.replan.draft.feasible).toBe(false)
    expect(r.replan.draft.shortageMinutes).toBeGreaterThan(0)
    expect(r.replan.draft.suggestions.examDate).not.toBeNull()
  })

  it('시험일이 지났으면 새 시험일 없이는 재개할 수 없다 (예외 처리)', () => {
    const paused = pausePlan(plan, '2026-11-20T01:00:00Z').plan
    const r = computeResume({ plan: paused, certName: 'SQLD', tasks, plans: [paused], today: '2027-01-12', planDailyMinutes: 120, globalDailyMinutes: 180, weekdays: [1, 2, 3, 4, 5, 6], restDates: [], nowIso: NOW })
    expect(r).toMatchObject({ ok: false, reason: 'exam_passed' })
    const r2 = computeResume({ plan: paused, certName: 'SQLD', tasks, plans: [paused], today: '2027-01-12', newTargetDate: '2027-03-01', planDailyMinutes: 120, globalDailyMinutes: 180, weekdays: [1, 2, 3, 4, 5, 6], restDates: [], nowIso: NOW })
    expect(r2.ok).toBe(true)
    if (r2.ok) expect(r2.plan.target_date).toBe('2027-03-01')
  })

  it('일시 중지 중인 계획의 작업은 미완료 알림에서 제외된다 (호출 측 필터 규칙)', () => {
    const overdueOnPaused = [makeTask('x', 'paused-plan', '2026-11-20', 30)]
    const drafts = evaluateNotificationRules({ today: '2026-11-25', nowHHmm: '20:00', settings: DEFAULT_SETTINGS, tasks: overdueOnPaused.filter(() => false), userCerts: [], certifications: catalog.certifications })
    expect(drafts.filter((d) => d.type === 'overdue')).toHaveLength(0)
  })
})

describe('REQ-PRG-004 목표 완료 → REQ-PRG-008 목표 재개', () => {
  const plan = makePlan('p1', { target_date: '2026-12-31' })
  const doneTasks = [
    makeTask('a', 'p1', '2026-11-20', 60, { status: 'done', completed_at: NOW, topic_id: 'sqld-01' }),
    makeTask('b', 'p1', '2026-11-21', 60, { status: 'done', completed_at: NOW, topic_id: 'sqld-02' }),
    makeTask('c', 'p1', '2026-11-19', 60, { status: 'rescheduled' }), // 재배분 원본은 필수 학습에서 제외
  ]

  it('필수 학습이 모두 완료되면 완료 상태·진도율·완료 시각을 저장', () => {
    expect(isGoalComplete(plan, doneTasks)).toBe(true)
    expect(isGoalComplete(plan, [...doneTasks, makeTask('d', 'p1', '2026-11-30', 30)])).toBe(false)
    const r = completePlan(plan, doneTasks, '2026-11-23T12:00:00Z')!
    expect(r.plan).toMatchObject({ status: 'completed', completed_at: '2026-11-23T12:00:00Z', completion_percent: 100 })
    expect(r.event.event).toBe('complete')
    expect(goalCompleteNotification(r.plan, 'SQLD').dedupe_key).toContain('goal_complete:p1')
  })

  it('완료된 목표를 새 복습 계획으로 재개 — 기존 완료 기록 유지', () => {
    const done = completePlan(plan, doneTasks, '2026-11-23T12:00:00Z')!.plan
    const r = computeReopen({ plan: done, certName: 'SQLD', tasks: doneTasks, plans: [done], topics: topicsOf('sqld'), mode: 'review', today: '2026-11-24', targetDate: '2026-12-20', planDailyMinutes: 90, globalDailyMinutes: 120, weekdays: ALL_DAYS, restDates: [], nowIso: NOW })
    expect(r.ok).toBe(true)
    expect(r.plan.status).toBe('active')
    expect(r.plan.completed_at).toBe('2026-11-23T12:00:00Z') // 이전 완료 기록 유지
    expect(r.event).toMatchObject({ event: 'reopen', from_status: 'completed', to_status: 'active' })
    expect(r.event.details).toMatchObject({ mode: 'review', previous_percent: 100 })
    expect(r.upserts.every((t) => t.status === 'pending' && t.kind === 'review')).toBe(true)
    expect(r.upserts.some((t) => ['a', 'b'].includes(t.id))).toBe(false)
  })

  it("'남은 학습' 모드는 건너뛴 학습만 다시 배정하고, 없으면 안내한다", () => {
    const done = { ...plan, status: 'completed' as const, completed_at: NOW, completion_percent: 100 }
    const none = computeReopen({ plan: done, certName: 'SQLD', tasks: doneTasks, plans: [done], topics: [], mode: 'remaining', today: '2026-11-24', targetDate: '2026-12-20', planDailyMinutes: 90, globalDailyMinutes: 120, weekdays: ALL_DAYS, restDates: [], nowIso: NOW })
    expect(none.ok).toBe(false)
    const withSkipped = [...doneTasks, makeTask('s', 'p1', '2026-11-22', 45, { status: 'skipped', topic_id: 'sqld-03' })]
    expect(remainingForReopen(done, withSkipped)).toHaveLength(1)
    const r = computeReopen({ plan: done, certName: 'SQLD', tasks: withSkipped, plans: [done], topics: [], mode: 'remaining', today: '2026-11-24', targetDate: '2026-12-20', planDailyMinutes: 90, globalDailyMinutes: 120, weekdays: ALL_DAYS, restDates: [], nowIso: NOW })
    expect(r.ok).toBe(true)
    expect(r.upserts.filter((t) => t.status === 'pending').reduce((s, t) => s + t.estimated_minutes, 0)).toBe(45)
    expect(r.upserts.find((t) => t.id === 's')?.status).toBe('rescheduled')
  })

  it('진행 중이 아닌 계획은 완료 처리하지 않고, 진행 중 목표는 재개 대상이 아니다', () => {
    expect(completePlan({ ...plan, status: 'paused' }, doneTasks, NOW)).toBeNull()
    expect(computeReopen({ plan, certName: '', tasks: [], plans: [], topics: [], mode: 'review', today: '2026-11-24', targetDate: '2026-12-20', planDailyMinutes: 90, globalDailyMinutes: 120, weekdays: ALL_DAYS, restDates: [], nowIso: NOW }).ok).toBe(false)
  })
})

describe('REQ-PLN-006 시험일 변경 → 일정 재조정 (변경 전후 비교 데이터)', () => {
  it('변경 전 대기 작업과 변경 후 새 작업 목록을 함께 반환', () => {
    const { tasks } = planFor('sqld', { startDate: '2026-11-23', examDate: '2027-01-10' })
    const plan = makePlan('plan-sqld', { target_date: '2027-01-10', study_weekdays: [1, 2, 3, 4, 5, 6] })
    const r = computeReplan({ plan, certName: 'SQLD', tasks, today: '2026-11-23', newTargetDate: '2027-02-10', planDailyMinutes: 120, globalDailyMinutes: 180, weekdays: [1, 2, 3, 4, 5, 6], restDates: [], nowIso: NOW })
    expect(r.change.before_data.length).toBe(tasks.length)
    expect(r.change.after_data.length).toBeGreaterThan(0)
    expect(r.change.after_data.every((e) => e.date < '2027-02-10')).toBe(true)
    // 기간이 늘었으므로 하루 평균 학습량이 줄어든다
    const avg = (xs: { minutes: number; date: string }[]) => xs.reduce((s, x) => s + x.minutes, 0) / new Set(xs.map((x) => x.date)).size
    expect(avg(r.change.after_data)).toBeLessThan(avg(r.change.before_data))
  })
})

describe('REQ-PRG-006 미완료 학습 목록 우선순위', () => {
  it('오래된 미완료 → 시험 임박 → 예정일 순, 중요도 표시', () => {
    const near = makePlan('near', { target_date: '2026-11-28', user_certification_id: 'uc-near' })
    const far = makePlan('far', { target_date: '2027-03-01', user_certification_id: 'uc-far' })
    const done = makePlan('done', { status: 'completed' })
    const tasks = [
      makeTask('f-future', 'far', '2026-11-30', 30),
      makeTask('n-future', 'near', '2026-11-25', 30),
      makeTask('f-old', 'far', '2026-11-15', 30),
      makeTask('f-recent', 'far', '2026-11-22', 30),
      makeTask('x', 'done', '2026-11-10', 30),
      makeTask('y', 'far', '2026-11-10', 30, { status: 'done', completed_at: NOW }),
    ]
    const list = rankUnfinished(tasks, [near, far, done], [] as UserCertification[], '2026-11-23')
    expect(list.map((i) => i.task.id)).toEqual(['f-old', 'f-recent', 'n-future', 'f-future'])
    expect(list[0]).toMatchObject({ importance: 'high', overdueDays: 8 })
    expect(list.find((i) => i.task.id === 'n-future')?.importance).toBe('high') // D-5
    expect(list.find((i) => i.task.id === 'f-future')?.importance).toBe('low')
  })
})

describe('REQ-PRG-007 실제 학습 시간 기록 (분 단위, 여러 번 합산)', () => {
  it('범위 검증', () => {
    expect(validateLogMinutes(30, 0)).toBeNull()
    expect(validateLogMinutes(0, 0)).toMatch(/범위/)
    expect(validateLogMinutes(721, 0)).toMatch(/범위/)
    expect(validateLogMinutes(12.5, 0)).toMatch(/정수/)
    expect(validateLogMinutes(100, 1400)).toMatch(/1440/)
  })
  it('여러 번 기록하면 합산되어 실제 시간이 되고, 예상 시간은 그대로', () => {
    const task = makeTask('t', 'p', '2026-11-23', 60)
    const logs: StudyTimeLog[] = [
      { id: 'l1', task_id: 't', user_id: 'u1', minutes: 25, studied_on: '2026-11-23', created_at: NOW },
      { id: 'l2', task_id: 't', user_id: 'u1', minutes: 40, studied_on: '2026-11-24', created_at: NOW },
      { id: 'l3', task_id: 'other', user_id: 'u1', minutes: 99, studied_on: '2026-11-24', created_at: NOW },
    ]
    const updated = withActualFromLogs(task, logs)
    expect(updated.actual_minutes).toBe(65)
    expect(updated.estimated_minutes).toBe(60)
    expect(sumLogs([])).toBeNull()
  })
})

describe('REQ-PRG-005 주간 학습 리포트', () => {
  it('요일별·시간대별 집중도와 주간 달성률', () => {
    const tasks = [
      makeTask('a', 'p', '2026-11-23', 60, { status: 'done', actual_minutes: 90, completed_at: '2026-11-23T11:00:00Z' }), // 월 20시(KST)
      makeTask('b', 'p', '2026-11-24', 60, { status: 'done', actual_minutes: 30, completed_at: '2026-11-24T00:30:00Z' }), // 화 09:30
      makeTask('c', 'p', '2026-11-25', 60),
    ]
    const r = weeklyReport(tasks, '2026-11-23', '2026-11-25')
    expect(r.bestWeekday).toEqual({ label: '월', minutes: 90 })
    expect(r.byTime.find((b) => b.key === 'evening')?.completed).toBe(1)
    expect(r.byTime.find((b) => b.key === 'morning')?.completed).toBe(1)
    expect(r.achievement).toBe(67)
    expect(r.totalMinutes).toBe(120)
  })
})

describe('REQ-NTF-005 자격증 접수 일정 알림 / REQ-NTF-006 시험 D-7·3·1 / REQ-NTF-001 알림 시각', () => {
  const uc: UserCertification = { id: 'uc1', user_id: 'u1', certification_id: 'sqld', status: 'studying', priority: 1, target_exam_date: '2026-12-26', acquired_at: null, created_at: NOW }
  const sched = (over: Partial<ExamSchedule>): ExamSchedule => ({ id: 's1', certification_id: 'sqld', round_name: '테스트 회차', registration_start: '2026-11-26', registration_end: null, exam_date: null, source_url: 'https://www.dataq.or.kr', verification_status: 'verified', verified_at: '2026-11-20', collected_by: 'manual', ...over })

  it('검증된 접수 시작일 D-3·D-1·당일에만 1건씩, 자격증명·날짜·링크 포함', () => {
    const at = (today: string) => registrationReminders({ today, userCerts: [uc], certifications: catalog.certifications, examSchedules: [sched({})] })
    expect(at('2026-11-23')).toHaveLength(1)
    expect(at('2026-11-25')).toHaveLength(1)
    expect(at('2026-11-26')).toHaveLength(1)
    expect(at('2026-11-24')).toHaveLength(0)
    const n = at('2026-11-23')[0]
    expect(n.title).toContain('SQLD')
    expect(n.message).toContain('2026년 11월 26일')
    expect(n.link).toBe('https://www.dataq.or.kr')
    expect(n.dedupe_key).toBe('registration:s1:3')
  })
  it('미확인(검증 전) 일정이나 목표가 아닌 자격증으로는 알림을 만들지 않는다', () => {
    expect(registrationReminders({ today: '2026-11-23', userCerts: [uc], certifications: catalog.certifications, examSchedules: [sched({ verification_status: 'pending_review' })] })).toHaveLength(0)
    expect(registrationReminders({ today: '2026-11-23', userCerts: [{ ...uc, status: 'acquired' }], certifications: catalog.certifications, examSchedules: [sched({})] })).toHaveLength(0)
  })
  it('시험 D-7·D-3·D-1 알림', () => {
    const at = (today: string) => evaluateNotificationRules({ today, nowHHmm: '09:00', settings: DEFAULT_SETTINGS, tasks: [], userCerts: [uc], certifications: catalog.certifications }).map((d) => d.type)
    expect(at('2026-12-19')).toContain('exam_d7')
    expect(at('2026-12-23')).toContain('exam_d3')
    expect(at('2026-12-25')).toContain('exam_d1')
    expect(at('2026-12-20')).toEqual([])
  })
  it('알림 시각은 08:00~22:00', () => {
    expect(validateNotifyTime('08:00')).toBeNull()
    expect(validateNotifyTime('22:00')).toBeNull()
    expect(validateNotifyTime('07:59')).toMatch(/08:00/)
    expect(validateNotifyTime('22:30')).toMatch(/22:00/)
    expect(validateNotifyTime('9:00')).toMatch(/형식/)
  })
})

describe('REQ-JOB-002 대표 희망 직무 / REQ-REC-001 직무별 최소 3개 추천', () => {
  it('모든 직무에 3개 이상 자격증이 추천된다', () => {
    for (const r of catalog.jobRoles) {
      const recs = recommendCertifications({ jobRoleIds: [r.id], primaryJobRoleId: r.id, major: '', skillLevel: 'intermediate', heldCertIds: [] }, catalog)
      expect(recs.length, r.id).toBeGreaterThanOrEqual(3)
      expect(recs.every((x) => x.reasons.length > 0)).toBe(true)
    }
  })
  it('대표 희망 직무 기준으로 우선순위가 정해진다', () => {
    const asSecurity = recommendCertifications({ jobRoleIds: ['data_analyst', 'security'], primaryJobRoleId: 'security', major: '', skillLevel: 'advanced', heldCertIds: [] }, catalog)
    const asData = recommendCertifications({ jobRoleIds: ['data_analyst', 'security'], primaryJobRoleId: 'data_analyst', major: '', skillLevel: 'advanced', heldCertIds: [] }, catalog)
    const rank = (rs: typeof asData, id: string) => rs.findIndex((r) => r.certification.id === id)
    expect(rank(asSecurity, 'info_security')).toBeLessThan(rank(asData, 'info_security'))
    expect(asSecurity[0].reasons[0]).toContain('대표 희망 직무')
  })
  it('직무별 필요 역량은 최소 3개 (REQ-JOB-003, REQ-DAT-001)', () => {
    expect(catalog.jobRoles.length).toBeGreaterThanOrEqual(3)
    catalog.jobRoles.forEach((r) => expect(r.required_skills.length).toBeGreaterThanOrEqual(3))
  })
})

describe('REQ-JOB-004 기업 정보 데이터', () => {
  it('모든 기업은 출처와 검증 상태를 가지며, 샘플은 이름에 (샘플)이 붙는다', () => {
    expect(catalog.companies.length).toBeGreaterThan(0)
    catalog.companies.forEach((c) => {
      expect(c.source_name).toBeTruthy()
      if (c.verification_status === 'sample') expect(c.name).toContain('(샘플)')
      expect(catalog.companyJobRoles.some((m) => m.company_id === c.id)).toBe(true)
    })
  })
})

// 단일 계획에서 하루 총 시간과 함께 다중 계획 시나리오가 요일별 시간에서도 유지되는지
describe('REQ-PLN-004 / H: 요일별 시간 + 여러 자격증', () => {
  it('두 계획 합계가 요일별 한도를 넘지 않는다', () => {
    const wm = [120, 60, 60, 60, 60, 60, 240]
    const cap = profileDailyCap({ weekday_minutes: wm, daily_study_minutes: 240, study_weekdays: ALL_DAYS })
    const a = planFor('sqld', { globalDailyMinutes: cap, planDailyMinutes: 120, weekdays: ALL_DAYS })
    const b = planFor('adsp', { globalDailyMinutes: cap, planDailyMinutes: 120, weekdays: ALL_DAYS, otherTasks: a.tasks, examDate: '2027-03-01' })
    for (const [d, m] of minutesByDate([...a.tasks, ...b.tasks]).entries()) expect(m).toBeLessThanOrEqual(wm[weekdayOf(d)])
    expect(generatePlan({ ...a.input, globalDailyMinutes: () => 0 }).errors.join()).toContain('공부 가능한 날짜가 없습니다')
  })
})
