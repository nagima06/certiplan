/* eslint-disable react-refresh/only-export-components */
import { Check, Clock, Pencil, RotateCcw, SkipForward } from 'lucide-react'
import { useState } from 'react'
import type { StudyTask } from '../domain/types'
import { formatMinutes, formatShortDate } from '../lib/date'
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
  const { setTaskDone, updateTask, today } = useApp()
  const { certOfPlan } = useDerived()
  const cert = certOfPlan(task.plan_id)
  const done = task.status === 'done'
  const overdue = task.status === 'pending' && task.scheduled_date < today
  const [open, setOpen] = useState(false)
  const [minutes, setMinutes] = useState(String(task.actual_minutes ?? task.estimated_minutes))
  const [busy, setBusy] = useState(false)
  const inactive = task.status === 'rescheduled' || task.status === 'skipped'
  const minutesValid = /^\d+$/.test(minutes) && Number(minutes) >= 0 && Number(minutes) <= 1440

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
          {done && <span className="font-medium text-emerald-700">실제 {formatMinutes(task.actual_minutes ?? task.estimated_minutes)}</span>}
        </div>
      </div>
      {!readOnly && !inactive && (
        <button onClick={() => { setMinutes(String(task.actual_minutes ?? task.estimated_minutes)); setOpen(true) }} className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="실제 공부 시간 입력">
          <Pencil className="size-4" />
        </button>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="실제 공부 시간 입력"
        footer={
          <>
            {task.status === 'pending' && (
              <Button variant="ghost" onClick={async () => { setBusy(true); if (await updateTask({ ...task, status: 'skipped' })) setOpen(false); setBusy(false) }}>건너뛰기</Button>
            )}
            <Button
              loading={busy}
              disabled={!minutesValid}
              onClick={async () => {
                setBusy(true)
                const ok = await setTaskDone(task, true, Number(minutes))
                setBusy(false)
                if (ok) setOpen(false)
              }}
            >
              완료로 저장
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-600">{task.title}</p>
        <Field label="실제로 공부한 시간 (분)" htmlFor={`m-${task.id}`} error={minutesValid ? undefined : '0~1440 사이의 숫자를 입력하세요'} hint={`예상 시간: ${task.estimated_minutes}분`}>
          <Input id={`m-${task.id}`} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.trim())} />
        </Field>
        {task.status === 'pending' && <p className="mt-3 text-xs text-slate-500">‘건너뛰기’는 이 학습을 계획에서 제외합니다 (진도율 계산에서도 빠짐).</p>}
      </Modal>
    </li>
  )
}
