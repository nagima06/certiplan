import { describe, expect, it } from 'vitest'
import { addDays, dDayLabel, diffDays, endOfMonth, startOfWeek, toKstDate, weekdayOf } from '../src/lib/date'

describe('KST 날짜 유틸', () => {
  it('UTC 15:00 이후는 한국 날짜로 다음 날이다', () => {
    expect(toKstDate('2026-11-23T14:59:59Z')).toBe('2026-11-23')
    expect(toKstDate('2026-11-23T15:00:00Z')).toBe('2026-11-24')
  })
  it('날짜 덧셈/차이/요일', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
    expect(diffDays('2026-11-23', '2026-12-28')).toBe(35)
    expect(weekdayOf('2026-11-23')).toBe(1) // 월요일
    expect(startOfWeek('2026-11-29')).toBe('2026-11-23')
    expect(endOfMonth('2027-02-10')).toBe('2027-02-28')
    expect(dDayLabel('2026-11-23', '2026-12-28')).toBe('D-35')
  })
})
