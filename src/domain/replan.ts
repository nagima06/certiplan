// 학습 계획 다시 계산 (시험일·하루 시간 변경 시) — 시나리오 F
// - 완료한 작업과 재조정 기록은 그대로 둔다.
// - 오늘 이전의 미완료 작업은 'rescheduled' 로 남기고(기록 보존), 오늘 이후 대기 작업은 삭제 후 새로 배정한다.
// - 남은 학습량 = 대기 작업들의 시간을 단원(키)별로 합산 → 원래 순서대로 새 기간에 다시 분배.
import { uuid } from '../lib/id'
import { buildSlots, capOf, studyDays, usageByDate, type DailyCap, type StudyCalendarRule, type WorkItem } from './capacity'
import { finalizeDraft, type PlanDraft } from './planner'
import type { ISODate, ScheduleChangeEntry, StudyPlan, StudyScheduleChange, StudyTask, Weekday } from './types'

export interface ReplanInput {
  plan: StudyPlan
  certName: string
  tasks: StudyTask[] // 사용자 전체 작업
  today: ISODate
  newTargetDate: ISODate
  planDailyMinutes: number
  globalDailyMinutes: DailyCap
  weekdays: Weekday[]
  restDates: ISODate[]
  nowIso: string
}

export interface ReplanResult {
  draft: PlanDraft
  upserts: StudyTask[]
  deletes: string[]
  change: StudyScheduleChange
  remainingMinutes: number
}

function itemKey(t: StudyTask): string {
  return t.topic_id ?? `${t.kind}:${cleanTitle(t.title)}`
}

function cleanTitle(title: string): string {
  return title.replace(/\s*\(이월\)$/, '').replace(/\s*\(\d+\/\d+\)$/, '')
}

export function computeReplan(input: ReplanInput): ReplanResult {
  const { plan, today } = input
  const planTasks = input.tasks.filter((t) => t.plan_id === plan.id)
  const pending = planTasks
    .filter((t) => t.status === 'pending')
    .sort((a, b) => (a.scheduled_date < b.scheduled_date ? -1 : a.scheduled_date > b.scheduled_date ? 1 : a.created_at.localeCompare(b.created_at)))

  // 단원별 남은 학습량을 처음 등장한 순서대로 모은다
  const items = new Map<string, WorkItem>()
  for (const t of pending) {
    const key = itemKey(t)
    const ex = items.get(key)
    if (ex) ex.minutes += t.estimated_minutes
    else items.set(key, { key, topicId: t.topic_id, kind: t.kind, title: cleanTitle(t.title), minutes: t.estimated_minutes, splittable: t.kind !== 'mock' })
  }
  const main = [...items.values()].filter((i) => i.kind === 'study' || i.kind === 'review')
  const finish = [...items.values()].filter((i) => i.kind === 'mock' || i.kind === 'final_review')

  const others = input.tasks.filter((t) => t.plan_id !== plan.id)
  const doneThisPlan = planTasks.filter((t) => t.status === 'done')
  const rule: StudyCalendarRule = { weekdays: input.weekdays, restDates: input.restDates }
  const days = studyDays(today, input.newTargetDate, rule).filter((d) => capOf(input.globalDailyMinutes, d) > 0)
  const globalUsage = usageByDate([...others, ...doneThisPlan])
  const slots = buildSlots(days, {
    globalDailyMinutes: input.globalDailyMinutes,
    planDailyMinutes: input.planDailyMinutes,
    globalUsage,
    planUsage: usageByDate(doneThisPlan),
  })
  const draft = finalizeDraft(main, finish, slots, days, {
    certName: input.certName,
    planDailyMinutes: input.planDailyMinutes,
    globalDailyMinutes: input.globalDailyMinutes,
    weekdays: input.weekdays,
    restDates: input.restDates,
    examDate: input.newTargetDate,
  }, usageByDate(others))

  const pastPending = pending.filter((t) => t.scheduled_date < today)
  const futurePending = pending.filter((t) => t.scheduled_date >= today)
  const upserts: StudyTask[] = pastPending.map((t) => ({ ...t, status: 'rescheduled' }))
  const newTasks: StudyTask[] = draft.tasks.map((d) => ({
    id: uuid(), plan_id: plan.id, user_id: plan.user_id, topic_id: d.topicId, kind: d.kind, title: d.title,
    scheduled_date: d.date, estimated_minutes: d.minutes, actual_minutes: null, status: 'pending',
    completed_at: null, origin_task_id: null, created_at: input.nowIso,
  }))
  upserts.push(...newTasks)

  const toEntry = (t: StudyTask): ScheduleChangeEntry => ({ task_id: t.id, title: t.title, date: t.scheduled_date, minutes: t.estimated_minutes })
  const change: StudyScheduleChange = {
    id: uuid(),
    plan_id: plan.id,
    user_id: plan.user_id,
    changed_at: input.nowIso,
    change_type: 'replan',
    change_reason: `시험일 ${plan.target_date} → ${input.newTargetDate}, 하루 ${input.planDailyMinutes}분 기준으로 남은 계획 재계산`,
    before_data: pending.map(toEntry),
    after_data: newTasks.map(toEntry),
  }
  return {
    draft,
    upserts,
    deletes: futurePending.map((t) => t.id),
    change,
    remainingMinutes: pending.reduce((s, t) => s + t.estimated_minutes, 0),
  }
}
