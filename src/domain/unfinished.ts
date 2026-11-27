// 미완료 학습 목록과 우선순위 — REQ-PRG-006
// 우선순위 기준 (위에서부터 먼저 표시):
//   1) 지난 미완료(예정일이 오늘 이전) — 오래된 것부터
//   2) 시험일이 가까운 순 (D-day 오름차순)
//   3) 예정일이 빠른 순
//   4) 로드맵 우선순위가 높은 순
// 중요도 표시:
//   높음 = 지난 미완료이거나 시험 D-7 이내 / 보통 = 오늘 예정이거나 시험 D-30 이내 / 낮음 = 그 외
import { diffDays } from '../lib/date'
import type { ISODate, StudyPlan, StudyTask, UserCertification } from './types'

export type Importance = 'high' | 'medium' | 'low'

export interface UnfinishedItem {
  task: StudyTask
  plan: StudyPlan
  overdueDays: number // 지난 일수 (0 = 오늘 이후)
  daysToExam: number
  importance: Importance
  reason: string
}

export function rankUnfinished(tasks: StudyTask[], plans: StudyPlan[], userCerts: UserCertification[], today: ISODate): UnfinishedItem[] {
  const planById = new Map(plans.map((p) => [p.id, p]))
  const ucById = new Map(userCerts.map((u) => [u.id, u]))
  const items: UnfinishedItem[] = []
  for (const t of tasks) {
    if (t.status !== 'pending') continue
    const plan = planById.get(t.plan_id)
    if (!plan || (plan.status !== 'active' && plan.status !== 'paused')) continue
    const overdueDays = Math.max(0, diffDays(t.scheduled_date, today))
    const daysToExam = diffDays(today, plan.target_date)
    let importance: Importance = 'low'
    let reason = `시험 D-${Math.max(0, daysToExam)}`
    if (overdueDays > 0) { importance = 'high'; reason = `${overdueDays}일 지난 미완료` }
    else if (daysToExam <= 7) { importance = 'high'; reason = `시험 임박 (D-${Math.max(0, daysToExam)})` }
    else if (t.scheduled_date === today) { importance = 'medium'; reason = '오늘 예정' }
    else if (daysToExam <= 30) { importance = 'medium'; reason = `시험 D-${daysToExam}` }
    items.push({ task: t, plan, overdueDays, daysToExam, importance, reason })
  }
  const prio = (i: UnfinishedItem) => ucById.get(i.plan.user_certification_id)?.priority ?? 99
  return items.sort((a, b) =>
    Number(b.overdueDays > 0) - Number(a.overdueDays > 0) ||
    b.overdueDays - a.overdueDays ||
    a.daysToExam - b.daysToExam ||
    a.task.scheduled_date.localeCompare(b.task.scheduled_date) ||
    prio(a) - prio(b),
  )
}

export const IMPORTANCE_LABEL: Record<Importance, string> = { high: '높음', medium: '보통', low: '낮음' }
