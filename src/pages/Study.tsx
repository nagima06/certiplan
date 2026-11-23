import { ChevronLeft, ChevronRight, MoonStar, Wand2 } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { TaskItem } from '../components/TaskItem'
import { Alert, ButtonLink, Card, EmptyState, PageHeader, ProgressBar, SectionTitle } from '../components/ui'
import { findOverdueTasks } from '../domain/reschedule'
import { progressOf, tasksOn } from '../domain/stats'
import { addDays, formatKoreanDate, formatMinutes, isValidDate } from '../lib/date'
import { useApp, useDerived } from '../store/AppStore'

export default function Study() {
  const { today } = useApp()
  const { activeTasks, activePlans } = useDerived()
  const [params, setParams] = useSearchParams()
  const raw = params.get('date') ?? today
  const date = isValidDate(raw) ? raw : today
  const isToday = date === today

  const list = tasksOn(activeTasks, date).sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'))
  const visible = list.filter((t) => t.status !== 'skipped')
  const pr = progressOf(visible)
  const overdue = findOverdueTasks(activeTasks, today, false)
  const pendingToday = visible.filter((t) => t.status === 'pending')
  const actual = visible.filter((t) => t.status === 'done').reduce((s, t) => s + (t.actual_minutes ?? t.estimated_minutes), 0)

  const go = (d: string) => setParams(d === today ? {} : { date: d })

  return (
    <div>
      <PageHeader title="일일 학습 관리" sub="완료한 학습을 체크하면 진도율이 바로 반영되고 자동 저장돼요." />

      <Card className="mb-5">
        <div className="flex items-center justify-between">
          <button onClick={() => go(addDays(date, -1))} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="이전 날"><ChevronLeft className="size-5" /></button>
          <div className="text-center">
            <p className="font-bold text-slate-900">{formatKoreanDate(date)}</p>
            {isToday ? <p className="text-xs font-semibold text-brand-600">오늘</p> : <button className="text-xs font-semibold text-brand-600" onClick={() => go(today)}>오늘로 이동</button>}
          </div>
          <button onClick={() => go(addDays(date, 1))} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="다음 날"><ChevronRight className="size-5" /></button>
        </div>
        {visible.length > 0 && (
          <div className="mt-4">
            <div className="flex justify-between text-xs font-medium text-slate-600">
              <span>{pr.doneCount}/{pr.totalCount}개 완료 · 진도 {Math.round(pr.percent)}%</span>
              <span>실제 {formatMinutes(actual)} / 계획 {formatMinutes(pr.totalMinutes)}</span>
            </div>
            <ProgressBar value={pr.percent} className="mt-2" tone={pr.percent >= 100 ? 'green' : 'brand'} />
          </div>
        )}
      </Card>

      {isToday && overdue.length > 0 && (
        <div className="mb-5">
          <Alert tone="rose" title={`지난 미완료 학습 ${overdue.length}건`}>
            <ul className="mt-2 space-y-2">{overdue.slice(0, 5).map((t) => <TaskItem key={t.id} task={t} showDate />)}</ul>
            {overdue.length > 5 && <p className="mt-2 text-xs">외 {overdue.length - 5}건</p>}
            <ButtonLink to="/reschedule" variant="danger" className="mt-3 !h-9"><Wand2 className="size-4" /> 남은 일정에 자동 재배분</ButtonLink>
          </Alert>
        </div>
      )}

      <SectionTitle title={isToday ? '오늘 할 공부' : '이 날의 공부'} />
      {activePlans.length === 0 ? (
        <EmptyState title="학습 계획이 없어요" description="로드맵에서 자격증을 선택하고 학습 계획을 만들어 보세요." action={<ButtonLink to="/roadmap">로드맵으로</ButtonLink>} />
      ) : list.length === 0 ? (
        <EmptyState title="배정된 학습이 없어요" description="휴식일이거나 공부 요일이 아니에요." />
      ) : (
        <ul className="space-y-2">{list.map((t) => <TaskItem key={t.id} task={t} readOnly={date > today} />)}</ul>
      )}
      {date > today && list.length > 0 && <p className="mt-2 text-xs text-slate-500">미래 일정은 미리 체크할 수 없어요. 해당 날짜에 완료 체크하세요.</p>}

      {isToday && pendingToday.length > 0 && (
        <Card className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <MoonStar className="mt-0.5 size-5 text-brand-500" />
              <div>
                <p className="font-semibold text-slate-800">오늘 공부를 마무리할까요?</p>
                <p className="text-sm text-slate-500">남은 {pendingToday.length}건({formatMinutes(pendingToday.reduce((s, t) => s + t.estimated_minutes, 0))})을 내일 이후로 재배분해요.</p>
              </div>
            </div>
            <ButtonLink to="/reschedule?includeToday=1" variant="secondary">오늘 학습 마감</ButtonLink>
          </div>
        </Card>
      )}
    </div>
  )
}
