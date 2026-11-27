import { ArrowRight, CheckCircle2, History, Info, SkipForward, Wand2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, PageHeader, SectionTitle } from '../components/ui'
import { usageByDate } from '../domain/capacity'
import { computeReschedule } from '../domain/reschedule'
import { profileDailyCap } from '../domain/profile'
import type { ScheduleChangeEntry, StudyScheduleChange } from '../domain/types'
import { formatMinutes, formatShortDate, toKstDate } from '../lib/date'
import { useApp, useDerived } from '../store/AppStore'

export default function Reschedule() {
  const { data, today, applyReschedule, updateTask } = useApp()
  const { certOfPlan } = useDerived()
  const [params] = useSearchParams()
  const includeToday = params.get('includeToday') === '1'
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [applied, setApplied] = useState<StudyScheduleChange[] | null>(null)
  const profile = data.profile!

  const result = useMemo(
    () => computeReschedule({ today, includeToday, plans: data.plans, tasks: data.tasks, globalDailyMinutes: profileDailyCap(profile), restDates: profile.rest_dates, nowIso: new Date().toISOString() }),
    [today, includeToday, data.plans, data.tasks, profile],
  )

  async function apply() {
    setBusy(true)
    const ok = await applyReschedule(result)
    setBusy(false)
    if (ok) setApplied(result.changes)
  }

  async function skipUnplaced() {
    setBusy(true)
    for (const p of result.perPlan) for (const t of p.unplaced) await updateTask({ ...t, status: 'skipped' })
    setBusy(false)
  }

  return (
    <div>
      <PageHeader
        title="학습 일정 자동 재조정"
        sub={includeToday ? '오늘 남은 학습까지 포함해 내일부터 다시 배정합니다.' : '지난 날짜의 미완료 학습을 오늘부터 시험일 전까지의 여유 시간에 다시 배정합니다.'}
      />

      <Card className="mb-5">
        <ul className="grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
          {['완료한 학습과 과거 기록은 그대로 유지', '휴식일·공부하지 않는 요일에는 배정하지 않음', '시험일 이후로는 배정하지 않음', '요일별 공부 가능 시간(전체·자격증별)을 넘지 않음', '같은 날 같은 단원이 있으면 하나로 합침', '자리가 없으면 무리하게 넣지 않고 경고'].map((r) => (
            <li key={r} className="flex items-start gap-1.5"><CheckCircle2 className="mt-px size-3.5 shrink-0 text-emerald-500" />{r}</li>
          ))}
        </ul>
      </Card>

      {applied ? (
        <div className="space-y-4">
          <Alert tone="green" icon={<CheckCircle2 className="mt-0.5 size-4 shrink-0" />} title="일정을 재조정했어요">
            변경 내용이 저장되었고 알림 센터에도 기록했어요.
          </Alert>
          {applied.map((c) => <ChangeCard key={c.id} change={c} certName={certOfPlan(c.plan_id ?? '')?.name ?? ''} />)}
          <div className="flex gap-2">
            <ButtonLink to="/calendar">캘린더에서 확인</ButtonLink>
            <ButtonLink to="/home" variant="outline">홈으로</ButtonLink>
          </div>
        </div>
      ) : result.overdueMinutes === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="size-6 text-emerald-500" />}
          title="재배분할 미완료 학습이 없어요"
          description={includeToday ? '오늘 학습을 모두 완료했어요.' : '지난 학습을 모두 완료했어요. 오늘 공부를 마치지 못하면 ‘오늘 학습 마감’으로 재배분할 수 있어요.'}
          action={<ButtonLink to="/study" variant="outline">오늘의 학습</ButtonLink>}
        />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <Summary label="미완료 학습" value={formatMinutes(result.overdueMinutes)} />
            <Summary label="재배분 가능" value={formatMinutes(result.placedMinutes)} tone="text-emerald-600" />
            <Summary label="배정 불가" value={formatMinutes(result.unplacedMinutes)} tone={result.unplacedMinutes ? 'text-rose-600' : 'text-slate-400'} />
          </div>

          {result.messages.map((m) => <p key={m} className="flex items-start gap-1.5 text-sm text-slate-600"><Info className="mt-0.5 size-4 shrink-0 text-brand-500" />{m}</p>)}

          {result.perPlan.map((p) => {
            const cert = certOfPlan(p.plan.id)
            const beforeLoad = usageByDate(data.tasks.filter((t) => t.plan_id === p.plan.id))
            const afterMap = new Map(data.tasks.map((t) => [t.id, t]))
            result.upserts.forEach((t) => afterMap.set(t.id, t))
            const afterLoad = usageByDate([...afterMap.values()].filter((t) => t.plan_id === p.plan.id))
            const dates = [...new Set(p.after.map((a) => a.date))].sort()
            return (
              <Card key={p.plan.id}>
                <SectionTitle title={cert?.name ?? '자격증'} sub={`시험일 ${formatShortDate(p.plan.target_date)} · 계획 하루 ${p.plan.daily_minutes}분 · 여유 있는 날 ${p.freeDays}일`} />
                <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr] md:items-start">
                  <div className="min-w-0">
                    <p className="mb-2 text-xs font-bold text-slate-500">변경 전 · 미완료</p>
                    <ul className="space-y-1.5">
                      {p.moved.map((t) => (
                        <li key={t.id} className="flex items-center justify-between gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm">
                          <span className="min-w-0 truncate text-slate-700">{t.title}</span>
                          <span className="shrink-0 text-xs text-rose-700">{formatShortDate(t.scheduled_date)} · {t.estimated_minutes}분</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <ArrowRight className="mx-auto hidden size-5 self-center text-slate-300 md:block" />
                  <div className="min-w-0">
                    <p className="mb-2 text-xs font-bold text-slate-500">변경 후 · 새 배정</p>
                    {p.after.length === 0 ? (
                      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">배정할 수 있는 자리가 없어요.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {groupAfter(p.after).map((g) => (
                          <li key={g.title} className="rounded-lg bg-emerald-50 px-3 py-2 text-sm">
                            <div className="flex items-center justify-between gap-2">
                              <span className="min-w-0 truncate text-slate-700">{g.title}</span>
                              <span className="shrink-0 text-xs font-semibold text-emerald-700">+{g.total}분</span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {g.parts.map((x, i) => <span key={i} className="rounded bg-white px-1.5 py-0.5 text-[11px] text-emerald-800 ring-1 ring-emerald-200">{formatShortDate(x.date)} +{x.minutes}분</span>)}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
                {dates.length > 0 && (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[320px] text-center text-xs">
                      <thead><tr className="text-slate-500"><th className="py-1 text-left font-medium">날짜별 학습량</th>{dates.map((d) => <th key={d} className="py-1 font-medium">{formatShortDate(d)}</th>)}</tr></thead>
                      <tbody>
                        <tr><td className="py-1 text-left text-slate-500">변경 전</td>{dates.map((d) => <td key={d} className="py-1">{beforeLoad.get(d) ?? 0}분</td>)}</tr>
                        <tr className="font-semibold text-brand-700"><td className="py-1 text-left">변경 후</td>{dates.map((d) => <td key={d} className="py-1">{afterLoad.get(d) ?? 0}분</td>)}</tr>
                      </tbody>
                    </table>
                  </div>
                )}
                {p.unplaced.length > 0 && (
                  <div className="mt-4">
                    <Alert tone="rose" title={`배정하지 못한 학습 ${p.unplaced.length}건 (${formatMinutes(p.unplaced.reduce((s, t) => s + t.estimated_minutes, 0))})`}>
                      시험일까지 남은 공부 시간이 부족해요. 아래 대안을 선택하세요.
                    </Alert>
                  </div>
                )}
              </Card>
            )
          })}

          {result.alternatives.length > 0 && (
            <Card>
              <SectionTitle title="대안" sub="배정하지 못한 학습을 처리하는 방법" />
              <div className="flex flex-wrap gap-2">
                <ButtonLink to="/settings" variant="outline">하루 공부 시간 늘리기</ButtonLink>
                {result.perPlan.filter((p) => p.unplaced.length).map((p) => (
                  <ButtonLink key={p.plan.id} to={`/plan/${p.plan.id}?replan=1`} variant="outline">{certOfPlan(p.plan.id)?.short_name} 시험일 변경·재계산</ButtonLink>
                ))}
                <Button variant="outline" onClick={skipUnplaced} loading={busy}><SkipForward className="size-4" /> 배정 불가 학습 건너뛰기</Button>
              </div>
              <ul className="mt-3 list-disc space-y-0.5 pl-5 text-xs text-slate-500">{result.alternatives.map((a) => <li key={a}>{a}</li>)}</ul>
            </Card>
          )}

          <div className="sticky bottom-20 z-10 flex gap-2 rounded-2xl bg-white/95 p-3 shadow-pop ring-1 ring-slate-200 backdrop-blur lg:bottom-4">
            <Button className="flex-1" size="lg" onClick={apply} loading={busy} disabled={result.placedMinutes === 0}>
              <Wand2 className="size-4" /> {result.unplacedMinutes > 0 ? `가능한 ${formatMinutes(result.placedMinutes)}만 재배분` : '이대로 재배분 적용'}
            </Button>
            <Button variant="ghost" size="lg" onClick={() => navigate(-1)}>취소</Button>
          </div>
        </div>
      )}

      <section className="mt-10">
        <SectionTitle title="일정 변경 이력" sub="최근 변경 내용 (변경 전/후 기록)" />
        {data.changes.length === 0 ? (
          <p className="flex items-center gap-2 rounded-xl bg-white p-4 text-sm text-slate-500 ring-1 ring-slate-200"><History className="size-4" /> 아직 변경 이력이 없어요.</p>
        ) : (
          <div className="space-y-3">{data.changes.slice(0, 10).map((c) => <ChangeCard key={c.id} change={c} certName={certOfPlan(c.plan_id ?? '')?.name ?? ''} compact />)}</div>
        )}
        <p className="mt-3 text-xs text-slate-500">재조정안은 변경 전후를 확인하고 <b>적용</b>을 눌러야 반영돼요(승인 전에는 기존 계획 유지). 설정에서 <Link to="/settings" className="font-semibold text-brand-600">재조정 제안 알림</Link>을 켜면 밀린 학습이 생길 때 알려 드려요.</p>
      </section>
    </div>
  )
}

/** 같은 학습(제목)으로 들어간 배정을 묶어 보여준다 */
function groupAfter(after: ScheduleChangeEntry[]) {
  const m = new Map<string, { title: string; total: number; parts: Array<{ date: string; minutes: number }> }>()
  for (const a of after) {
    const title = a.title.replace(/\s*\(\+\d+분 합침\)$/, '')
    const g = m.get(title) ?? { title, total: 0, parts: [] }
    g.total += a.minutes
    g.parts.push({ date: a.date, minutes: a.minutes })
    m.set(title, g)
  }
  return [...m.values()]
}

function Summary({ label, value, tone = 'text-slate-900' }: { label: string; value: string; tone?: string }) {
  return (
    <Card className="!p-3 text-center">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-lg font-bold ${tone}`}>{value}</p>
    </Card>
  )
}

function ChangeCard({ change, certName, compact }: { change: StudyScheduleChange; certName: string; compact?: boolean }) {
  const [open, setOpen] = useState(!compact)
  const list = (xs: ScheduleChangeEntry[]) => (
    <ul className="space-y-1">
      {xs.slice(0, 30).map((e, i) => <li key={`${e.task_id}-${i}`} className="flex justify-between gap-2"><span className="truncate">{e.title}</span><span className="shrink-0 text-slate-500">{formatShortDate(e.date)} · {e.minutes}분</span></li>)}
      {xs.length > 30 && <li className="text-slate-400">외 {xs.length - 30}건</li>}
    </ul>
  )
  return (
    <Card className="!p-4">
      <button className="flex w-full items-start justify-between gap-2 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <div>
          <div className="flex items-center gap-2">
            <Badge tone={change.change_type === 'reschedule' ? 'amber' : 'brand'}>{change.change_type === 'reschedule' ? '자동 재배분' : change.change_type === 'replan' ? '계획 재계산' : '수동 변경'}</Badge>
            <span className="text-sm font-semibold text-slate-800">{certName}</span>
          </div>
          <p className="mt-1 text-sm text-slate-600">{change.change_reason}</p>
        </div>
        <span className="shrink-0 text-xs text-slate-400">{formatShortDate(toKstDate(change.changed_at))}</span>
      </button>
      {open && (
        <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-lg bg-rose-50/70 p-3"><p className="mb-1.5 font-bold text-rose-700">변경 전</p>{list(change.before_data)}</div>
          <div className="rounded-lg bg-emerald-50/70 p-3"><p className="mb-1.5 font-bold text-emerald-700">변경 후</p>{list(change.after_data)}</div>
        </div>
      )}
    </Card>
  )
}
