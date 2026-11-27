import { ChevronLeft, ChevronRight, Coffee, Flag } from 'lucide-react'
import { useMemo, useState } from 'react'
import { TaskItem } from '../components/TaskItem'
import { Alert, Button, Card, Chip, PageHeader, SectionTitle } from '../components/ui'
import { isStudyDay } from '../domain/capacity'
import { computeReschedule } from '../domain/reschedule'
import { profileDailyCap, weekdayMinutesOf } from '../domain/profile'
import type { StudyTask } from '../domain/types'
import { addDays, addMonths, dateRange, endOfMonth, formatKoreanDate, formatMinutes, startOfMonth, startOfWeek, WEEKDAY_LABELS } from '../lib/date'
import { cn } from '../lib/cn'
import { useApp, useDerived } from '../store/AppStore'

const MON_FIRST = [1, 2, 3, 4, 5, 6, 0]

export default function CalendarPage() {
  const { data, today, saveProfile, applyReschedule } = useApp()
  const { activeTasks, certById } = useDerived()
  const profile = data.profile!
  const [view, setView] = useState<'month' | 'week'>('month')
  const [cursor, setCursor] = useState(today)
  const [selected, setSelected] = useState(today)
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState<string | null>(null)

  const days = useMemo(() => {
    if (view === 'week') return dateRange(startOfWeek(cursor), addDays(startOfWeek(cursor), 6))
    const first = startOfWeek(startOfMonth(cursor))
    const last = addDays(startOfWeek(endOfMonth(cursor)), 6)
    return dateRange(first, last)
  }, [view, cursor])

  const byDate = useMemo(() => {
    const m = new Map<string, StudyTask[]>()
    for (const t of activeTasks) if (t.status !== 'rescheduled') m.set(t.scheduled_date, [...(m.get(t.scheduled_date) ?? []), t])
    return m
  }, [activeTasks])
  const exams = useMemo(() => {
    const m = new Map<string, string[]>()
    data.userCerts.forEach((u) => u.target_exam_date && u.status !== 'acquired' && m.set(u.target_exam_date, [...(m.get(u.target_exam_date) ?? []), certById.get(u.certification_id)?.short_name ?? '']))
    return m
  }, [data.userCerts, certById])

  const wm = weekdayMinutesOf(profile)
  const rule = { weekdays: profile.study_weekdays.filter((d) => (wm.at(d) ?? 0) > 0), restDates: profile.rest_dates }
  const sel = (byDate.get(selected) ?? []).filter((t) => t.status !== 'skipped')
  const selIsRest = profile.rest_dates.includes(selected)
  const title = view === 'month' ? `${cursor.slice(0, 4)}년 ${Number(cursor.slice(5, 7))}월` : `${formatKoreanDate(days[0], false)} 주`

  async function toggleRest() {
    setWarn(null)
    setBusy(true)
    const restDates = selIsRest ? profile.rest_dates.filter((d) => d !== selected) : [...profile.rest_dates, selected].sort()
    const pending = sel.filter((t) => t.status === 'pending')
    if (!selIsRest && pending.length > 0) {
      const result = computeReschedule({ today, includeToday: selected === today, plans: data.plans, tasks: data.tasks, globalDailyMinutes: profileDailyCap(profile), restDates, taskIds: pending.map((t) => t.id), nowIso: new Date().toISOString() })
      if (result.unplacedMinutes > 0) {
        setWarn(`이 날의 학습 중 ${formatMinutes(result.unplacedMinutes)}을 옮길 자리가 없어 휴식일로 지정하지 않았어요. 하루 공부 시간을 늘리거나 시험일을 조정해 주세요.`)
        setBusy(false)
        return
      }
      if (!(await saveProfile({ ...profile, rest_dates: restDates }, data.jobRoleIds))) { setBusy(false); return }
      await applyReschedule(result)
    } else {
      await saveProfile({ ...profile, rest_dates: restDates }, data.jobRoleIds)
    }
    setBusy(false)
  }

  return (
    <div>
      <PageHeader title="학습 캘린더" sub="날짜를 누르면 그날의 학습을 확인할 수 있어요." action={<div className="flex gap-1"><Chip selected={view === 'month'} onClick={() => setView('month')}>월간</Chip><Chip selected={view === 'week'} onClick={() => setView('week')}>주간</Chip></div>} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card className="!p-3 sm:!p-4">
          <div className="mb-3 flex items-center justify-between">
            <button className="rounded-lg p-2 hover:bg-slate-100" aria-label="이전" onClick={() => setCursor(view === 'month' ? addMonths(cursor, -1) : addDays(cursor, -7))}><ChevronLeft className="size-5" /></button>
            <div className="text-center">
              <p className="font-bold text-slate-900">{title}</p>
              <button className="text-xs font-semibold text-brand-600" onClick={() => { setCursor(today); setSelected(today) }}>오늘</button>
            </div>
            <button className="rounded-lg p-2 hover:bg-slate-100" aria-label="다음" onClick={() => setCursor(view === 'month' ? addMonths(cursor, 1) : addDays(cursor, 7))}><ChevronRight className="size-5" /></button>
          </div>
          <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-slate-400">
            {MON_FIRST.map((d) => <div key={d} className={cn('py-1', d === 0 && 'text-rose-400', d === 6 && 'text-sky-500')}>{WEEKDAY_LABELS[d]}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((d) => {
              const ts = (byDate.get(d) ?? []).filter((t) => t.status !== 'skipped')
              const done = ts.filter((t) => t.status === 'done').length
              const missed = ts.filter((t) => t.status === 'pending' && d < today).length
              const pending = ts.length - done - missed
              const rest = !isStudyDay(d, rule)
              const exam = exams.get(d)
              const inMonth = view === 'week' || d.slice(0, 7) === cursor.slice(0, 7)
              const mins = ts.reduce((s, t) => s + t.estimated_minutes, 0)
              return (
                <button
                  key={d}
                  onClick={() => setSelected(d)}
                  aria-label={`${formatKoreanDate(d)} 학습 ${ts.length}건`}
                  aria-pressed={selected === d}
                  className={cn(
                    'flex flex-col items-stretch rounded-xl p-1 text-left ring-1 transition sm:p-1.5',
                    view === 'week' ? 'min-h-28' : 'min-h-16 sm:min-h-20',
                    selected === d ? 'ring-2 ring-brand-500' : 'ring-transparent hover:bg-slate-50',
                    rest && 'bg-slate-50',
                    !inMonth && 'opacity-40',
                  )}
                >
                  <span className={cn('flex size-6 items-center justify-center self-start rounded-full text-xs font-semibold', d === today ? 'bg-brand-600 text-white' : 'text-slate-700')}>{Number(d.slice(8))}</span>
                  {exam && <span className="mt-0.5 truncate rounded bg-rose-500 px-1 text-[10px] font-bold text-white">🏁 {exam.join(',')}</span>}
                  {rest && ts.length === 0 && !exam && <Coffee className="mt-1 size-3.5 text-slate-300" />}
                  {ts.length > 0 && (
                    <span className="mt-auto flex flex-wrap items-center gap-0.5 pt-1">
                      {done > 0 && <span className="rounded bg-emerald-100 px-1 text-[10px] font-bold text-emerald-700">{done}</span>}
                      {missed > 0 && <span className="rounded bg-rose-100 px-1 text-[10px] font-bold text-rose-700">{missed}</span>}
                      {pending > 0 && <span className="rounded bg-brand-100 px-1 text-[10px] font-bold text-brand-700">{pending}</span>}
                      {view === 'week' && <span className="w-full text-[10px] text-slate-500">{formatMinutes(mins)}</span>}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-500">
            <Legend cls="bg-emerald-100" label="완료" /><Legend cls="bg-rose-100" label="미완료" /><Legend cls="bg-brand-100" label="예정" /><Legend cls="bg-rose-500" label="시험일" /><Legend cls="bg-slate-100" label="휴식일" />
          </div>
        </Card>

        <div>
          <SectionTitle
            title={formatKoreanDate(selected)}
            sub={selIsRest ? '휴식일로 지정한 날' : !isStudyDay(selected, rule) ? '공부하지 않는 요일' : sel.length ? `${sel.length}건 · ${formatMinutes(sel.reduce((s, t) => s + t.estimated_minutes, 0))}` : '배정된 학습 없음'}
            action={selected >= today && <Button size="sm" variant="outline" loading={busy} onClick={toggleRest}><Coffee className="size-3.5" /> {selIsRest ? '휴식일 해제' : '휴식일 지정'}</Button>}
          />
          {warn && <div className="mb-3"><Alert tone="rose">{warn}</Alert></div>}
          {exams.get(selected) && <div className="mb-3"><Alert tone="rose" icon={<Flag className="mt-0.5 size-4 shrink-0" />} title={`시험일: ${exams.get(selected)!.join(', ')}`} /></div>}
          {sel.length === 0 ? (
            <p className="rounded-xl bg-white p-4 text-sm text-slate-500 ring-1 ring-slate-200">이 날 학습 계획이 없어요.</p>
          ) : (
            <ul className="space-y-2">{sel.map((t) => <TaskItem key={t.id} task={t} readOnly={selected > today} />)}</ul>
          )}
          {!selIsRest && selected >= today && sel.some((t) => t.status === 'pending') && <p className="mt-2 text-xs text-slate-500">휴식일로 지정하면 이 날의 학습은 다른 날의 여유 시간으로 자동 이동해요.</p>}
        </div>
      </div>
    </div>
  )
}

function Legend({ cls, label }: { cls: string; label: string }) {
  return <span className="flex items-center gap-1"><span className={cn('size-2.5 rounded', cls)} />{label}</span>
}
