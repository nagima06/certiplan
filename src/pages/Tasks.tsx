// 미완료 학습 목록 (REQ-PRG-006) · 학습 이력 조회 (REQ-PRG-003)
import { CheckCircle2, History, Info, ListTodo, Wand2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { TaskItem } from '../components/TaskItem'
import { Alert, Badge, ButtonLink, Card, Chip, EmptyState, PageHeader } from '../components/ui'
import { completionDate, actualMinutes } from '../domain/stats'
import { IMPORTANCE_LABEL, rankUnfinished, type Importance } from '../domain/unfinished'
import { formatKoreanDate, formatMinutes } from '../lib/date'
import { useApp, useDerived } from '../store/AppStore'

const TONE: Record<Importance, 'rose' | 'amber' | 'slate'> = { high: 'rose', medium: 'amber', low: 'slate' }

export default function Tasks() {
  const { data, today, catalog } = useApp()
  const { certOfPlan } = useDerived()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'history' ? 'history' : 'unfinished'
  const [filter, setFilter] = useState<'all' | Importance>('all')

  const ranked = useMemo(() => rankUnfinished(data.tasks, data.plans, data.userCerts, today), [data.tasks, data.plans, data.userCerts, today])
  const shown = ranked.filter((i) => filter === 'all' || i.importance === filter)
  const overdueCount = ranked.filter((i) => i.overdueDays > 0 && i.plan.status === 'active').length

  const history = useMemo(
    () => data.tasks.filter((t) => t.status === 'done').sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '')),
    [data.tasks],
  )
  const byDay = new Map<string, typeof history>()
  history.forEach((t) => { const d = completionDate(t) ?? t.scheduled_date; byDay.set(d, [...(byDay.get(d) ?? []), t]) })
  const topicTitle = new Map(catalog.topics.map((t) => [t.id, t.title]))

  return (
    <div>
      <PageHeader title="미완료 학습 · 학습 이력" sub="완료하지 않은 학습을 우선순위대로 모아 보고, 지금까지 완료한 학습을 날짜별로 확인해요." />
      <div className="mb-4 flex gap-2">
        <Chip selected={tab === 'unfinished'} onClick={() => setParams({})}>미완료 학습 {ranked.length}</Chip>
        <Chip selected={tab === 'history'} onClick={() => setParams({ tab: 'history' })}>학습 이력 {history.length}</Chip>
      </div>

      {tab === 'unfinished' ? (
        <>
          <Card className="mb-4 !p-4">
            <p className="flex items-start gap-2 text-xs text-slate-600"><Info className="mt-0.5 size-4 shrink-0 text-brand-500" />
              <span><b>우선순위</b>: ① 지난 미완료(오래된 순) ② 시험일이 가까운 순 ③ 예정일 순 ④ 로드맵 순서. <b>중요도</b>: 높음 = 지난 미완료 또는 시험 D-7 이내, 보통 = 오늘 예정 또는 D-30 이내, 낮음 = 그 외.</span>
            </p>
          </Card>
          {overdueCount > 0 && (
            <div className="mb-4">
              <Alert tone="rose" title={`지난 미완료 학습 ${overdueCount}건`}>
                남은 일정에 나누는 재조정안을 확인하고 적용할 수 있어요.
                <ButtonLink to="/reschedule" variant="danger" className="mt-2 !h-9"><Wand2 className="size-4" /> 재조정안 확인하기</ButtonLink>
              </Alert>
            </div>
          )}
          <div className="mb-3 flex flex-wrap gap-1.5">
            {(['all', 'high', 'medium', 'low'] as const).map((f) => (
              <Chip key={f} selected={filter === f} onClick={() => setFilter(f)}>{f === 'all' ? '전체' : `중요도 ${IMPORTANCE_LABEL[f]}`} {f === 'all' ? ranked.length : ranked.filter((i) => i.importance === f).length}</Chip>
            ))}
          </div>
          {shown.length === 0 ? (
            <EmptyState icon={<CheckCircle2 className="size-6 text-emerald-500" />} title="미완료 학습이 없어요" description="계획된 학습을 모두 완료했거나 아직 계획이 없어요." />
          ) : (
            <ol className="space-y-2">
              {shown.map((i, idx) => {
                const cert = certOfPlan(i.plan.id)
                return (
                  <li key={i.task.id}>
                    <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-bold text-slate-400">#{idx + 1}</span>
                      <Badge tone={TONE[i.importance]}>중요도 {IMPORTANCE_LABEL[i.importance]}</Badge>
                      <span className="text-slate-500">{i.reason}</span>
                      <span className="text-slate-400">· {cert?.short_name} · 단원: {i.task.topic_id ? topicTitle.get(i.task.topic_id) ?? '-' : '복습·모의고사'}</span>
                      {i.plan.status === 'paused' && <Badge tone="slate">일시 중지된 계획</Badge>}
                    </div>
                    <ul><TaskItem task={i.task} showDate readOnly={i.plan.status !== 'active' || i.task.scheduled_date > today} /></ul>
                  </li>
                )
              })}
            </ol>
          )}
        </>
      ) : history.length === 0 ? (
        <EmptyState icon={<History className="size-6" />} title="아직 완료한 학습이 없어요" description="학습을 완료 체크하면 완료 날짜와 함께 여기에 기록돼요." action={<ButtonLink to="/study" variant="outline"><ListTodo className="size-4" /> 오늘의 학습</ButtonLink>} />
      ) : (
        <div className="space-y-5">
          {[...byDay.entries()].map(([date, ts]) => (
            <section key={date}>
              <p className="mb-1.5 flex justify-between text-xs font-bold text-slate-500">
                <span>{formatKoreanDate(date)} 완료</span>
                <span>{ts.length}건 · 실제 {formatMinutes(ts.reduce((s, t) => s + actualMinutes(t), 0))}</span>
              </p>
              <ul className="space-y-2">{ts.map((t) => <TaskItem key={t.id} task={t} showDate />)}</ul>
            </section>
          ))}
          <p className="text-xs text-slate-500">완료한 목표·보관된 계획의 학습도 모두 이력에 남아 있어요. 실제 시간을 입력하지 않은 항목은 예상 시간으로 합산했어요.</p>
        </div>
      )}
    </div>
  )
}
