import { describe, expect, it } from 'vitest'
import { computeReschedule, findOverdueTasks } from '../src/domain/reschedule'
import { computeReplan } from '../src/domain/replan'
import { ALL_DAYS, NOW, makePlan, makeTask, minutesByDate, planFor } from './helpers'
import type { StudyTask } from '../src/domain/types'

// 2026-11-23 = 월요일
describe('미완료 학습 재배분 (시나리오 D)', () => {
  it('월요일 120분 미완료 + 화~금 30분 여유 → 화~금 30분씩 배정', () => {
    const plan = makePlan('p1', { daily_minutes: 120, target_date: '2026-11-28', study_weekdays: [1, 2, 3, 4, 5] })
    const tasks: StudyTask[] = [
      makeTask('mon', 'p1', '2026-11-23', 120, { topic_id: 'sqld-03', title: 'SQL 기본' }),
      ...['24', '25', '26', '27'].map((d) => makeTask(`d${d}`, 'p1', `2026-11-${d}`, 90, { topic_id: `t${d}` })),
    ]
    const r = computeReschedule({ today: '2026-11-24', includeToday: false, plans: [plan], tasks, globalDailyMinutes: 120, restDates: [], nowIso: NOW })
    expect(r.overdueMinutes).toBe(120)
    expect(r.placedMinutes).toBe(120)
    expect(r.unplacedMinutes).toBe(0)
    const created = r.upserts.filter((t) => t.origin_task_id === 'mon')
    expect(created.map((t) => [t.scheduled_date, t.estimated_minutes])).toEqual([
      ['2026-11-24', 30], ['2026-11-25', 30], ['2026-11-26', 30], ['2026-11-27', 30],
    ])
    // 원본은 삭제되지 않고 rescheduled 로 남는다
    expect(r.upserts.find((t) => t.id === 'mon')!.status).toBe('rescheduled')
    // 변경 전후 기록
    expect(r.changes).toHaveLength(1)
    expect(r.changes[0].before_data[0].minutes).toBe(120)
    expect(r.changes[0].after_data).toHaveLength(4)
  })

  it('완료한 학습은 변경하지 않고, 휴식일·시험일 이후에는 배정하지 않는다', () => {
    const plan = makePlan('p1', { daily_minutes: 60, target_date: '2026-11-30', study_weekdays: ALL_DAYS })
    const tasks: StudyTask[] = [
      makeTask('done1', 'p1', '2026-11-22', 60, { status: 'done', completed_at: '2026-11-22T12:00:00Z' }),
      makeTask('miss', 'p1', '2026-11-22', 100),
    ]
    const r = computeReschedule({ today: '2026-11-23', includeToday: false, plans: [plan], tasks, globalDailyMinutes: 60, restDates: ['2026-11-24'], nowIso: NOW })
    expect(r.upserts.find((t) => t.id === 'done1')).toBeUndefined()
    const dates = r.upserts.filter((t) => t.origin_task_id).map((t) => t.scheduled_date)
    expect(dates).not.toContain('2026-11-24')
    dates.forEach((d) => expect(d < '2026-11-30').toBe(true))
  })

  it('같은 날 같은 단원이 있으면 새로 만들지 않고 합친다 (중복 배정 방지)', () => {
    const plan = makePlan('p1', { daily_minutes: 120, target_date: '2026-11-30' })
    const tasks: StudyTask[] = [
      makeTask('miss', 'p1', '2026-11-22', 40, { topic_id: 'sqld-04', title: '조인 (1/2)' }),
      makeTask('next', 'p1', '2026-11-23', 60, { topic_id: 'sqld-04', title: '조인 (2/2)' }),
    ]
    const r = computeReschedule({ today: '2026-11-23', includeToday: false, plans: [plan], tasks, globalDailyMinutes: 120, restDates: [], nowIso: NOW })
    const merged = r.upserts.find((t) => t.id === 'next')!
    expect(merged.estimated_minutes).toBe(100)
    expect(r.upserts.filter((t) => t.origin_task_id === 'miss')).toHaveLength(0)
  })

  it('들어갈 자리가 없으면 무리하게 배정하지 않고 경고한다 (시나리오 I)', () => {
    const plan = makePlan('p1', { daily_minutes: 60, target_date: '2026-11-26', study_weekdays: ALL_DAYS })
    const tasks: StudyTask[] = [
      makeTask('miss', 'p1', '2026-11-22', 200),
      makeTask('a', 'p1', '2026-11-23', 40), makeTask('b', 'p1', '2026-11-24', 40), makeTask('c', 'p1', '2026-11-25', 40),
    ]
    const r = computeReschedule({ today: '2026-11-23', includeToday: false, plans: [plan], tasks, globalDailyMinutes: 60, restDates: [], nowIso: NOW })
    expect(r.unplacedMinutes).toBe(200)
    expect(r.placedMinutes).toBe(0)
    expect(r.upserts).toHaveLength(0) // 아무 것도 바꾸지 않음
    expect(r.alternatives.length).toBeGreaterThan(0)
    expect(r.messages.join()).toContain('무리하게')
  })

  it('오늘 학습 마감(includeToday) 시 오늘 미완료는 내일부터 배정', () => {
    const plan = makePlan('p1', { daily_minutes: 120 })
    const tasks = [makeTask('today', 'p1', '2026-11-23', 60)]
    expect(findOverdueTasks(tasks, '2026-11-23', false)).toHaveLength(0)
    const r = computeReschedule({ today: '2026-11-23', includeToday: true, plans: [plan], tasks, globalDailyMinutes: 120, restDates: [], nowIso: NOW })
    const created = r.upserts.filter((t) => t.origin_task_id === 'today')
    expect(created[0].scheduled_date).toBe('2026-11-24')
  })

  it('여러 계획을 재배분해도 하루 총 시간을 넘지 않는다', () => {
    const p1 = makePlan('p1', { daily_minutes: 100, target_date: '2026-11-27' })
    const p2 = makePlan('p2', { daily_minutes: 100, target_date: '2026-11-30' })
    const tasks = [
      makeTask('m1', 'p1', '2026-11-22', 150), makeTask('m2', 'p2', '2026-11-22', 150),
      makeTask('x', 'p1', '2026-11-23', 50), makeTask('y', 'p2', '2026-11-23', 50),
    ]
    const r = computeReschedule({ today: '2026-11-23', includeToday: false, plans: [p1, p2], tasks, globalDailyMinutes: 120, restDates: [], nowIso: NOW })
    const merged = new Map(tasks.map((t) => [t.id, t]))
    r.upserts.forEach((t) => merged.set(t.id, t))
    for (const m of minutesByDate([...merged.values()]).values()) expect(m).toBeLessThanOrEqual(120)
    expect(r.unplacedMinutes).toBe(0)
  })
})

