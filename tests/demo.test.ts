import { describe, expect, it } from 'vitest'
import { createDemoUserData } from '../src/data/demo'
import { computeReschedule, findOverdueTasks } from '../src/domain/reschedule'
import { LocalRepository } from '../src/repo/local'
import { catalog, minutesByDate } from './helpers'

const TODAY = '2026-11-23'

describe('데모 데이터', () => {
  const d = createDemoUserData(catalog, TODAY)
  it('SQLD·ADsP 계획에 완료/미완료/오늘 학습이 모두 있다', () => {
    expect(d.plans).toHaveLength(2)
    expect(d.tasks.some((t) => t.status === 'done')).toBe(true)
    expect(findOverdueTasks(d.tasks, TODAY, false).length).toBeGreaterThan(0)
    expect(d.tasks.some((t) => t.scheduled_date === TODAY)).toBe(true)
  })
  it('하루 총 공부 시간을 넘지 않는다', () => {
    for (const m of minutesByDate(d.tasks).values()) expect(m).toBeLessThanOrEqual(d.profile!.daily_study_minutes)
  })
  it('미완료 학습은 남은 일정에 모두 재배분할 수 있다', () => {
    const r = computeReschedule({ today: TODAY, includeToday: false, plans: d.plans, tasks: d.tasks, globalDailyMinutes: d.profile!.daily_study_minutes, restDates: [], nowIso: '2026-11-23T00:00:00Z' })
    expect(r.overdueMinutes).toBeGreaterThan(0)
    expect(r.unplacedMinutes).toBe(0)
  })
})

describe('LocalRepository 저장 유지 (시나리오 E)', () => {
  it('완료 체크가 저장소를 다시 열어도 유지된다', async () => {
    const mem = new Map<string, string>()
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }
    const repo1 = new LocalRepository(storage)
    const d = createDemoUserData(catalog, TODAY)
    repo1.seedUser('demo-user', d)
    const t = d.tasks.find((x) => x.status === 'pending')!
    await repo1.updateTask({ ...t, status: 'done', completed_at: '2026-11-23T03:00:00Z', actual_minutes: 30 })
    const repo2 = new LocalRepository(storage) // 새로고침/재로그인 가정
    const loaded = await repo2.loadUserData('demo-user')
    expect(loaded.tasks.find((x) => x.id === t.id)).toMatchObject({ status: 'done', actual_minutes: 30 })
  })
  it('완료 기록은 재배분 결과로 덮어쓰지 않는다', async () => {
    const mem = new Map<string, string>()
    const repo = new LocalRepository({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) })
    const d = createDemoUserData(catalog, TODAY)
    repo.seedUser('demo-user', d)
    const done = d.tasks.find((x) => x.status === 'done')!
    await repo.applyTaskChanges({ upserts: [{ ...done, status: 'pending', completed_at: null }], deletes: [done.id] })
    const loaded = await repo.loadUserData('demo-user')
    expect(loaded.tasks.find((x) => x.id === done.id)!.status).toBe('done')
  })
})
