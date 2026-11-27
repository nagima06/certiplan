// 학습 계획 상세
// REQ-PLN-005 조회 · REQ-PLN-006 시험일 변경 시 재계산(변경 전후 비교) · REQ-PLN-009 달성 가능성 안내
// REQ-PLN-010 일시 중지·재개 · REQ-PRG-004 목표 완료 표시 · REQ-PRG-008 목표 재개
import { AlertTriangle, ArrowLeft, CalendarRange, CheckCircle2, History, Pause, Play, RefreshCw, RotateCcw } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { TaskItem } from '../components/TaskItem'
import { Alert, Badge, Button, ButtonLink, Card, Chip, EmptyState, Field, Input, Modal, PageHeader, ProgressBar, SectionTitle } from '../components/ui'
import { buildSlots, capOf, studyDays, usageByDate } from '../domain/capacity'
import { computeReopen, computeResume, remainingForReopen, suggestTargetDate, type ReopenMode } from '../domain/goal'
import { LEVEL_LABEL } from '../domain/planner'
import { profileDailyCap, weekdayMinutesOf } from '../domain/profile'
import { computeReplan } from '../domain/replan'
import { planProgress } from '../domain/stats'
import type { PlanEventType, PlanStatus, ScheduleChangeEntry, StudyPlan, Weekday } from '../domain/types'
import { addDays, dDayLabel, formatKoreanDate, formatMinutes, formatShortDate, isValidDate, toKstDate, WEEKDAY_LABELS } from '../lib/date'
import { useApp, useDerived } from '../store/AppStore'

const PLAN_STATUS_LABEL: Record<PlanStatus, { label: string; tone: 'brand' | 'amber' | 'green' | 'slate' }> = {
  active: { label: '진행 중', tone: 'brand' },
  paused: { label: '일시 중지', tone: 'amber' },
  completed: { label: '목표 완료', tone: 'green' },
  archived: { label: '보관됨', tone: 'slate' },
}
const EVENT_LABEL: Record<PlanEventType, string> = { pause: '일시 중지', resume: '재개', complete: '목표 완료', reopen: '목표 재개', archive: '보관' }

