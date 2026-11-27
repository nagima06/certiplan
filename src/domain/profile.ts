// 프로필 기반 계산 — REQ-PLN-002 요일별 학습 가능 시간
import { weekdayOf } from '../lib/date'
import type { DailyCap } from './capacity'
import type { ISODate, Profile, Weekday } from './types'

export const WEEKDAY_MAX_MINUTES = 720 // 12시간
export const WEEKDAY_STEP_MINUTES = 30

/** 요일별 시간(분) 7개 배열 — 설정이 없으면 기존 '하루 시간 × 공부 요일'에서 만든다 */
export function weekdayMinutesOf(p: Pick<Profile, 'weekday_minutes' | 'daily_study_minutes' | 'study_weekdays'>): number[] {
  if (p.weekday_minutes && p.weekday_minutes.length === 7) return p.weekday_minutes
  return [0, 1, 2, 3, 4, 5, 6].map((d) => (p.study_weekdays.includes(d as Weekday) ? p.daily_study_minutes : 0))
}

/** 날짜별 하루 총 공부 가능 시간 */
export function profileDailyCap(p: Pick<Profile, 'weekday_minutes' | 'daily_study_minutes' | 'study_weekdays'>): DailyCap {
  const wm = weekdayMinutesOf(p)
  return (date: ISODate) => wm.at(weekdayOf(date)) ?? 0
}

/** 요일별 시간 검증: 7개, 각 0~720분, 30분 단위, 하루 이상 > 0 */
export function validateWeekdayMinutes(wm: number[]): string | null {
  if (wm.length !== 7) return '요일별 시간은 7개여야 합니다.'
  if (wm.some((m) => !Number.isInteger(m) || m < 0 || m > WEEKDAY_MAX_MINUTES)) return '요일별 시간은 0~12시간 범위여야 합니다.'
  if (wm.some((m) => m % WEEKDAY_STEP_MINUTES !== 0)) return '요일별 시간은 30분 단위로 설정해야 합니다.'
  if (wm.every((m) => m === 0)) return '공부할 요일을 하루 이상 설정하세요.'
  return null
}

/** 요일별 시간에서 호환 필드(공부 요일, 대표 하루 시간)를 만든다 */
export function deriveFromWeekdayMinutes(wm: number[]): { study_weekdays: Weekday[]; daily_study_minutes: number } {
  const days = wm.map((m, i) => (m > 0 ? (i as Weekday) : -1)).filter((d): d is Weekday => d >= 0)
  return { study_weekdays: days, daily_study_minutes: Math.max(15, ...wm) }
}
