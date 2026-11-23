import { describe, expect, it } from 'vitest'
import { achievementRate, dailySeries, progressOf, studyStreak, weekAchievement } from '../src/domain/stats'
import { makeTask } from './helpers'

describe('진도율·통계 (시나리오 C)', () => {
  it('오늘 3개 중 2개 완료 → 진도율 즉시 반영', () => {
    const tasks = [makeTask('a', 'p', '2026-11-23', 60), makeTask('b', 'p', '2026-11-23', 60), makeTask('c', 'p', '2026-11-23', 60)]
    expect(progressOf(tasks).percent).toBe(0)
    tasks[0] = { ...tasks[0], status: 'done', completed_at: '2026-11-23T05:00:00Z' }
    tasks[1] = { ...tasks[1], status: 'done', completed_at: '2026-11-23T06:00:00Z' }
    const p = progressOf(tasks)
    expect(p.doneCount).toBe(2)
    expect(p.totalCount).toBe(3)
    expect(p.percent).toBe(66.7)
    expect(achievementRate(tasks, '2026-11-23', '2026-11-23')).toBe(67)
  })
  it('재조정된 원본은 진도율 분모에서 제외되지만 달성률 분모에는 포함된다', () => {
    const tasks = [
      makeTask('orig', 'p', '2026-11-22', 60, { status: 'rescheduled' }),
      makeTask('carry', 'p', '2026-11-23', 60, { origin_task_id: 'orig' }),
      makeTask('d', 'p', '2026-11-22', 60, { status: 'done', completed_at: '2026-11-22T05:00:00Z' }),
    ]
    expect(progressOf(tasks).totalCount).toBe(2)
    expect(achievementRate(tasks, '2026-11-22', '2026-11-23')).toBe(50)
  })
  it('연속 학습 일수 (KST 완료일 기준)', () => {
    const tasks = [
      makeTask('1', 'p', '2026-11-21', 30, { status: 'done', completed_at: '2026-11-21T03:00:00Z' }),
      makeTask('2', 'p', '2026-11-22', 30, { status: 'done', completed_at: '2026-11-21T16:00:00Z' }), // KST 11/22 01:00
      makeTask('3', 'p', '2026-11-23', 30, { status: 'done', completed_at: '2026-11-23T03:00:00Z' }),
    ]
    expect(studyStreak(tasks, '2026-11-23')).toBe(3)
    expect(studyStreak(tasks.slice(0, 2), '2026-11-23')).toBe(2) // 오늘 아직 안 했으면 어제까지
    expect(studyStreak(tasks.slice(0, 1), '2026-11-23')).toBe(0)
  })
  it('계획 대비 실제 학습 시간', () => {
    const tasks = [makeTask('a', 'p', '2026-11-23', 60, { status: 'done', actual_minutes: 45, completed_at: '2026-11-23T03:00:00Z' })]
    const s = dailySeries(tasks, '2026-11-23', '2026-11-24')
    expect(s[0]).toMatchObject({ planned: 60, actual: 45 })
    expect(s[1]).toMatchObject({ planned: 0, actual: 0 })
    expect(weekAchievement([], '2026-11-23')).toBeNull()
  })
})
