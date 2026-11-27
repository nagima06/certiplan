/* eslint-disable react-refresh/only-export-components */
import { Check, Clock, Pencil, RotateCcw, SkipForward, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { LOG_MAX } from '../domain/timelog'
import type { StudyTask } from '../domain/types'
import { formatMinutes, formatShortDate, isValidDate } from '../lib/date'
import { cn } from '../lib/cn'
import { useApp, useDerived } from '../store/AppStore'
import { Badge, Button, Field, Input, Modal } from './ui'

export const KIND_LABEL: Record<StudyTask['kind'], { label: string; tone: 'brand' | 'sky' | 'amber' | 'green' }> = {
  study: { label: '학습', tone: 'brand' },
  review: { label: '복습', tone: 'sky' },
  mock: { label: '모의고사', tone: 'amber' },
  final_review: { label: '최종 복습', tone: 'green' },
}

export function TaskItem({ task, showDate, readOnly }: { task: StudyTask; showDate?: boolean; readOnly?: boolean }) {
  const { setTaskDone, updateTask, addTimeLog, deleteTimeLog, today, data } = useApp()
  const { certOfPlan } = useDerived()
  const cert = certOfPlan(task.plan_id)
  const done = task.status === 'done'
  const overdue = task.status === 'pending' && task.scheduled_date < today
  const [open, setOpen] = useState(false)
  const [minutes, setMinutes] = useState('')
  const [studiedOn, setStudiedOn] = useState(today)
  const [busy, setBusy] = useState(false)
  const inactive = task.status === 'rescheduled' || task.status === 'skipped'
  const logs = data.timeLogs.filter((l) => l.task_id === task.id)
  const logged = logs.reduce((s, l) => s + l.minutes, 0)
  const m = Number(minutes)
  const minutesValid = /^\d+$/.test(minutes) && m >= 1 && m <= LOG_MAX && logged + m <= 1440
  const dateValid = isValidDate(studiedOn) && studiedOn <= today

  return (
    <li className={cn('flex items-start gap-3 rounded-xl bg-white p-3 ring-1 transition', done ? 'ring-emerald-200 bg-emerald-50/40' : overdue ? 'ring-rose-200' : 'ring-slate-200', inactive && 'opacity-60')}>
      {!readOnly && !inactive ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={`${task.title} ${done ? '완료 취소' : '완료'}`}
          onClick={() => void setTaskDone(task, !done)}
          className={cn('mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg ring-2 transition', done ? 'bg-emerald-500 text-white ring-emerald-500' : 'bg-white ring-slate-300 hover:ring-brand-400')}
        >
          {done && <Check className="size-4" strokeWidth={3} />}
        </button>
      ) : (
        <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
          {task.status === 'rescheduled' ? <RotateCcw className="size-3.5" /> : task.status === 'skipped' ? <SkipForward className="size-3.5" /> : done ? <Check className="size-3.5 text-emerald-600" /> : null}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {cert && <Badge tone="slate">{cert.short_name || cert.name}</Badge>}
          <Badge tone={KIND_LABEL[task.kind].tone}>{KIND_LABEL[task.kind].label}</Badge>
          {task.origin_task_id && <Badge tone="amber">이월</Badge>}
          {overdue && <Badge tone="rose">미완료</Badge>}
          {task.status === 'rescheduled' && <Badge tone="slate">재배분됨</Badge>}
          {task.status === 'skipped' && <Badge tone="slate">건너뜀</Badge>}
          {showDate && <span className="text-xs text-slate-500">{formatShortDate(task.scheduled_date)}</span>}
        </div>
        <p className={cn('mt-1 text-sm font-medium text-slate-800', done && 'text-slate-500 line-through decoration-slate-300')}>{task.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1"><Clock className="size-3.5" /> 예상 {formatMinutes(task.estimated_minutes)}</span>
          {task.actual_minutes !== null ? (
            <span className={cn('font-medium', task.actual_minutes > task.estimated_minutes ? 'text-amber-700' : 'text-emerald-700')}>
              실제 {formatMinutes(task.actual_minutes)}{logs.length > 1 ? ` (${logs.length}회 합산)` : ''}
            </span>
          ) : done ? <span className="text-slate-400">실제 시간 미입력</span> : null}
        </div>
      </div>
      {!inactive && task.scheduled_date <= today && (
        <button onClick={() => { setMinutes(''); setStudiedOn(today); setOpen(true) }} className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="실제 공부 시간 입력">
          <Pencil className="size-4" />
        </button>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="실제 공부 시간 기록"
        footer={
          <>
            {task.status === 'pending' && !readOnly && (
              <Button variant="ghost" onClick={async () => { setBusy(true); if (await updateTask({ ...task, status: 'skipped' })) setOpen(false); setBusy(false) }}>건너뛰기</Button>
            )}
            {task.status === 'pending' && !readOnly && (
              <Button variant="outline" onClick={async () => { setBusy(true); if (await setTaskDone(task, true)) setOpen(false); setBusy(false) }}>완료로 표시</Button>
            )}
            <Button loading={busy} disabled={!minutesValid || !dateValid} onClick={async () => {
              setBusy(true)
              const ok = await addTimeLog(task, m, studiedOn)
              setBusy(false)
              if (ok) setMinutes('')
            }}>시간 추가</Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-600">{task.title}</p>
        <div className="mb-4 grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">예상 시간</p><p className="font-bold text-slate-800">{formatMinutes(task.estimated_minutes)}</p></div>
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">실제 합계</p><p className={cn('font-bold', logged > task.estimated_minutes ? 'text-amber-700' : 'text-emerald-700')}>{logs.length ? formatMinutes(logged) : task.actual_minutes !== null ? formatMinutes(task.actual_minutes) : '미입력'}</p></div>
        </div>
        {logs.length > 0 && (
          <ul className="mb-4 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {logs.map((l, i) => (
              <li key={l.id} className="flex items-center justify-between px-3 py-2 text-sm">
                <span>{i + 1}회 · {formatShortDate(l.studied_on)}</span>
                <span className="flex items-center gap-2 font-medium">{l.minutes}분
                  <button onClick={() => void deleteTimeLog(l)} className="rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-rose-500" aria-label={`${i + 1}회 기록 삭제`}><Trash2 className="size-3.5" /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="이번에 공부한 시간 (분)" htmlFor={`m-${task.id}`} error={minutes && !minutesValid ? `1~${LOG_MAX}분, 항목 합계 1440분 이내` : undefined}>
            <Input id={`m-${task.id}`} inputMode="numeric" placeholder="예: 40" value={minutes} onChange={(e) => setMinutes(e.target.value.trim())} />
          </Field>
          <Field label="공부한 날" htmlFor={`d-${task.id}`} error={dateValid ? undefined : '오늘 이전 날짜'}>
            <Input id={`d-${task.id}`} type="date" max={today} value={studiedOn} onChange={(e) => setStudiedOn(e.target.value)} />
          </Field>
        </div>
        <p className="mt-3 text-xs text-slate-500">같은 학습을 여러 번 나눠 공부했다면 그때마다 추가하세요. 합계가 실제 공부 시간이 되고 통계에 바로 반영돼요. ‘건너뛰기’는 이 학습을 계획에서 제외해요.</p>
      </Modal>
    </li>
  )
}