describe('시험일 변경 후 재계산 (시나리오 F)', () => {
  it('완료 작업은 유지하고 남은 학습량을 새 기간에 다시 배정한다', () => {
    const { tasks } = planFor('sqld', { startDate: '2026-11-16', examDate: '2026-12-20' })
    const plan = makePlan('plan-sqld', { start_date: '2026-11-16', target_date: '2026-12-20', study_weekdays: [1, 2, 3, 4, 5, 6] })
    // 11/16~11/21 작업 완료 처리
    const withDone = tasks.map((t) => (t.scheduled_date < '2026-11-22' ? { ...t, status: 'done' as const, completed_at: `${t.scheduled_date}T10:00:00Z` } : t))
    const pendingMin = withDone.filter((t) => t.status === 'pending').reduce((s, t) => s + t.estimated_minutes, 0)
    const r = computeReplan({ plan, certName: 'SQLD', tasks: withDone, today: '2026-11-23', newTargetDate: '2027-01-17', planDailyMinutes: 120, globalDailyMinutes: 180, weekdays: [1, 2, 3, 4, 5], restDates: [], nowIso: NOW })
    expect(r.draft.feasible).toBe(true)
    expect(r.remainingMinutes).toBe(pendingMin)
    const created = r.upserts.filter((t) => t.status === 'pending')
    expect(created.reduce((s, t) => s + t.estimated_minutes, 0)).toBe(pendingMin)
    created.forEach((t) => {
      expect(t.scheduled_date >= '2026-11-23').toBe(true)
      expect(t.scheduled_date < '2027-01-17').toBe(true)
    })
    // 완료 작업은 삭제/변경 대상이 아님
    const doneIds = new Set(withDone.filter((t) => t.status === 'done').map((t) => t.id))
    r.deletes.forEach((id) => expect(doneIds.has(id)).toBe(false))
    r.upserts.forEach((t) => expect(doneIds.has(t.id)).toBe(false))
  })
})

describe('휴식일 지정 시 해당 날 학습 이동', () => {
  it('지정한 작업만 옮기고 휴식일에는 배정하지 않는다', () => {
    const plan = makePlan('p1', { daily_minutes: 120, target_date: '2026-12-05' })
    const tasks = [makeTask('a', 'p1', '2026-11-26', 60), makeTask('b', 'p1', '2026-11-27', 60), makeTask('c', 'p1', '2026-11-22', 30)]
    const r = computeReschedule({ today: '2026-11-23', includeToday: false, plans: [plan], tasks, globalDailyMinutes: 120, restDates: ['2026-11-26'], taskIds: ['a'], nowIso: NOW })
    expect(r.perPlan[0].moved.map((t) => t.id)).toEqual(['a']) // 과거 미완료 c 는 대상 아님
    const created = r.upserts.filter((t) => t.origin_task_id === 'a')
    expect(created.every((t) => t.scheduled_date !== '2026-11-26')).toBe(true)
    expect(created.reduce((s, t) => s + t.estimated_minutes, 0)).toBe(60)
  })
})
