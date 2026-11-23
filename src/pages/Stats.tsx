import { BarChart3, Clock, Flame, Table2, Target, TrendingUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ButtonLink, Card, Chip, EmptyState, PageHeader, ProgressBar, SectionTitle, StatCard } from '../components/ui'
import { achievementRate, dailySeries, monthlySeries, planProgress, studyStreak, totalActualMinutes, weekAchievement, weeklySeries } from '../domain/stats'
import { addDays, formatMinutes, startOfMonth } from '../lib/date'
import { useApp, useDerived } from '../store/AppStore'

// 검증된 2색 팔레트 (dataviz validator: light 모드 전 항목 PASS)
const C_ACTUAL = '#4f46e5'
const C_PLANNED = '#0d9488'
const AXIS = { fontSize: 11, fill: '#64748b' }

function hours(m: number) {
  return Math.round((m / 60) * 10) / 10
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg bg-white px-3 py-2 text-xs shadow-pop ring-1 ring-slate-200">
      <p className="mb-1 font-semibold text-slate-800">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-1.5 text-slate-600"><span className="size-2 rounded-sm" style={{ background: p.color }} />{p.name}: <b className="text-slate-800">{formatMinutes(p.value)}</b></p>
      ))}
    </div>
  )
}

export default function Stats() {
  const { data, today } = useApp()
  const { activePlans, activeTasks, certOfPlan } = useDerived()
  const [range, setRange] = useState<'daily' | 'weekly' | 'monthly'>('daily')
  const [table, setTable] = useState(false)
  const tasks = data.tasks

  const daily = useMemo(() => dailySeries(tasks, addDays(today, -13), today), [tasks, today])
  const weekly = useMemo(() => weeklySeries(tasks, today, 8), [tasks, today])
  const monthly = useMemo(() => monthlySeries(tasks, today, 6), [tasks, today])
  const total = totalActualMinutes(tasks)
  const streak = studyStreak(tasks, today)
  const week = weekAchievement(activeTasks, today)
  const month = achievementRate(activeTasks, startOfMonth(today), today)
  const series = range === 'daily' ? daily.map((d) => ({ label: d.label, planned: d.planned, actual: d.actual })) : range === 'weekly' ? weekly.map((w) => ({ label: w.label, planned: w.planned, actual: w.actual })) : monthly.map((m) => ({ label: m.label, planned: 0, actual: m.actual }))

  if (tasks.length === 0) {
    return (
      <div>
        <PageHeader title="학습 통계" />
        <EmptyState icon={<BarChart3 className="size-6" />} title="아직 통계 데이터가 없어요" description="학습 계획을 만들고 학습을 완료하면 여기에서 학습 시간과 달성률을 볼 수 있어요." action={<ButtonLink to="/roadmap">학습 계획 만들기</ButtonLink>} />
      </div>
    )
  }

  return (
    <div>
      <PageHeader title="학습 통계" sub="저장된 학습 기록으로 계산한 실제 데이터예요." />
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={<Clock className="size-4" />} label="누적 학습 시간" value={`${hours(total)}시간`} sub={formatMinutes(total)} />
        <StatCard icon={<TrendingUp className="size-4" />} tone="green" label="이번 주 달성률" value={week === null ? '—' : `${week}%`} />
        <StatCard icon={<Target className="size-4" />} tone="amber" label="이번 달 달성률" value={month === null ? '—' : `${month}%`} />
        <StatCard icon={<Flame className="size-4" />} tone="rose" label="연속 학습" value={`${streak}일`} />
      </section>

      <Card className="mt-5">
        <SectionTitle
          title={range === 'monthly' ? '월간 학습 시간' : '계획 대비 실제 학습 시간'}
          sub={range === 'daily' ? '최근 14일' : range === 'weekly' ? '최근 8주' : '최근 6개월'}
          action={
            <div className="flex flex-wrap justify-end gap-1">
              <Chip selected={range === 'daily'} onClick={() => setRange('daily')}>일별</Chip>
              <Chip selected={range === 'weekly'} onClick={() => setRange('weekly')}>주간</Chip>
              <Chip selected={range === 'monthly'} onClick={() => setRange('monthly')}>월간</Chip>
              <button onClick={() => setTable((t) => !t)} className="rounded-xl p-2 text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50" aria-pressed={table} aria-label="표로 보기"><Table2 className="size-4" /></button>
            </div>
          }
        />
        {table ? (
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white text-xs text-slate-500"><tr><th className="py-1.5 text-left">기간</th>{range !== 'monthly' && <th className="text-right">계획</th>}<th className="text-right">실제</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {series.map((s) => <tr key={s.label}><td className="py-1.5">{s.label}</td>{range !== 'monthly' && <td className="text-right">{formatMinutes(s.planned)}</td>}<td className="text-right font-semibold">{formatMinutes(s.actual)}</td></tr>)}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series} barGap={2} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: '#cbd5e1' }} interval="preserveStartEnd" minTickGap={8} />
                <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v: number) => `${hours(v)}h`} width={44} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f1f5f9' }} />
                <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: '#475569' }} />
                {range !== 'monthly' && <Bar dataKey="planned" name="계획" fill={C_PLANNED} radius={[4, 4, 0, 0]} maxBarSize={18} />}
                <Bar dataKey="actual" name="실제" fill={C_ACTUAL} radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="mt-2 text-xs text-slate-500">계획: 해당 날짜에 원래 배정된 학습 시간 · 실제: 완료 체크한 날에 입력한 실제 공부 시간</p>
      </Card>

      <Card className="mt-5">
        <SectionTitle title="자격증별 진도율" />
        {activePlans.length === 0 ? <p className="text-sm text-slate-500">진행 중인 계획이 없어요.</p> : (
          <ul className="space-y-4">
            {activePlans.map((p) => {
              const pr = planProgress(p, tasks)
              const rate = achievementRate(tasks.filter((t) => t.plan_id === p.id), p.start_date, today)
              return (
                <li key={p.id}>
                  <div className="flex justify-between text-sm"><span className="font-semibold text-slate-800">{certOfPlan(p.id)?.name}</span><span className="font-bold text-brand-700">{pr.percent}%</span></div>
                  <ProgressBar value={pr.percent} className="mt-1.5" />
                  <p className="mt-1 text-xs text-slate-500">{formatMinutes(pr.doneMinutes)} / {formatMinutes(pr.totalMinutes)} · 지금까지 달성률 {rate === null ? '—' : `${rate}%`}</p>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
