import { AlertTriangle, ArrowRight, CalendarClock, Flame, ListChecks, Sparkles, Target, TrendingUp, Wand2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { TaskItem } from '../components/TaskItem'
import { Alert, ButtonLink, Card, EmptyState, ProgressBar, ProgressRing, SectionTitle, StatCard } from '../components/ui'
import { findOverdueTasks } from '../domain/reschedule'
import { planProgress, progressOf, studyStreak, tasksOn, weekAchievement } from '../domain/stats'
import { dDayLabel, diffDays, formatKoreanDate, formatMinutes, formatShortDate } from '../lib/date'
import { useApp, useDerived } from '../store/AppStore'

export default function Dashboard() {
  const { data, today } = useApp()
  const { activePlans, activeTasks, certById, ucById } = useDerived()
  const name = data.profile?.name || '학습자'

  const todays = tasksOn(activeTasks, today).filter((t) => t.status !== 'skipped')
  const todayDone = todays.filter((t) => t.status === 'done')
  const todayMin = todays.reduce((s, t) => s + t.estimated_minutes, 0)
  const todayDoneMin = todayDone.reduce((s, t) => s + (t.actual_minutes ?? t.estimated_minutes), 0)
  const overall = progressOf(activeTasks)
  const week = weekAchievement(activeTasks, today)
  const streak = studyStreak(data.tasks, today)
  const overdue = findOverdueTasks(activeTasks, today, false)
  const overdueMin = overdue.reduce((s, t) => s + t.estimated_minutes, 0)

  const exams = data.userCerts
    .filter((u) => u.status !== 'acquired' && u.target_exam_date && u.target_exam_date >= today)
    .sort((a, b) => (a.target_exam_date! < b.target_exam_date! ? -1 : 1))
  const nextExam = exams[0]
  const nextCert = nextExam ? certById.get(nextExam.certification_id) : undefined

  return (
    <div className="space-y-6">
      <section>
        <p className="text-sm text-slate-500">{formatKoreanDate(today)}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">안녕하세요, {name}님 👋</h1>
        <p className="mt-1 text-sm text-slate-500">
          {todays.length === 0 ? '오늘 예정된 학습이 없어요.' : todayDone.length === todays.length ? '오늘의 학습을 모두 마쳤어요. 훌륭해요!' : `오늘의 학습 목표: ${todays.length}개 · ${formatMinutes(todayMin)}`}
        </p>
      </section>

      {overdue.length > 0 && (
        <Alert tone="rose" icon={<AlertTriangle className="mt-0.5 size-4 shrink-0" />} title={`완료하지 못한 학습 ${overdue.length}건 (${formatMinutes(overdueMin)})`}>
          <p>남은 일정의 여유 시간에 자동으로 다시 배정할 수 있어요.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <ButtonLink to="/reschedule" variant="danger" className="!h-9"><Wand2 className="size-4" /> 자동 재조정하기</ButtonLink>
            <ButtonLink to="/tasks" variant="outline" className="!h-9">미완료 목록 보기</ButtonLink>
          </div>
        </Alert>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={<ListChecks className="size-4" />} label="오늘의 학습" value={`${todayDone.length}/${todays.length} 완료`} sub={`${formatMinutes(todayDoneMin)} 공부함`} />
        <StatCard
          icon={<CalendarClock className="size-4" />}
          tone="rose"
          label="다가오는 시험"
          value={nextExam ? `${nextCert?.short_name ?? ''} ${dDayLabel(today, nextExam.target_exam_date!)}` : '—'}
          sub={nextExam ? formatShortDate(nextExam.target_exam_date!) : '목표 시험일을 설정하세요'}
        />
        <StatCard icon={<TrendingUp className="size-4" />} tone="green" label="이번 주 달성률" value={week === null ? '—' : `${week}%`} sub="이번 주 예정 학습 중 완료" />
        <StatCard icon={<Flame className="size-4" />} tone="amber" label="연속 학습" value={`${streak}일`} sub={streak > 0 ? '계속 이어가 보세요!' : '오늘 첫 학습을 완료해 보세요'} />
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section>
          <SectionTitle title="오늘의 학습 체크리스트" sub={todays.length ? `${todays.length}개 중 ${todayDone.length}개 완료` : undefined} action={<Link to="/study" className="text-sm font-semibold text-brand-600">전체 보기</Link>} />
          {activePlans.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="size-6" />}
              title="아직 학습 계획이 없어요"
              description="직무에 맞는 자격증을 추천받고 로드맵에 추가한 뒤, 시험일을 정하면 학습 계획이 자동으로 만들어져요."
              action={<ButtonLink to="/recommend">자격증 추천 받기 <ArrowRight className="size-4" /></ButtonLink>}
            />
          ) : todays.length === 0 ? (
            <EmptyState title="오늘은 쉬는 날이에요" description="공부 요일이 아니거나 오늘 배정된 학습이 없어요." action={<ButtonLink to="/calendar" variant="outline">캘린더 보기</ButtonLink>} />
          ) : (
            <ul className="space-y-2">{todays.map((t) => <TaskItem key={t.id} task={t} />)}</ul>
          )}
        </section>

        <div className="space-y-6">
          <Card>
            <div className="flex items-center gap-4">
              <ProgressRing value={overall.percent} size={76} />
              <div>
                <p className="text-sm font-semibold text-slate-800">전체 학습 진도율</p>
                <p className="mt-0.5 text-xs text-slate-500">{formatMinutes(overall.doneMinutes)} / {formatMinutes(overall.totalMinutes)} 완료</p>
                <p className="text-xs text-slate-500">학습 항목 {overall.doneCount}/{overall.totalCount}</p>
              </div>
            </div>
          </Card>

          <section>
            <SectionTitle title="준비 중인 자격증" action={<Link to="/roadmap" className="text-sm font-semibold text-brand-600">로드맵</Link>} />
            {activePlans.length === 0 ? (
              <p className="rounded-xl bg-white p-4 text-sm text-slate-500 ring-1 ring-slate-200">진행 중인 학습 계획이 없어요.</p>
            ) : (
              <ul className="space-y-2">
                {activePlans.map((plan) => {
                  const uc = ucById.get(plan.user_certification_id)
                  const cert = uc ? certById.get(uc.certification_id) : undefined
                  const pr = planProgress(plan, data.tasks)
                  return (
                    <li key={plan.id}>
                      <Link to={`/plan/${plan.id}`} className="block rounded-xl bg-white p-3.5 ring-1 ring-slate-200 transition hover:ring-brand-300">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800">{cert?.name ?? '자격증'}</span>
                          <span className="text-xs font-bold text-rose-600">{dDayLabel(today, plan.target_date)}</span>
                        </div>
                        <ProgressBar value={pr.percent} className="mt-2" />
                        <p className="mt-1 text-xs text-slate-500">진도율 {pr.percent}% · 시험일 {formatShortDate(plan.target_date)}</p>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {data.plans.some((p) => p.status === 'paused' || p.status === 'completed') && (
            <section>
              <SectionTitle title="일시 중지·완료한 목표" />
              <ul className="space-y-2">
                {data.plans.filter((p) => p.status === 'paused' || p.status === 'completed').map((p) => {
                  const c = certById.get(ucById.get(p.user_certification_id)?.certification_id ?? '')
                  return (
                    <li key={p.id}>
                      <Link to={`/plan/${p.id}`} className="flex items-center justify-between gap-2 rounded-xl bg-white p-3 text-sm ring-1 ring-slate-200 hover:ring-brand-300">
                        <span className="font-medium text-slate-800">{c?.name}</span>
                        <span className={`text-xs font-semibold ${p.status === 'paused' ? 'text-amber-700' : 'text-emerald-700'}`}>{p.status === 'paused' ? '일시 중지 · 재개하기' : `목표 완료 ${p.completion_percent ?? 100}%`}</span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          <section>
            <SectionTitle title="다가오는 시험 일정" />
            {exams.length === 0 ? (
              <p className="rounded-xl bg-white p-4 text-sm text-slate-500 ring-1 ring-slate-200">설정된 목표 시험일이 없어요.</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
                {exams.map((u) => {
                  const c = certById.get(u.certification_id)
                  const n = diffDays(today, u.target_exam_date!)
                  return (
                    <li key={u.id} className="flex items-center justify-between gap-2 p-3.5">
                      <span className="flex items-center gap-2 text-sm"><Target className="size-4 text-brand-500" />{c?.name}</span>
                      <span className="text-right text-xs text-slate-500">
                        {formatShortDate(u.target_exam_date!)} <b className={n <= 7 ? 'text-rose-600' : 'text-slate-700'}>{dDayLabel(today, u.target_exam_date!)}</b>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="mt-2 text-[11px] text-slate-400">목표 시험일은 사용자가 입력한 날짜예요. 실제 시행 일정은 공식 홈페이지에서 확인하세요.</p>
          </section>
        </div>
      </div>
    </div>
  )
}
