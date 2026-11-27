// 날짜별 학습 가능 용량(분) 계산 — 계획 생성/재조정/재계산이 공통으로 사용한다.
// 하루 용량 = min(계획별 하루 시간 - 해당 계획의 기존 배정, 사용자 전체 하루 시간 - 모든 계획의 기존 배정)
// → 여러 자격증을 동시에 준비해도 하루 총 공부 가능 시간을 넘지 않는다 (시나리오 H).
import { addDays, dateRange, weekdayOf } from '../lib/date'
import type { ISODate, StudyTask, TaskKind, Weekday } from './types'

/** 용량을 차지하는 작업 상태: 대기 중이거나 완료한 작업 (재조정·건너뛴 작업은 제외) */
export function occupiesCapacity(t: StudyTask): boolean {
  return t.status === 'pending' || t.status === 'done'
}

export function usageByDate(tasks: StudyTask[], filter?: (t: StudyTask) => boolean): Map<ISODate, number> {
  const m = new Map<ISODate, number>()
  for (const t of tasks) {
    if (!occupiesCapacity(t) || (filter && !filter(t))) continue
    m.set(t.scheduled_date, (m.get(t.scheduled_date) ?? 0) + t.estimated_minutes)
  }
  return m
}

export interface StudyCalendarRule {
  weekdays: Weekday[]
  restDates: ISODate[]
}

export function isStudyDay(date: ISODate, rule: StudyCalendarRule): boolean {
  return rule.weekdays.includes(weekdayOf(date)) && !rule.restDates.includes(date)
}

/** [from, toExclusive) 범위의 학습 가능 날짜 */
export function studyDays(from: ISODate, toExclusive: ISODate, rule: StudyCalendarRule): ISODate[] {
  if (from >= toExclusive) return []
  return dateRange(from, addDays(toExclusive, -1)).filter((d) => isStudyDay(d, rule))
}

/** 하루 총 공부 가능 시간: 고정 값 또는 날짜별(요일별) 값 — REQ-PLN-002 */
export type DailyCap = number | ((date: ISODate) => number)

export function capOf(cap: DailyCap, date: ISODate): number {
  return typeof cap === 'number' ? cap : cap(date)
}

/** 경고·제안 문구용 대표 값 (기간 중 가장 큰 하루 시간) */
export function maxCapOver(cap: DailyCap, days: ISODate[]): number {
  if (typeof cap === 'number') return cap
  return days.reduce((m, d) => Math.max(m, cap(d)), 0)
}

export interface DaySlot {
  date: ISODate
  free: number
}

export interface CapacityContext {
  globalDailyMinutes: DailyCap
  planDailyMinutes: number
  globalUsage: Map<ISODate, number>
  planUsage: Map<ISODate, number>
}

export function buildSlots(days: ISODate[], ctx: CapacityContext): DaySlot[] {
  return days.map((date) => ({
    date,
    free: Math.max(
      0,
      Math.min(
        ctx.planDailyMinutes - (ctx.planUsage.get(date) ?? 0),
        capOf(ctx.globalDailyMinutes, date) - (ctx.globalUsage.get(date) ?? 0),
      ),
    ),
  }))
}

// ───────────────────────── 할당기 ─────────────────────────

export interface WorkItem {
  key: string // 같은 단원 판별 키 (topic id 또는 kind:title)
  topicId: string | null
  kind: TaskKind
  title: string
  minutes: number
  splittable: boolean
}

export interface Placement {
  item: WorkItem
  date: ISODate
  minutes: number
  part: number
  parts: number
}

export interface AllocationResult {
  placements: Placement[]
  unplaced: Array<{ item: WorkItem; minutes: number }>
}

export const MIN_CHUNK = 15

/**
 * 순차 할당: 항목 순서를 유지하며 날짜를 앞에서부터 채운다.
 * - perDayTarget: 하루에 이 할당 회차가 채울 최대량 (고르게 분산하기 위함)
 * - 한 항목은 같은 날짜에 한 번만 배정된다 (같은 단원 중복 배정 방지).
 * - 분할 불가 항목(모의고사)은 하루에 통째로 들어갈 수 있는 날에만 배정한다.
 */
export function allocateSequential(
  items: WorkItem[],
  slots: DaySlot[],
  perDayTarget = Number.POSITIVE_INFINITY,
  minChunk = MIN_CHUNK,
): AllocationResult {
  const free = slots.map((s) => s.free)
  const used = slots.map(() => 0)
  const placements: Placement[] = []
  const unplaced: AllocationResult['unplaced'] = []
  let idx = 0
  const maxRoom = Math.min(perDayTarget, Math.max(0, ...free))

  for (const item of items) {
    let remaining = item.minutes
    const parts: Placement[] = []
    const room = (i: number) => Math.min(free[i], perDayTarget - used[i])
    // 하루 최대 시간보다 큰 분할 불가 항목(예: 하루 60분인데 120분 모의고사)은 나눠서 배정한다
    const atomic = !item.splittable && remaining <= maxRoom

    if (atomic) {
      let j = idx
      while (j < slots.length && room(j) < remaining) j++
      if (j < slots.length) {
        free[j] -= remaining
        used[j] += remaining
        parts.push({ item, date: slots[j].date, minutes: remaining, part: 1, parts: 1 })
        remaining = 0
        idx = j
      }
    } else {
      while (remaining > 0 && idx < slots.length) {
        const r = room(idx)
        const need = Math.min(minChunk, remaining)
        if (r < need) {
          idx++
          continue
        }
        let take = Math.min(r, remaining)
        const rest = remaining - take
        if (rest > 0 && rest < minChunk) {
          // 너무 작은 자투리가 남지 않도록 조정
          if (take - (minChunk - rest) >= minChunk) take -= minChunk - rest
        }
        free[idx] -= take
        used[idx] += take
        remaining -= take
        parts.push({ item, date: slots[idx].date, minutes: take, part: 0, parts: 0 })
        if (remaining > 0) idx++
      }
    }

    parts.forEach((p, i) => {
      p.part = i + 1
      p.parts = parts.length
    })
    placements.push(...parts)
    if (remaining > 0) unplaced.push({ item, minutes: remaining })
  }
  return { placements, unplaced }
}

/** 모든 항목을 배정할 수 있는 가장 작은 하루 목표량을 찾아 고르게 분산 배정한다. */
export function allocateEvenly(items: WorkItem[], slots: DaySlot[], minChunk = MIN_CHUNK): AllocationResult {
  const maxFree = Math.max(0, ...slots.map((s) => s.free))
  const full = allocateSequential(items, slots, Number.POSITIVE_INFINITY, minChunk)
  if (full.unplaced.length > 0 || maxFree === 0) return full
  let lo = minChunk
  let hi = maxFree
  let best = full
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const res = allocateSequential(items, slots, mid, minChunk)
    if (res.unplaced.length === 0) {
      best = res
      hi = mid - 1
    } else lo = mid + 1
  }
  return best
}

export function sumMinutes<T extends { minutes: number }>(xs: T[]): number {
  return xs.reduce((s, x) => s + x.minutes, 0)
}
