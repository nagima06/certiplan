// 날짜 유틸 — 모든 '날짜'는 한국 표준시(Asia/Seoul) 기준 'YYYY-MM-DD' 문자열로 다룬다.
// 문자열 → 내부 계산은 UTC 자정 기준 Date 로 변환해 DST/브라우저 시간대 영향을 받지 않게 한다.
import type { ISODate, Weekday } from '../domain/types'

export const KST = 'Asia/Seoul'
const DAY_MS = 86_400_000

const kstFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: KST,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** 임의 시각(기본: 지금)의 KST 날짜 */
export function toKstDate(at: Date | string | number = new Date()): ISODate {
  const d = at instanceof Date ? at : new Date(at)
  return kstFormatter.format(d) // en-CA → YYYY-MM-DD
}

export function todayKst(): ISODate {
  return toKstDate(new Date())
}

function toUtc(date: ISODate): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function fromUtc(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10)
}

export function isValidDate(date: string): date is ISODate {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  return fromUtc(toUtc(date)) === date
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUtc(toUtc(date) + days * DAY_MS)
}

/** b - a (일) */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS)
}

export function weekdayOf(date: ISODate): Weekday {
  return new Date(toUtc(date)).getUTCDay() as Weekday
}

/** [start, end] 포함 범위의 날짜 목록 */
export function dateRange(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

/** 해당 날짜가 속한 주의 월요일 */
export function startOfWeek(date: ISODate): ISODate {
  const wd = weekdayOf(date)
  return addDays(date, wd === 0 ? -6 : 1 - wd)
}

export function startOfMonth(date: ISODate): ISODate {
  return date.slice(0, 8) + '01'
}

export function endOfMonth(date: ISODate): ISODate {
  const [y, m] = date.split('-').map(Number)
  return fromUtc(Date.UTC(y, m, 0))
}

export function addMonths(date: ISODate, months: number): ISODate {
  const [y, m] = date.split('-').map(Number)
  return fromUtc(Date.UTC(y, m - 1 + months, 1))
}

export const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'] as const

export function formatKoreanDate(date: ISODate, withWeekday = true): string {
  const [y, m, d] = date.split('-').map(Number)
  const base = `${y}년 ${m}월 ${d}일`
  return withWeekday ? `${base} (${WEEKDAY_LABELS[weekdayOf(date)]})` : base
}

export function formatShortDate(date: ISODate): string {
  const [, m, d] = date.split('-').map(Number)
  return `${m}/${d}(${WEEKDAY_LABELS[weekdayOf(date)]})`
}

/** D-day 라벨: 시험일까지 남은 일수 */
export function dDayLabel(today: ISODate, target: ISODate): string {
  const n = diffDays(today, target)
  if (n === 0) return 'D-Day'
  return n > 0 ? `D-${n}` : `D+${-n}`
}

export function formatMinutes(min: number): string {
  const m = Math.max(0, Math.round(min))
  const h = Math.floor(m / 60)
  const r = m % 60
  if (h === 0) return `${r}분`
  return r === 0 ? `${h}시간` : `${h}시간 ${r}분`
}
