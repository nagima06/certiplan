import { ArrowLeft, CalendarRange, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { TaskItem } from '../components/TaskItem'
import { Alert, Badge, Button, ButtonLink, Card, Chip, EmptyState, Field, Input, Modal, PageHeader, ProgressBar, SectionTitle } from '../components/ui'
import { LEVEL_LABEL } from '../domain/planner'
import { computeReplan } from '../domain/replan'
import { planProgress } from '../domain/stats'
import type { StudyPlan, Weekday } from '../domain/types'
import { addDays, dDayLabel, formatKoreanDate, formatMinutes, formatShortDate, isValidDate, WEEKDAY_LABELS } from '../lib/date'
import { useApp, useDerived } from '../store/AppStore'

export default function PlanDetail() {
  const { planId } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { data, today } = useApp()
  const { certOfPlan } = useDerived()
  const plan = data.plans.find((p) => p.id === planId)
  const [filter, setFilter] = useState<'upcoming' | 'past' | 'all'>('upcoming')
  if (!plan) return <EmptyState title="학습 계획을 찾을 수 없어요" action={<ButtonLink to="/roadmap">로드맵으로</ButtonLink>} />

  const cert = certOfPlan(plan.id)
  const tasks = data.tasks.filter((t) => t.plan_id === plan.id).sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
  const pr = planProgress(plan, data.tasks)
  const shown = tasks.filter((t) => (filter === 'upcoming' ? t.scheduled_date >= today : filter === 'past' ? t.scheduled_date < today : true))
  const groups = new Map<string, typeof tasks>()
  shown.forEach((t) => groups.set(t.scheduled_date, [...(groups.get(t.scheduled_date) ?? []), t]))
  const changes = data.changes.filter((c) => c.plan_id === plan.id)
  const replanOpen = params.get('replan') === '1'

  return (
    <div>
      <button onClick={() => navigate(-1)} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="size-4" /> 뒤로</button>
      <PageHeader
        title={`${cert?.name ?? '자격증'} 학습 계획`}
        sub={`${formatKoreanDate(plan.start_date, false)} ~ 시험일 ${formatKoreanDate(plan.target_date, false)}`}
        action={plan.status === 'active' ? <Button variant="secondary" onClick={() => setParams({ replan: '1' })}><RefreshCw className="size-4" /> 시험일 변경·재계산</Button> : <Badge tone="slate">{plan.status === 'archived' ? '보관된 계획' : '완료된 계획'}</Badge>}
      />

      <div className="grid gap-3 sm:grid-cols-4">
        <Card className="!p-4 sm:col-span-2">
          <div className="flex justify-between text-sm"><span className="font-semibold">진도율</span><span className="font-bold text-brand-700">{pr.percent}%</span></div>
          <ProgressBar value={pr.percent} className="mt-2" />
          <p className="mt-1.5 text-xs text-slate-500">{formatMinutes(pr.doneMinutes)} / {formatMinutes(pr.totalMinutes)} · {pr.doneCount}/{pr.totalCount}개</p>
        </Card>
        <Card className="!p-4"><p className="text-xs text-slate-500">시험까지</p><p className="mt-1 text-xl font-bold text-rose-600">{dDayLabel(today, plan.target_date)}</p></Card>
        <Card className="!p-4">
          <p className="text-xs text-slate-500">공부 조건</p>
          <p className="mt-1 text-sm font-semibold">하루 {plan.daily_minutes}분</p>
          <p className="text-xs text-slate-500">{plan.study_weekdays.map((d) => WEEKDAY_LABELS[d]).join('·')} · {LEVEL_LABEL[plan.level]}</p>
        </Card>
      </div>

      <section className="mt-6">
        <SectionTitle
          title="날짜별 학습"
          action={
            <div className="flex gap-1">
              {(['upcoming', 'past', 'all'] as const).map((f) => <Chip key={f} selected={filter === f} onClick={() => setFilter(f)}>{f === 'upcoming' ? '예정' : f === 'past' ? '지난' : '전체'}</Chip>)}
            </div>
          }
        />
        {groups.size === 0 ? <EmptyState icon={<CalendarRange className="size-6" />} title="표시할 학습이 없어요" /> : (
          <div className="space-y-4">
            {[...groups.entries()].map(([date, ts]) => (
              <div key={date}>
                <p className={`mb-1.5 text-xs font-bold ${date === today ? 'text-brand-600' : 'text-slate-500'}`}>{formatKoreanDate(date)}{date === today && ' · 오늘'}</p>
                <ul className="space-y-2">{ts.map((t) => <TaskItem key={t.id} task={t} readOnly={date > today || plan.status !== 'active'} />)}</ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {changes.length > 0 && (
        <section className="mt-8">
          <SectionTitle title="이 계획의 변경 이력" />
          <ul className="space-y-2">
            {changes.map((c) => (
              <li key={c.id} className="rounded-xl bg-white p-3 text-sm ring-1 ring-slate-200">
                <Badge tone={c.change_type === 'reschedule' ? 'amber' : 'brand'}>{c.change_type === 'reschedule' ? '자동 재배분' : '재계산'}</Badge>
                <span className="ml-2 text-slate-700">{c.change_reason}</span>
              </li>
            ))}
          </ul>
          <ButtonLink to="/reschedule" variant="outline" className="mt-3">변경 전/후 자세히 보기</ButtonLink>
        </section>
      )}

      {plan.status === 'active' && <ReplanModal open={replanOpen} onClose={() => setParams({})} plan={plan} certName={cert?.name ?? ''} />}
    </div>
  )
}

function ReplanModal({ open, onClose, plan, certName }: { open: boolean; onClose: () => void; plan: StudyPlan; certName: string }) {
  const { data, today, applyReplan } = useApp()
  const profile = data.profile!
  const [target, setTarget] = useState(plan.target_date)
  const [daily, setDaily] = useState(plan.daily_minutes)
  const [weekdays, setWeekdays] = useState<Weekday[]>(plan.study_weekdays)
  const [busy, setBusy] = useState(false)
  const valid = isValidDate(target) && target > today && daily >= 15 && daily <= profile.daily_study_minutes && weekdays.length > 0

  const result = useMemo(() => {
    if (!valid) return null
    return computeReplan({ plan, certName, tasks: data.tasks.filter((t) => data.plans.find((p) => p.id === t.plan_id)?.status === 'active'), today, newTargetDate: target, planDailyMinutes: daily, globalDailyMinutes: profile.daily_study_minutes, weekdays, restDates: profile.rest_dates, nowIso: new Date().toISOString() })
  }, [valid, plan, certName, data.tasks, data.plans, today, target, daily, profile.daily_study_minutes, weekdays, profile.rest_dates])

  async function apply() {
    if (!result) return
    setBusy(true)
    const ok = await applyReplan({ ...plan, target_date: target, daily_minutes: daily, study_weekdays: weekdays }, result)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="시험일 변경 및 학습 계획 재계산" wide footer={<><Button variant="ghost" onClick={onClose}>취소</Button><Button onClick={apply} loading={busy} disabled={!result || result.draft.tasks.length === 0 && result.remainingMinutes > 0}>재계산 적용</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="새 목표 시험일" htmlFor="rt" hint={`현재 ${formatShortDate(plan.target_date)}`}>
          <Input id="rt" type="date" min={addDays(today, 1)} value={target} onChange={(e) => setTarget(e.target.value)} />
        </Field>
        <Field label="하루 공부 시간 (분)" htmlFor="rd" hint={`최대 ${profile.daily_study_minutes}분`}>
          <Input id="rd" type="number" min={15} max={profile.daily_study_minutes} step={5} value={daily} onChange={(e) => setDaily(Number(e.target.value))} />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {WEEKDAY_LABELS.map((l, i) => <Chip key={l} selected={weekdays.includes(i as Weekday)} onClick={() => setWeekdays((w) => (w.includes(i as Weekday) ? w.filter((x) => x !== i) : [...w, i as Weekday].sort()))}>{l}</Chip>)}
      </div>
      {result && (
        <div className="mt-4 space-y-2 text-sm">
          <p className="text-slate-600">남은 학습량 <b>{formatMinutes(result.remainingMinutes)}</b> → 오늘부터 {formatShortDate(target)} 전까지 <b>{result.draft.studyDayCount}일</b>에 다시 배정 (완료한 학습 {data.tasks.filter((t) => t.plan_id === plan.id && t.status === 'done').length}건은 그대로 유지)</p>
          {result.draft.feasible ? (
            <Alert tone="green" title="모든 남은 학습을 배정할 수 있어요">새 계획: {result.draft.tasks.length}개 학습, 하루 평균 {formatMinutes(result.draft.placedMinutes / Math.max(1, result.draft.studyDayCount))}</Alert>
          ) : (
            <Alert tone="rose" title={`${formatMinutes(result.draft.shortageMinutes)} 부족`}>
              {result.draft.suggestions.examDate && <>시험일을 {formatShortDate(result.draft.suggestions.examDate)} 이후로 하거나 </>}하루 공부 시간을 늘려 보세요. 그대로 적용하면 배정 가능한 만큼만 저장돼요.
            </Alert>
          )}
        </div>
      )}
    </Modal>
  )
}
