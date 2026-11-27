import { AlertTriangle, CalendarCheck2, CheckCircle2, Lightbulb } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { KIND_LABEL } from '../components/TaskItem'
import { Alert, Badge, Button, ButtonLink, Card, Chip, EmptyState, Field, Input, PageHeader, SectionTitle, Select } from '../components/ui'
import { generatePlan, LEVEL_LABEL } from '../domain/planner'
import { deriveFromWeekdayMinutes, profileDailyCap, weekdayMinutesOf } from '../domain/profile'
import type { SkillLevel, Weekday } from '../domain/types'
import { addDays, diffDays, formatKoreanDate, formatMinutes, formatShortDate, isValidDate, WEEKDAY_LABELS } from '../lib/date'
import { useApp, useDerived } from '../store/AppStore'

export default function PlanCreate() {
  const { data, catalog, today, createPlan } = useApp()
  const { certById, planByUc, activeTasks } = useDerived()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const profile = data.profile!
  const candidates = data.userCerts.filter((u) => u.status !== 'acquired').sort((a, b) => a.priority - b.priority)
  const [ucId, setUcId] = useState(params.get('uc') ?? candidates[0]?.id ?? '')
  const uc = data.userCerts.find((u) => u.id === ucId)
  const cert = uc ? certById.get(uc.certification_id) : undefined

  const [examDate, setExamDate] = useState(uc?.target_exam_date ?? addDays(today, 42))
  const [startDate, setStartDate] = useState(today)
  // REQ-PLN-002: 하루 총 공부 가능 시간은 요일별 설정을 따른다
  const wm = weekdayMinutesOf(profile)
  const maxDaily = Math.max(15, ...wm)
  const dailyCap = profileDailyCap(profile)
  const otherPlanMinutes = activeTasks.filter((t) => t.scheduled_date >= today && (!uc || planByUc.get(uc.id)?.id !== t.plan_id)).length > 0
  const [daily, setDaily] = useState(Math.min(maxDaily, otherPlanMinutes ? Math.max(30, Math.round(maxDaily / 2 / 10) * 10) : maxDaily))
  const [weekdays, setWeekdays] = useState<Weekday[]>(deriveFromWeekdayMinutes(wm).study_weekdays)
  const [level, setLevel] = useState<SkillLevel>(profile.skill_level)
  const [busy, setBusy] = useState(false)

  const existingPlan = uc ? planByUc.get(uc.id) : undefined
  // REQ-PLN-001: 목표 시험일은 계획 생성일(오늘) 이후
  const inputsValid = isValidDate(examDate) && isValidDate(startDate) && startDate >= today && examDate > today && daily >= 15

  const draft = useMemo(() => {
    if (!uc || !cert || !inputsValid) return null
    return generatePlan({
      certName: cert.name,
      topics: catalog.topics.filter((t) => t.certification_id === cert.id),
      level,
      startDate,
      examDate,
      planDailyMinutes: Math.min(daily, maxDaily),
      globalDailyMinutes: dailyCap,
      weekdays,
      restDates: profile.rest_dates,
      otherTasks: activeTasks.filter((t) => t.plan_id !== existingPlan?.id),
    })
  }, [uc, cert, inputsValid, catalog.topics, level, startDate, examDate, daily, maxDaily, dailyCap, profile.rest_dates, weekdays, activeTasks, existingPlan?.id])

  const byDate = useMemo(() => {
    const m = new Map<string, NonNullable<typeof draft>['tasks']>()
    draft?.tasks.forEach((t) => m.set(t.date, [...(m.get(t.date) ?? []), t]))
    return [...m.entries()]
  }, [draft])

  if (candidates.length === 0) {
    return <EmptyState title="학습 계획을 만들 자격증이 없어요" description="먼저 로드맵에 자격증을 추가하세요." action={<ButtonLink to="/recommend">자격증 추천</ButtonLink>} />
  }

  async function save() {
    if (!uc || !draft) return
    setBusy(true)
    const plan = await createPlan({ userCert: uc, draft, startDate, targetDate: examDate, dailyMinutes: Math.min(daily, maxDaily), weekdays, level })
    setBusy(false)
    if (plan) navigate(`/plan/${plan.id}`, { replace: true })
  }

  return (
    <div>
      <PageHeader title="학습 계획 만들기" sub="시험일과 공부 가능 시간을 입력하면 날짜별 학습 계획을 자동으로 만들어요." />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[360px_1fr]">
        <Card className="h-fit space-y-4 lg:sticky lg:top-6">
          <Field label="목표 자격증" htmlFor="uc">
            <Select id="uc" value={ucId} onChange={(e) => { setUcId(e.target.value); const u = data.userCerts.find((x) => x.id === e.target.value); if (u?.target_exam_date) setExamDate(u.target_exam_date) }}>
              {candidates.map((u) => <option key={u.id} value={u.id}>{certById.get(u.certification_id)?.name}</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="학습 시작일" htmlFor="start" error={startDate < today ? '오늘 이후' : undefined}>
              <Input id="start" type="date" min={today} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
            <Field label="목표 시험일" htmlFor="exam">
              <Input id="exam" type="date" min={addDays(startDate, 1)} value={examDate} onChange={(e) => setExamDate(e.target.value)} />
            </Field>
          </div>
          <Field label="이 자격증 하루 최대 공부 시간 (분)" htmlFor="daily" hint={`요일별 학습 가능 시간(설정)을 넘지 않고, 다른 자격증과 합산해도 초과하지 않아요 · 최대 ${maxDaily}분`}>
            <Input id="daily" type="number" min={15} max={maxDaily} step={5} value={daily} onChange={(e) => setDaily(Number(e.target.value))} />
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-slate-700">공부 가능 요일</p>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_LABELS.map((l, i) => (
                <Chip key={l} selected={weekdays.includes(i as Weekday)} onClick={() => setWeekdays((w) => (w.includes(i as Weekday) ? w.filter((x) => x !== i) : [...w, i as Weekday].sort()))}>{l}</Chip>
              ))}
            </div>
          </div>
          <Field label="현재 학습 수준" htmlFor="level" hint="처음 공부하면 학습량을 20% 늘리고, 복습 위주면 20% 줄여요">
            <Select id="level" value={level} onChange={(e) => setLevel(e.target.value as SkillLevel)}>
              {(Object.keys(LEVEL_LABEL) as SkillLevel[]).map((k) => <option key={k} value={k}>{LEVEL_LABEL[k]}</option>)}
            </Select>
          </Field>
          {existingPlan && <Alert tone="amber">이미 진행 중인 계획이 있어요. 새로 저장하면 기존 계획은 보관되고 남은 학습은 새 계획으로 대체돼요 (완료 기록은 유지).</Alert>}
        </Card>

        <div className="space-y-5">
          {!draft ? (
            <EmptyState title="입력값을 확인하세요" description="시작일은 오늘 이후, 하루 공부 시간은 15분 이상이어야 해요." />
          ) : draft.errors.length > 0 ? (
            <Alert tone="rose" title="계획을 만들 수 없어요">{draft.errors.map((e) => <p key={e}>{e}</p>)}</Alert>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Mini label="시험까지" value={`${diffDays(startDate, examDate)}일`} />
                <Mini label="학습 가능일" value={`${draft.studyDayCount}일`} />
                <Mini label="필요 학습량" value={formatMinutes(draft.requiredMinutes)} />
                <Mini label="배정 가능 시간" value={formatMinutes(draft.capacityMinutes)} />
              </div>

              {draft.feasible ? (
                <Alert tone="green" icon={<CheckCircle2 className="mt-0.5 size-4 shrink-0" />} title="현실적으로 완료할 수 있는 계획이에요">
                  {draft.finalReviewStart ? `${formatShortDate(draft.finalReviewStart)}부터 시험 전날까지 모의고사와 최종 복습 기간을 확보했어요.` : '모든 학습이 시험 전까지 배정되었어요.'}
                </Alert>
              ) : (
                <Alert tone="rose" icon={<AlertTriangle className="mt-0.5 size-4 shrink-0" />} title={`약 ${formatMinutes(draft.shortageMinutes)}이 부족해요`}>
                  <p>현재 조건으로는 시험 전까지 모든 학습을 마칠 수 없어요. 아래 제안을 적용해 보세요.</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {draft.suggestions.examDate && <Button size="sm" variant="outline" onClick={() => setExamDate(draft.suggestions.examDate!)}><Lightbulb className="size-3.5" /> 시험일을 {formatShortDate(draft.suggestions.examDate)} 이후로</Button>}
                    {draft.suggestions.dailyMinutes && draft.suggestions.dailyMinutes <= maxDaily && <Button size="sm" variant="outline" onClick={() => setDaily(draft.suggestions.dailyMinutes!)}><Lightbulb className="size-3.5" /> 하루 {draft.suggestions.dailyMinutes}분으로 늘리기</Button>}
                    {draft.suggestions.dailyMinutes && draft.suggestions.dailyMinutes > maxDaily && <ButtonLink to="/settings" variant="outline" className="!h-8 text-xs">이 자격증에만 하루 약 {draft.suggestions.dailyMinutes}분 필요 → 전체 공부 시간 늘리기</ButtonLink>}
                  </div>
                </Alert>
              )}
              {draft.warnings.filter((w) => !w.includes('부족')).map((w) => <Alert key={w} tone="amber">{w}</Alert>)}

              <Card>
                <SectionTitle title="일별 학습 계획 미리보기" sub={`${byDate.length}일 · ${draft.tasks.length}개 학습`} />
                <ol className="max-h-[480px] space-y-3 overflow-y-auto pr-1">
                  {byDate.map(([date, ts]) => (
                    <li key={date} className="rounded-xl bg-slate-50 p-3">
                      <div className="mb-1.5 flex justify-between text-xs font-semibold text-slate-600"><span>{formatKoreanDate(date)}</span><span>{formatMinutes(ts.reduce((s, t) => s + t.minutes, 0))}</span></div>
                      <ul className="space-y-1">
                        {ts.map((t, i) => (
                          <li key={i} className="flex items-center justify-between gap-2 text-sm">
                            <span className="flex min-w-0 items-center gap-1.5"><Badge tone={KIND_LABEL[t.kind].tone}>{KIND_LABEL[t.kind].label}</Badge><span className="truncate">{t.title}</span></span>
                            <span className="shrink-0 text-xs text-slate-500">{t.minutes}분</span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ol>
              </Card>

              <div className="sticky bottom-20 z-10 flex flex-wrap gap-2 rounded-2xl bg-white/95 p-3 shadow-pop ring-1 ring-slate-200 backdrop-blur lg:bottom-4">
                <Button size="lg" className="flex-1" onClick={save} loading={busy} disabled={draft.tasks.length === 0}>
                  <CalendarCheck2 className="size-4" /> {draft.feasible ? '이 계획으로 저장' : '배정 가능한 만큼만 저장'}
                </Button>
              </div>
              {!draft.feasible && <p className="text-xs text-slate-500">부족한 학습량({formatMinutes(draft.shortageMinutes)})은 저장되지 않아요. 시험일이나 공부 시간을 조정한 뒤 언제든 다시 계산할 수 있어요.</p>}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <Card className="!p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-0.5 font-bold text-slate-900">{value}</p>
    </Card>
  )
}
