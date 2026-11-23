// 진도율·달성률·연속 학습일·학습 시간 통계 — 모든 값은 저장된 작업 데이터에서 계산한다.
import { addDays, addMonths, dateRange, endOfMonth, startOfMonth, startOfWeek, toKstDate } from '../lib/date'
import type { ISODate, StudyPlan, StudyTask } from './types'

/** 진도율 계산에 포함되는 작업: 대기·완료 (재조정으로 옮겨진 원본, 건너뛴 작업은 제외) */
const counts = (t: StudyTask) => t.status === 'pending' || t.status === 'done'

export interface Progress {
  doneMinutes: number
  totalMinutes: number
  doneCount: number
  totalCount: number
  percent: number // 0~100
}

export function progressOf(tasks: StudyTask[]): Progress {
  const rel = tasks.filter(counts)
  const done = rel.filter((t) => t.status === 'done')
  const doneMinutes = done.reduce((s, t) => s + t.estimated_minutes, 0)
  const totalMinutes = rel.reduce((s, t) => s + t.estimated_minutes, 0)
  return {
    doneMinutes,
    totalMinutes,
    doneCount: done.length,
    totalCount: rel.length,
    percent: totalMinutes === 0 ? 0 : Math.round((doneMinutes / totalMinutes) * 1000) / 10,
  }
}

export function planProgress(plan: StudyPlan, tasks: StudyTask[]): Progress {
  return progressOf(tasks.filter((t) => t.plan_id === plan.id))
}

export function tasksOn(tasks: StudyTask[], date: ISODate): StudyTask[] {
  return tasks.filter((t) => t.scheduled_date === date && t.status !== 'rescheduled')
}

/** 작업을 실제로 완료한 날짜 (KST) */
export function completionDate(t: StudyTask): ISODate | null {
  return t.status === 'done' && t.completed_at ? toKstDate(t.completed_at) : null
}

export function actualMinutes(t: StudyTask): number {
  return t.actual_minutes ?? t.estimated_minutes
}

/** 기간 내 달성률: (기간 내 예정 작업 중 완료한 작업) / (기간 내 예정 작업) — 건너뛴 작업 제외 */
export function achievementRate(tasks: StudyTask[], from: ISODate, to: ISODate): number | null {
  // 재조정된 원본도 '계획했지만 못 한' 작업이므로 분모에 포함한다.
  const scheduled = tasks.filter((t) => t.scheduled_date >= from && t.scheduled_date <= to && t.status !== 'skipped')
  if (scheduled.length === 0) return null
  // 이월로 생성된 작업은 원본이 이미 분모에 있으므로 중복 계산하지 않는다
  const base = scheduled.filter((t) => !(t.origin_task_id && scheduled.some((o) => o.id === t.origin_task_id)))
  const done = base.filter((t) => t.status === 'done').length
  return Math.round((done / base.length) * 100)
}

export function weekAchievement(tasks: StudyTask[], today: ISODate): number | null {
  return achievementRate(tasks, startOfWeek(today), today)
}

/** 연속 학습 일수: 오늘(또는 오늘 아직 안 했다면 어제)부터 거꾸로 하루 1개 이상 완료한 날 수 */
export function studyStreak(tasks: StudyTask[], today: ISODate): number {
  const days = new Set(tasks.map(completionDate).filter((d): d is ISODate => d !== null))
  let d = days.has(today) ? today : addDays(today, -1)
  let n = 0
  while (days.has(d)) {
    n++
    d = addDays(d, -1)
  }
  return n
}

export interface DailyPoint {
  date: ISODate
  label: string
  planned: number
  actual: number
}

/** 날짜별 계획 시간(예정일 기준) vs 실제 학습 시간(완료일 기준) */
export function dailySeries(tasks: StudyTask[], from: ISODate, to: ISODate): DailyPoint[] {
  const planned = new Map<ISODate, number>()
  const actual = new Map<ISODate, number>()
  for (const t of tasks) {
    if (t.status !== 'skipped' && !t.origin_task_id) {
      // 원래 계획된 양 (이월로 생긴 작업은 계획 증가로 보지 않음)
      planned.set(t.scheduled_date, (planned.get(t.scheduled_date) ?? 0) + t.estimated_minutes)
    }
    const cd = completionDate(t)
    if (cd) actual.set(cd, (actual.get(cd) ?? 0) + actualMinutes(t))
  }
  return dateRange(from, to).map((date) => ({
    date,
    label: `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`,
    planned: planned.get(date) ?? 0,
    actual: actual.get(date) ?? 0,
  }))
}

export interface WeekPoint {
  weekStart: ISODate
  label: string
  actual: number
  planned: number
}

export function weeklySeries(tasks: StudyTask[], today: ISODate, weeks = 8): WeekPoint[] {
  const thisWeek = startOfWeek(today)
  const out: WeekPoint[] = []
  for (let i = weeks - 1; i >= 0; i--) {
    const ws = addDays(thisWeek, -7 * i)
    const pts = dailySeries(tasks, ws, addDays(ws, 6))
    out.push({
      weekStart: ws,
      label: `${Number(ws.slice(5, 7))}/${Number(ws.slice(8))}주`,
      actual: pts.reduce((s, p) => s + p.actual, 0),
      planned: pts.reduce((s, p) => s + p.planned, 0),
    })
  }
  return out
}

export interface MonthPoint {
  month: string
  label: string
  actual: number
}

export function monthlySeries(tasks: StudyTask[], today: ISODate, months = 6): MonthPoint[] {
  const out: MonthPoint[] = []
  for (let i = months - 1; i >= 0; i--) {
    const ms = addMonths(startOfMonth(today), -i)
    const pts = dailySeries(tasks, ms, endOfMonth(ms))
    out.push({ month: ms.slice(0, 7), label: `${Number(ms.slice(5, 7))}월`, actual: pts.reduce((s, p) => s + p.actual, 0) })
  }
  return out
}

export function totalActualMinutes(tasks: StudyTask[]): number {
  return tasks.filter((t) => t.status === 'done').reduce((s, t) => s + actualMinutes(t), 0)
}
