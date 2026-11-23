import { describe, expect, it } from 'vitest'
import { weekdayOf } from '../src/lib/date'
import { planFor, minutesByDate, topicsOf } from './helpers'
import { generatePlan } from '../src/domain/planner'

describe('학습 계획 생성 (시나리오 B)', () => {
  const { draft, input } = planFor('sqld')

  it('SQLD 계획이 날짜별로 생성되고 모든 단원이 포함된다', () => {
    expect(draft.feasible).toBe(true)
    expect(draft.errors).toEqual([])
    expect(draft.tasks.length).toBeGreaterThan(10)
    const topicIds = new Set(draft.tasks.map((t) => t.topicId).filter(Boolean))
    expect(topicIds.size).toBe(topicsOf('sqld').length)
    expect(draft.tasks.some((t) => t.kind === 'review')).toBe(true)
    expect(draft.tasks.some((t) => t.kind === 'mock')).toBe(true)
    expect(draft.tasks.some((t) => t.kind === 'final_review')).toBe(true)
  })
  it('하루 공부 시간을 넘지 않고, 공부 요일에만, 시험일 전까지만 배정한다', () => {
    const per = new Map<string, number>()
    for (const t of draft.tasks) per.set(t.date, (per.get(t.date) ?? 0) + t.minutes)
    for (const [d, m] of per) {
      expect(m).toBeLessThanOrEqual(input.planDailyMinutes)
      expect(d < input.examDate).toBe(true)
      expect(d >= input.startDate).toBe(true)
      expect(input.weekdays).toContain(weekdayOf(d))
    }
  })
  it('같은 날 같은 단원이 두 번 배정되지 않는다', () => {
    const keys = draft.tasks.filter((t) => t.topicId).map((t) => `${t.date}|${t.topicId}`)
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('최종 복습 기간은 본 학습 이후에 확보된다', () => {
    expect(draft.finalReviewStart).not.toBeNull()
    const lastStudy = draft.tasks.filter((t) => t.kind === 'study').map((t) => t.date).sort().at(-1)!
    expect(lastStudy < draft.finalReviewStart!).toBe(true)
    const mocks = draft.tasks.filter((t) => t.kind === 'mock')
    mocks.forEach((m) => expect(m.date >= draft.finalReviewStart!).toBe(true))
  })
  it('배정 총량 = 필요 학습량', () => {
    expect(draft.placedMinutes).toBe(draft.requiredMinutes)
    expect(draft.tasks.reduce((s, t) => s + t.minutes, 0)).toBe(draft.requiredMinutes)
  })
  it('입문자는 학습량이 더 많다', () => {
    const beginner = planFor('sqld', { level: 'beginner' }).draft
    expect(beginner.requiredMinutes).toBeGreaterThan(draft.requiredMinutes)
  })
  it('기간이 부족하면 부족 시간과 대안을 제시한다', () => {
    const tight = planFor('sqld', { examDate: '2026-12-01', planDailyMinutes: 60 }).draft
    expect(tight.feasible).toBe(false)
    expect(tight.shortageMinutes).toBeGreaterThan(0)
    expect(tight.warnings.join()).toContain('부족')
    expect(tight.suggestions.examDate).not.toBeNull()
    expect(tight.suggestions.examDate! > '2026-12-01').toBe(true)
    // 제안한 시험일로 다시 만들면 가능해야 한다
    const retry = planFor('sqld', { examDate: tight.suggestions.examDate!, planDailyMinutes: 60 }).draft
    expect(retry.feasible).toBe(true)
  })
  it('잘못된 입력은 오류를 반환한다', () => {
    const bad = generatePlan({ ...input, examDate: input.startDate })
    expect(bad.errors.length).toBeGreaterThan(0)
    expect(generatePlan({ ...input, weekdays: [] }).errors.length).toBeGreaterThan(0)
  })
  it('휴식일에는 배정하지 않는다', () => {
    const { draft: d } = planFor('sqld', { restDates: ['2026-11-24', '2026-11-25'] })
    expect(d.tasks.some((t) => t.date === '2026-11-24' || t.date === '2026-11-25')).toBe(false)
  })
})

describe('여러 자격증 동시 준비 (시나리오 H)', () => {
  it('두 번째 계획은 하루 총 공부 시간을 넘지 않는다', () => {
    const a = planFor('sqld', { planDailyMinutes: 120, globalDailyMinutes: 150 })
    const b = planFor('adsp', { planDailyMinutes: 90, globalDailyMinutes: 150, otherTasks: a.tasks })
    const total = minutesByDate([...a.tasks, ...b.tasks])
    for (const m of total.values()) expect(m).toBeLessThanOrEqual(150)
    expect(b.draft.warnings.join()).toContain('겹치는')
  })
})
