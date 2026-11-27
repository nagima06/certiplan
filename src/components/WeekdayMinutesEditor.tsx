// 요일별 학습 가능 시간 설정 — REQ-PLN-002 (요일별 0~12시간, 30분 단위)
import { Minus, Plus } from 'lucide-react'
import { WEEKDAY_MAX_MINUTES, WEEKDAY_STEP_MINUTES } from '../domain/profile'
import { formatMinutes, WEEKDAY_LABELS } from '../lib/date'
import { cn } from '../lib/cn'

const ORDER = [1, 2, 3, 4, 5, 6, 0]
const PRESETS: Array<{ label: string; value: number[] }> = [
  { label: '평일 2시간', value: [0, 120, 120, 120, 120, 120, 0] },
  { label: '평일 1시간 + 주말 3시간', value: [180, 60, 60, 60, 60, 60, 180] },
  { label: '매일 1시간 30분', value: [90, 90, 90, 90, 90, 90, 90] },
]

export function WeekdayMinutesEditor({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const set = (wd: number, m: number) => onChange(value.map((x, i) => (i === wd ? Math.max(0, Math.min(WEEKDAY_MAX_MINUTES, m)) : x)))
  const total = value.reduce((a, b) => a + b, 0)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" onClick={() => onChange(p.value)} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200">{p.label}</button>
        ))}
      </div>
      <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
        {ORDER.map((wd) => {
          const m = value.at(wd) ?? 0
          return (
            <li key={wd} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className={cn('w-8 text-sm font-semibold', wd === 0 ? 'text-rose-500' : wd === 6 ? 'text-sky-600' : 'text-slate-700')}>{WEEKDAY_LABELS[wd]}</span>
              <div className="flex items-center gap-2">
                <button type="button" aria-label={`${WEEKDAY_LABELS[wd]}요일 30분 줄이기`} disabled={m <= 0} onClick={() => set(wd, m - WEEKDAY_STEP_MINUTES)} className="flex size-8 items-center justify-center rounded-lg ring-1 ring-slate-200 disabled:opacity-30"><Minus className="size-4" /></button>
                <span className={cn('w-24 text-center text-sm tabular-nums', m === 0 ? 'text-slate-400' : 'font-semibold text-slate-800')} aria-live="polite">{m === 0 ? '쉬는 날' : formatMinutes(m)}</span>
                <button type="button" aria-label={`${WEEKDAY_LABELS[wd]}요일 30분 늘리기`} disabled={m >= WEEKDAY_MAX_MINUTES} onClick={() => set(wd, m + WEEKDAY_STEP_MINUTES)} className="flex size-8 items-center justify-center rounded-lg ring-1 ring-slate-200 disabled:opacity-30"><Plus className="size-4" /></button>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-slate-500">요일별 0~12시간, 30분 단위 · 주간 합계 {formatMinutes(total)}</p>
    </div>
  )
}