export default function PlanDetail() {
  const { planId } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { data, today, pausePlan } = useApp()
  const { certOfPlan } = useDerived()
  const plan = data.plans.find((p) => p.id === planId)
  const [filter, setFilter] = useState<'upcoming' | 'past' | 'all'>('upcoming')
  const [busy, setBusy] = useState(false)
  if (!plan) return <EmptyState title="학습 계획을 찾을 수 없어요" action={<ButtonLink to="/roadmap">로드맵으로</ButtonLink>} />

  const cert = certOfPlan(plan.id)
  const tasks = data.tasks.filter((t) => t.plan_id === plan.id).sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
  const pr = planProgress(plan, data.tasks)
  const shown = tasks.filter((t) => (filter === 'upcoming' ? t.scheduled_date >= today : filter === 'past' ? t.scheduled_date < today : true))
  const groups = new Map<string, typeof tasks>()
  shown.forEach((t) => groups.set(t.scheduled_date, [...(groups.get(t.scheduled_date) ?? []), t]))
  const changes = data.changes.filter((c) => c.plan_id === plan.id)
  const events = data.planEvents.filter((e) => e.plan_id === plan.id)
  const modal = params.get('replan') === '1' ? 'replan' : params.get('modal')
  const open = (m: string) => setParams(m === 'replan' ? { replan: '1' } : { modal: m })
  const close = () => setParams({})
  const st = PLAN_STATUS_LABEL[plan.status]
  const examPassed = plan.target_date <= today

  return (
    <div>
      <button onClick={() => navigate(-1)} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="size-4" /> 뒤로</button>
      <PageHeader
        title={`${cert?.name ?? '자격증'} 학습 계획`}
        sub={`${formatKoreanDate(plan.start_date, false)} ~ 시험일 ${formatKoreanDate(plan.target_date, false)}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Badge tone={st.tone} className="!px-2 !py-1 !text-xs">{st.label}</Badge>
            {plan.status === 'active' && <>
              <Button variant="secondary" onClick={() => open('replan')}><RefreshCw className="size-4" /> 시험일 변경·재계산</Button>
              <Button variant="outline" loading={busy} onClick={async () => { setBusy(true); await pausePlan(plan); setBusy(false) }}><Pause className="size-4" /> 일시 중지</Button>
            </>}
            {plan.status === 'paused' && <Button onClick={() => open('resume')}><Play className="size-4" /> 재개하기</Button>}
            {plan.status === 'completed' && <Button variant="secondary" onClick={() => open('reopen')}><RotateCcw className="size-4" /> 목표 다시 진행</Button>}
          </div>
        }
      />

      {plan.status === 'paused' && (
        <div className="mb-4"><Alert tone="amber" icon={<Pause className="mt-0.5 size-4 shrink-0" />} title={`일시 중지 중 · ${plan.paused_at ? `${formatKoreanDate(toKstDate(plan.paused_at), false)}부터` : ''}`}>
          중지 기간에는 새 학습이 배정되지 않고 학습 알림도 보내지 않아요. 재개하면 남은 기간에 맞춰 학습량을 다시 계산해요.{examPassed && <b> 목표 시험일이 이미 지났으니 재개할 때 새 시험일을 정해야 해요.</b>}
        </Alert></div>
      )}
      {plan.status === 'completed' && (
        <div className="mb-4"><Alert tone="green" icon={<CheckCircle2 className="mt-0.5 size-4 shrink-0" />} title={`학습 목표 완료 🎉 ${plan.completed_at ? formatKoreanDate(toKstDate(plan.completed_at), false) : ''} · 진도율 ${plan.completion_percent ?? pr.percent}%`}>
          이 목표의 미완료 학습 알림은 보내지 않아요. 학습 이력은 아래에서 계속 볼 수 있어요. 목표 완료는 자격증 취득과 별개이며, 취득했다면 로드맵에서 ‘취득 완료’로 표시하세요.
        </Alert></div>
      )}

      <div className="grid gap-3 sm:grid-cols-4">
        <Card className="!p-4 sm:col-span-2">
          <div className="flex justify-between text-sm"><span className="font-semibold">진도율 (완료 항목 ÷ 전체 항목)</span><span className="font-bold text-brand-700">{pr.percent}%</span></div>
          <ProgressBar value={pr.percent} className="mt-2" tone={plan.status === 'completed' ? 'green' : 'brand'} />
          <p className="mt-1.5 text-xs text-slate-500">{pr.doneCount}/{pr.totalCount}개 완료 · 예상 {formatMinutes(pr.doneMinutes)} / {formatMinutes(pr.totalMinutes)}</p>
        </Card>
        <Card className="!p-4"><p className="text-xs text-slate-500">시험까지</p><p className="mt-1 text-xl font-bold text-rose-600">{dDayLabel(today, plan.target_date)}</p></Card>
        <Card className="!p-4">
          <p className="text-xs text-slate-500">공부 조건</p>
          <p className="mt-1 text-sm font-semibold">하루 최대 {plan.daily_minutes}분</p>
          <p className="text-xs text-slate-500">{plan.study_weekdays.map((d) => WEEKDAY_LABELS[d]).join('·')} · {LEVEL_LABEL[plan.level]}</p>
        </Card>
      </div>

      {plan.status === 'active' && <Feasibility plan={plan} onReplan={() => open('replan')} />}

      <section className="mt-6">
        <SectionTitle title="날짜별 학습" action={<div className="flex gap-1">{(['upcoming', 'past', 'all'] as const).map((f) => <Chip key={f} selected={filter === f} onClick={() => setFilter(f)}>{f === 'upcoming' ? '예정' : f === 'past' ? '지난' : '전체'}</Chip>)}</div>} />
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

      {(events.length > 0 || changes.length > 0) && (
        <section className="mt-8">
          <SectionTitle title="상태·일정 변경 이력" sub="일시 중지·재개·완료·재개와 일정 재조정 기록" />
          <ul className="space-y-2">
            {events.map((e) => (
              <li key={e.id} className="flex items-start gap-2 rounded-xl bg-white p-3 text-sm ring-1 ring-slate-200">
                <History className="mt-0.5 size-4 shrink-0 text-slate-400" />
                <div><Badge tone={e.event === 'complete' ? 'green' : e.event === 'pause' ? 'amber' : 'brand'}>{EVENT_LABEL[e.event]}</Badge> <span className="text-slate-700">{e.note}</span>
                  <p className="text-xs text-slate-400">{formatKoreanDate(toKstDate(e.occurred_at), false)} · {PLAN_STATUS_LABEL[e.from_status].label} → {PLAN_STATUS_LABEL[e.to_status].label}</p></div>
              </li>
            ))}
            {changes.map((c) => (
              <li key={c.id} className="rounded-xl bg-white p-3 text-sm ring-1 ring-slate-200">
                <Badge tone={c.change_type === 'reschedule' ? 'amber' : 'brand'}>{c.change_type === 'reschedule' ? '자동 재배분' : '재계산'}</Badge>
                <span className="ml-2 text-slate-700">{c.change_reason}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {plan.status === 'active' && <ReplanModal open={modal === 'replan'} onClose={close} plan={plan} certName={cert?.name ?? ''} />}
      {plan.status === 'paused' && <ResumeModal open={modal === 'resume'} onClose={close} plan={plan} certName={cert?.name ?? ''} />}
      {plan.status === 'completed' && <ReopenModal open={modal === 'reopen'} onClose={close} plan={plan} certName={cert?.name ?? ''} />}
    </div>
  )
}

/** REQ-PLN-009: 남은 예상 학습시간 > 남은 학습 가능 시간이면 경고 */
function Feasibility({ plan, onReplan }: { plan: StudyPlan; onReplan: () => void }) {
  const { data, today } = useApp()
  const profile = data.profile!
  const r = useMemo(() => {
    const remaining = data.tasks.filter((t) => t.plan_id === plan.id && t.status === 'pending').reduce((s, t) => s + t.estimated_minutes, 0)
    const cap = profileDailyCap(profile)
    const activeIds = new Set(data.plans.filter((p) => p.status === 'active' && p.id !== plan.id).map((p) => p.id))
    const days = studyDays(today, plan.target_date, { weekdays: plan.study_weekdays, restDates: profile.rest_dates }).filter((d) => capOf(cap, d) > 0)
    const slots = buildSlots(days, { globalDailyMinutes: cap, planDailyMinutes: plan.daily_minutes, globalUsage: usageByDate(data.tasks.filter((t) => activeIds.has(t.plan_id))), planUsage: new Map() })
    return { remaining, capacity: slots.reduce((s, x) => s + x.free, 0), days: days.length }
  }, [data.tasks, data.plans, plan, profile, today])
  const short = r.remaining - r.capacity
  return (
    <div className="mt-4">
      {short > 0 ? (
        <Alert tone="rose" icon={<AlertTriangle className="mt-0.5 size-4 shrink-0" />} title={`시험일까지 목표 달성이 어려워요 — 약 ${formatMinutes(short)} 부족`}>
          남은 예상 학습 {formatMinutes(r.remaining)} &gt; 남은 학습 가능 시간 {formatMinutes(r.capacity)} ({r.days}일). 시험일을 미루거나 하루 공부 시간을 늘려 다시 계산해 보세요.
          <Button size="sm" variant="danger" className="mt-2" onClick={onReplan}>시험일·공부 시간 조정</Button>
        </Alert>
      ) : (
        <p className="flex items-center gap-1.5 text-xs text-slate-500"><CheckCircle2 className="size-3.5 text-emerald-500" /> 남은 예상 학습 {formatMinutes(r.remaining)} ≤ 남은 학습 가능 시간 {formatMinutes(r.capacity)} ({r.days}일) — 시험 전 완료 가능</p>
      )}
    </div>
  )
}

/** 변경 전후 날짜별 학습량 비교 (REQ-PLN-006, REQ-PLN-008) */
function LoadCompare({ before, after, today }: { before: ScheduleChangeEntry[]; after: ScheduleChangeEntry[]; today: string }) {
  const sum = (xs: ScheduleChangeEntry[]) => { const m = new Map<string, number>(); xs.forEach((x) => m.set(x.date, (m.get(x.date) ?? 0) + x.minutes)); return m }
  const b = sum(before.filter((x) => x.date >= today))
  const a = sum(after)
  const dates = [...new Set([...b.keys(), ...a.keys()])].sort()
  const overdue = before.filter((x) => x.date < today)
  const total = (m: Map<string, number>) => [...m.values()].reduce((s, v) => s + v, 0)
  return (
    <div className="mt-3 space-y-2">
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">변경 전 남은 날</p><p className="font-bold">{b.size}일 · {formatMinutes(total(b))}</p></div>
        <div className="rounded-lg bg-rose-50 p-2"><p className="text-slate-500">지난 미완료</p><p className="font-bold text-rose-700">{overdue.length}건 · {formatMinutes(overdue.reduce((s, x) => s + x.minutes, 0))}</p></div>
        <div className="rounded-lg bg-emerald-50 p-2"><p className="text-slate-500">변경 후</p><p className="font-bold text-emerald-700">{a.size}일 · {formatMinutes(total(a))}</p></div>
      </div>
      <div className="max-h-56 overflow-auto rounded-lg ring-1 ring-slate-200">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-white text-slate-500"><tr><th className="px-2 py-1.5 text-left font-medium">날짜</th><th className="px-2 py-1.5 text-right font-medium">변경 전</th><th className="px-2 py-1.5 text-right font-medium">변경 후</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {dates.map((d) => {
              const bv = b.get(d) ?? 0, av = a.get(d) ?? 0
              return <tr key={d}><td className="px-2 py-1">{formatShortDate(d)}</td><td className="px-2 py-1 text-right text-slate-500">{bv ? `${bv}분` : '-'}</td><td className={`px-2 py-1 text-right font-semibold ${av > bv ? 'text-amber-700' : av < bv ? 'text-emerald-700' : ''}`}>{av ? `${av}분` : '-'}</td></tr>
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500">적용 전에는 기존 계획이 바뀌지 않아요. 완료한 학습 기록은 유지돼요.</p>
    </div>
  )
}

function PlanConditions({ target, setTarget, daily, setDaily, weekdays, setWeekdays, minDate, maxDaily, targetLabel = '목표 시험일' }: {
  target: string; setTarget: (v: string) => void; daily: number; setDaily: (v: number) => void; weekdays: Weekday[]; setWeekdays: (f: (w: Weekday[]) => Weekday[]) => void; minDate: string; maxDaily: number; targetLabel?: string
}) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={targetLabel} htmlFor="pc-target"><Input id="pc-target" type="date" min={minDate} value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
        <Field label="이 자격증 하루 최대 공부 시간 (분)" htmlFor="pc-daily" hint={`요일별 학습 가능 시간 안에서 배정 (최대 ${maxDaily}분)`}>
          <Input id="pc-daily" type="number" min={15} max={maxDaily} step={5} value={daily} onChange={(e) => setDaily(Number(e.target.value))} />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {WEEKDAY_LABELS.map((l, i) => <Chip key={l} selected={weekdays.includes(i as Weekday)} onClick={() => setWeekdays((w) => (w.includes(i as Weekday) ? w.filter((x) => x !== i) : [...w, i as Weekday].sort()))}>{l}</Chip>)}
      </div>
    </>
  )
}

function Outcome({ feasible, shortage, suggestExam, children }: { feasible: boolean; shortage: number; suggestExam: string | null; children?: ReactNode }) {
  return feasible ? (
    <Alert tone="green" title="남은 학습을 모두 배정할 수 있어요">{children}</Alert>
  ) : (
    <Alert tone="rose" title={`약 ${formatMinutes(shortage)} 부족 — 시험 전 완료가 어려워요`}>
      {suggestExam && <>시험일을 {formatShortDate(suggestExam)} 이후로 하거나 </>}하루 공부 시간을 늘려 보세요. 그대로 적용하면 배정 가능한 만큼만 저장돼요.
    </Alert>
  )
}

function useConditions(plan: StudyPlan, initialTarget: string) {
  const { data } = useApp()
  const profile = data.profile!
  const maxDaily = Math.max(15, ...weekdayMinutesOf(profile))
  const [target, setTarget] = useState(initialTarget)
  const [daily, setDaily] = useState(Math.min(plan.daily_minutes, maxDaily))
  const [weekdays, setWeekdays] = useState<Weekday[]>(plan.study_weekdays)
  return { target, setTarget, daily, setDaily, weekdays, setWeekdays, maxDaily, cap: profileDailyCap(profile), restDates: profile.rest_dates }
}

function ReplanModal({ open, onClose, plan, certName }: { open: boolean; onClose: () => void; plan: StudyPlan; certName: string }) {
  const { data, today, applyReplan } = useApp()
  const c = useConditions(plan, plan.target_date)
  const [busy, setBusy] = useState(false)
  const valid = isValidDate(c.target) && c.target > today && c.daily >= 15 && c.daily <= c.maxDaily && c.weekdays.length > 0
  const result = useMemo(() => {
    if (!valid) return null
    const active = new Set(data.plans.filter((p) => p.status === 'active').map((p) => p.id))
    return computeReplan({ plan, certName, tasks: data.tasks.filter((t) => active.has(t.plan_id)), today, newTargetDate: c.target, planDailyMinutes: c.daily, globalDailyMinutes: c.cap, weekdays: c.weekdays, restDates: c.restDates, nowIso: new Date().toISOString() })
  }, [valid, plan, certName, data.tasks, data.plans, today, c.target, c.daily, c.cap, c.weekdays, c.restDates])

  return (
    <Modal open={open} onClose={onClose} title="시험일 변경 및 학습 계획 재계산" wide footer={<><Button variant="ghost" onClick={onClose}>취소</Button><Button loading={busy} disabled={!result || (result.draft.tasks.length === 0 && result.remainingMinutes > 0)} onClick={async () => {
      if (!result) return
      setBusy(true)
      const ok = await applyReplan({ ...plan, target_date: c.target, daily_minutes: c.daily, study_weekdays: c.weekdays }, result)
      setBusy(false)
      if (ok) onClose()
    }}>변경 확인하고 적용</Button></>}>
      <PlanConditions {...c} minDate={addDays(today, 1)} targetLabel={`새 목표 시험일 (현재 ${formatShortDate(plan.target_date)})`} />
      {result && (
        <div className="mt-4 space-y-2 text-sm">
          <p className="text-slate-600">남은 학습 <b>{formatMinutes(result.remainingMinutes)}</b>을 오늘부터 {formatShortDate(c.target)} 전까지 <b>{result.draft.studyDayCount}일</b>에 다시 배정해요. 완료한 학습 {data.tasks.filter((t) => t.plan_id === plan.id && t.status === 'done').length}건은 그대로 유지돼요.</p>
          <Outcome feasible={result.draft.feasible} shortage={result.draft.shortageMinutes} suggestExam={result.draft.suggestions.examDate}>새 계획: {result.draft.tasks.length}개 학습</Outcome>
          <LoadCompare before={result.change.before_data} after={result.change.after_data} today={today} />
        </div>
      )}
    </Modal>
  )
}

function ResumeModal({ open, onClose, plan, certName }: { open: boolean; onClose: () => void; plan: StudyPlan; certName: string }) {
  const { data, today, resumePlan } = useApp()
  const c = useConditions(plan, suggestTargetDate(plan, today))
  const [busy, setBusy] = useState(false)
  const result = useMemo(() => computeResume({
    plan, certName, tasks: data.tasks, plans: data.plans, today, newTargetDate: c.target !== plan.target_date ? c.target : undefined,
    planDailyMinutes: c.daily, globalDailyMinutes: c.cap, weekdays: c.weekdays, restDates: c.restDates, nowIso: new Date().toISOString(),
  }), [plan, certName, data.tasks, data.plans, today, c.target, c.daily, c.cap, c.weekdays, c.restDates])

  return (
    <Modal open={open} onClose={onClose} title="학습 계획 재개" wide footer={<><Button variant="ghost" onClick={onClose}>취소</Button><Button loading={busy} disabled={!result.ok} onClick={async () => {
      if (!result.ok) return
      setBusy(true)
      const ok = await resumePlan(result)
      setBusy(false)
      if (ok) onClose()
    }}>재개하고 일정 다시 계산</Button></>}>
      {plan.target_date <= today && <div className="mb-3"><Alert tone="rose" title="목표 시험일이 이미 지났어요">새 시험일을 정해야 재개할 수 있어요. 아래에서 새 시험일을 입력하세요.</Alert></div>}
      <PlanConditions {...c} minDate={addDays(today, 1)} />
      {!result.ok ? (
        <div className="mt-4"><Alert tone="rose">{result.message}</Alert></div>
      ) : (
        <div className="mt-4 space-y-2 text-sm">
          <p className="text-slate-600">일시 중지 <b>{result.pausedDays}일</b> 동안 밀린 학습을 포함한 남은 학습 <b>{formatMinutes(result.replan.remainingMinutes)}</b>을 {formatShortDate(result.plan.target_date)} 전까지 다시 배정해요.</p>
          <Outcome feasible={result.replan.draft.feasible} shortage={result.replan.draft.shortageMinutes} suggestExam={result.replan.draft.suggestions.examDate} />
          <LoadCompare before={result.replan.change.before_data} after={result.replan.change.after_data} today={today} />
        </div>
      )}
    </Modal>
  )
}

function ReopenModal({ open, onClose, plan, certName }: { open: boolean; onClose: () => void; plan: StudyPlan; certName: string }) {
  const { data, catalog, today, reopenPlan } = useApp()
  const { ucById } = useDerived()
  const c = useConditions(plan, suggestTargetDate(plan, today))
  const skipped = remainingForReopen(plan, data.tasks)
  const [mode, setMode] = useState<ReopenMode>(skipped.length ? 'remaining' : 'review')
  const [busy, setBusy] = useState(false)
  const uc = ucById.get(plan.user_certification_id)
  const topics = catalog.topics.filter((t) => t.certification_id === uc?.certification_id)
  const valid = isValidDate(c.target) && c.target > today && c.weekdays.length > 0
  const result = useMemo(() => valid ? computeReopen({
    plan, certName, tasks: data.tasks, plans: data.plans, topics, mode, today, targetDate: c.target,
    planDailyMinutes: c.daily, globalDailyMinutes: c.cap, weekdays: c.weekdays, restDates: c.restDates, nowIso: new Date().toISOString(),
  }) : null, [valid, plan, certName, data.tasks, data.plans, topics, mode, today, c.target, c.daily, c.cap, c.weekdays, c.restDates])

  return (
    <Modal open={open} onClose={onClose} title="완료한 목표 다시 진행" wide footer={<><Button variant="ghost" onClick={onClose}>취소</Button><Button loading={busy} disabled={!result?.ok} onClick={async () => {
      if (!result?.ok) return
      setBusy(true)
      const ok = await reopenPlan(result)
      setBusy(false)
      if (ok) onClose()
    }}>다시 진행하기</Button></>}>
      <p className="mb-3 text-sm text-slate-600">기존 완료 기록({plan.completed_at ? formatKoreanDate(toKstDate(plan.completed_at), false) : ''}, 진도율 {plan.completion_percent ?? 100}%)은 그대로 남고, 상태 변경 이력이 기록돼요.</p>
      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        {([['remaining', '남은 학습으로 재개', `건너뛴 학습 ${skipped.length}건(${formatMinutes(skipped.reduce((s, t) => s + t.estimated_minutes, 0))})을 다시 배정`], ['review', '새 복습 계획 만들기', `${topics.length}개 단원을 원래 분량의 30%로 복습`]] as const).map(([v, title, desc]) => (
          <button key={v} type="button" aria-pressed={mode === v} disabled={v === 'remaining' && skipped.length === 0} onClick={() => setMode(v)} className={`rounded-xl p-3 text-left ring-1 disabled:opacity-40 ${mode === v ? 'bg-brand-50 ring-brand-400' : 'ring-slate-200'}`}>
            <span className="block text-sm font-semibold text-slate-800">{title}</span><span className="text-xs text-slate-500">{desc}</span>
          </button>
        ))}
      </div>
      <PlanConditions {...c} minDate={addDays(today, 1)} targetLabel="새 목표 시험일" />
      {result && (
        <div className="mt-4 space-y-2 text-sm">
          {!result.ok ? <Alert tone="rose">{result.message}</Alert> : (
            <Outcome feasible={result.draft.feasible} shortage={result.draft.shortageMinutes} suggestExam={result.draft.suggestions.examDate}>
              {result.draft.tasks.length}개 학습 · {formatMinutes(result.draft.placedMinutes)}을 {result.draft.studyDayCount}일에 배정
            </Outcome>
          )}
        </div>
      )}
    </Modal>
  )
}
