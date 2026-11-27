// 학습 계획(목표) 상태 관리
// - REQ-PLN-010 학습 계획 일시 중지 및 재개
// - REQ-PRG-004 학습 목표 완료 처리
// - REQ-PRG-008 학습 목표 재개 (완료 → 진행)
// 공통 원칙: 완료한 학습 기록은 절대 바꾸지 않는다. 상태 변경은 모두 이벤트(PlanStatusEvent)로 남긴다.
import { addDays, diffDays } from '../lib/date'
import { uuid } from '../lib/id'
import { buildSlots, capOf, studyDays, usageByDate, type DailyCap, type StudyCalendarRule, type WorkItem } from './capacity'
import { finalizeDraft, type PlanDraft } from './planner'
import { computeReplan, type ReplanResult } from './replan'
import { progressOf } from './stats'
import type { CertificationTopic, ISODate, PlanEventType, PlanStatus, PlanStatusEvent, StudyPlan, StudyTask, Weekday } from './types'

export function makeEvent(plan: StudyPlan, event: PlanEventType, to: PlanStatus, nowIso: string, note: string, details: Record<string, unknown> = {}): PlanStatusEvent {
  return { id: uuid(), plan_id: plan.id, user_id: plan.user_id, event, from_status: plan.status, to_status: to, note, details, occurred_at: nowIso }
}

// ───────────────────────── 목표 완료 (REQ-PRG-004) ─────────────────────────

/** 필수 학습 = 대기·완료 상태 작업(재배분된 원본·건너뛴 작업 제외). 하나 이상 있고 모두 완료면 목표 완료. */
export function isGoalComplete(plan: StudyPlan, tasks: StudyTask[]): boolean {
  const p = progressOf(tasks.filter((t) => t.plan_id === plan.id))
  return p.totalCount > 0 && p.doneCount === p.totalCount
}

export function completePlan(plan: StudyPlan, tasks: StudyTask[], nowIso: string): { plan: StudyPlan; event: PlanStatusEvent } | null {
  if (plan.status !== 'active' || !isGoalComplete(plan, tasks)) return null
  const pr = progressOf(tasks.filter((t) => t.plan_id === plan.id))
  const updated: StudyPlan = { ...plan, status: 'completed', completed_at: nowIso, completion_percent: pr.percent, paused_at: null }
  return { plan: updated, event: makeEvent(plan, 'complete', 'completed', nowIso, `필수 학습 ${pr.doneCount}개를 모두 완료해 목표를 달성했습니다.`, { percent: pr.percent, done: pr.doneCount }) }
}

// ───────────────────────── 일시 중지 (REQ-PLN-010) ─────────────────────────

export function pausePlan(plan: StudyPlan, nowIso: string, reason = ''): { plan: StudyPlan; event: PlanStatusEvent } {
  if (plan.status !== 'active') throw new Error('진행 중인 계획만 일시 중지할 수 있습니다.')
  return {
    plan: { ...plan, status: 'paused', paused_at: nowIso },
    event: makeEvent(plan, 'pause', 'paused', nowIso, reason || '사용자가 학습 계획을 일시 중지했습니다.', { paused_at: nowIso }),
  }
}

export interface ResumeInput {
  plan: StudyPlan
  certName: string
  tasks: StudyTask[] // 사용자 전체 작업
  plans: StudyPlan[]
  today: ISODate
  /** 시험일이 이미 지났거나 바꾸고 싶을 때 새 시험일 */
  newTargetDate?: ISODate
  planDailyMinutes: number
  globalDailyMinutes: DailyCap
  weekdays: Weekday[]
  restDates: ISODate[]
  nowIso: string
}

export type ResumeResult =
  | { ok: false; reason: 'exam_passed' | 'not_paused' | 'invalid_date'; message: string }
  | { ok: true; plan: StudyPlan; event: PlanStatusEvent; replan: ReplanResult; pausedDays: number }

/** 재개: 남은 기간과 학습량을 다시 계산한다. 시험일이 지났으면 새 시험일 없이 재개할 수 없다. */
export function computeResume(input: ResumeInput): ResumeResult {
  const { plan, today } = input
  if (plan.status !== 'paused') return { ok: false, reason: 'not_paused', message: '일시 중지된 계획이 아닙니다.' }
  const target = input.newTargetDate ?? plan.target_date
  if (target <= today) {
    return input.newTargetDate
      ? { ok: false, reason: 'invalid_date', message: '새 시험일은 오늘 이후여야 합니다.' }
      : { ok: false, reason: 'exam_passed', message: '목표 시험일이 이미 지났거나 오늘입니다. 새 시험일을 정해야 재개할 수 있습니다.' }
  }
  // 다른 '진행 중' 계획의 작업만 용량 계산에 포함
  const activeIds = new Set(input.plans.filter((p) => p.status === 'active' || p.id === plan.id).map((p) => p.id))
  const replan = computeReplan({
    plan, certName: input.certName, tasks: input.tasks.filter((t) => activeIds.has(t.plan_id)), today, newTargetDate: target,
    planDailyMinutes: input.planDailyMinutes, globalDailyMinutes: input.globalDailyMinutes, weekdays: input.weekdays,
    restDates: input.restDates, nowIso: input.nowIso,
  })
  const pausedDays = plan.paused_at ? Math.max(0, diffDays(plan.paused_at.slice(0, 10), today)) : 0
  replan.change.change_reason = `일시 중지 ${pausedDays}일 후 재개 — 남은 학습 ${replan.remainingMinutes}분을 ${target} 전까지 다시 배정`
  const updated: StudyPlan = { ...plan, status: 'active', paused_at: null, target_date: target, daily_minutes: input.planDailyMinutes, study_weekdays: input.weekdays }
  const event = makeEvent(plan, 'resume', 'active', input.nowIso, `일시 중지 ${pausedDays}일 후 재개했습니다.`, {
    paused_at: plan.paused_at, resumed_at: input.nowIso, paused_days: pausedDays, target_date: target, feasible: replan.draft.feasible, shortage_minutes: replan.draft.shortageMinutes,
  })
  return { ok: true, plan: updated, event, replan, pausedDays }
}

// ───────────────────────── 목표 재개 (REQ-PRG-008) ─────────────────────────

export type ReopenMode = 'remaining' | 'review'

export interface ReopenInput {
  plan: StudyPlan
  certName: string
  tasks: StudyTask[] // 사용자 전체 작업
  plans: StudyPlan[]
  topics: CertificationTopic[]
  mode: ReopenMode
  /** 새 복습 계획의 분량 비율 (원래 단원 시간 대비) */
  reviewRatio?: number
  today: ISODate
  targetDate: ISODate
  planDailyMinutes: number
  globalDailyMinutes: DailyCap
  weekdays: Weekday[]
  restDates: ISODate[]
  nowIso: string
}

export interface ReopenResult {
  ok: boolean
  message: string
  plan: StudyPlan
  event: PlanStatusEvent
  draft: PlanDraft
  upserts: StudyTask[] // 되살린(건너뜀 → 재배정) 작업은 기록용으로 'rescheduled' 처리, 새 작업 추가
}

/** 'remaining' 모드에서 다시 공부할 수 있는 학습 = 건너뛴 작업 */
export function remainingForReopen(plan: StudyPlan, tasks: StudyTask[]): StudyTask[] {
  return tasks.filter((t) => t.plan_id === plan.id && t.status === 'skipped')
}

export function computeReopen(input: ReopenInput): ReopenResult {
  const { plan, today, targetDate } = input
  const base = { plan, event: makeEvent(plan, 'reopen', 'active', input.nowIso, ''), draft: emptyDraft(), upserts: [] as StudyTask[] }
  if (plan.status !== 'completed') return { ...base, ok: false, message: '완료된 목표만 재개할 수 있습니다.' }
  if (targetDate <= today) return { ...base, ok: false, message: '새 목표 시험일은 오늘 이후여야 합니다.' }

  let items: WorkItem[]
  const skipped = remainingForReopen(plan, input.tasks)
  if (input.mode === 'remaining') {
    if (skipped.length === 0) return { ...base, ok: false, message: '남은 학습이 없습니다. 새 복습 계획을 선택하세요.' }
    const byKey = new Map<string, WorkItem>()
    for (const t of skipped) {
      const key = t.topic_id ?? `${t.kind}:${t.title}`
      const ex = byKey.get(key)
      if (ex) ex.minutes += t.estimated_minutes
      else byKey.set(key, { key, topicId: t.topic_id, kind: t.kind, title: t.title.replace(/\s*\((\d+\/\d+|이월)\)$/g, ''), minutes: t.estimated_minutes, splittable: t.kind !== 'mock' })
    }
    items = [...byKey.values()]
  } else {
    const ratio = input.reviewRatio ?? 0.3
    items = [...input.topics]
      .sort((a, b) => a.sequence_order - b.sequence_order)
      .map((t) => ({ key: `rv:${t.id}`, topicId: t.id, kind: 'review' as const, title: `복습: ${t.title}`, minutes: Math.max(15, Math.round((t.estimated_minutes * ratio) / 5) * 5), splittable: true }))
  }
  const main = items.filter((i) => i.kind === 'study' || i.kind === 'review')
  const finish = items.filter((i) => i.kind === 'mock' || i.kind === 'final_review')

  const activeIds = new Set(input.plans.filter((p) => p.status === 'active').map((p) => p.id))
  const others = input.tasks.filter((t) => activeIds.has(t.plan_id) && t.plan_id !== plan.id)
  const rule: StudyCalendarRule = { weekdays: input.weekdays, restDates: input.restDates }
  const days = studyDays(today, targetDate, rule).filter((d) => capOf(input.globalDailyMinutes, d) > 0)
  const slots = buildSlots(days, { globalDailyMinutes: input.globalDailyMinutes, planDailyMinutes: input.planDailyMinutes, globalUsage: usageByDate(others), planUsage: new Map() })
  const draft = finalizeDraft(main, finish, slots, days, { certName: input.certName, planDailyMinutes: input.planDailyMinutes, globalDailyMinutes: input.globalDailyMinutes, weekdays: input.weekdays, restDates: input.restDates, examDate: targetDate }, usageByDate(others))

  const newTasks: StudyTask[] = draft.tasks.map((d) => ({
    id: uuid(), plan_id: plan.id, user_id: plan.user_id, topic_id: d.topicId, kind: d.kind, title: d.title, scheduled_date: d.date,
    estimated_minutes: d.minutes, actual_minutes: null, status: 'pending', completed_at: null,
    origin_task_id: null, created_at: input.nowIso,
  }))
  // 'remaining' 로 되살린 건너뛴 작업은 기록으로 남기되 새 작업으로 대체됨을 표시
  const revived: StudyTask[] = input.mode === 'remaining' ? skipped.map((t) => ({ ...t, status: 'rescheduled' as const })) : []
  const updated: StudyPlan = { ...plan, status: 'active', target_date: targetDate, daily_minutes: input.planDailyMinutes, study_weekdays: input.weekdays, paused_at: null }
  const event = makeEvent(plan, 'reopen', 'active', input.nowIso, input.mode === 'review' ? '완료한 목표를 새 복습 계획으로 다시 시작했습니다.' : '완료한 목표의 남은(건너뛴) 학습으로 다시 시작했습니다.', {
    mode: input.mode, previous_completed_at: plan.completed_at, previous_percent: plan.completion_percent, target_date: targetDate, new_tasks: newTasks.length,
  })
  return {
    ok: newTasks.length > 0,
    message: newTasks.length === 0 ? '배정할 수 있는 날짜가 없습니다. 시험일이나 공부 시간을 조정하세요.' : draft.feasible ? '' : `약 ${draft.shortageMinutes}분이 부족합니다.`,
    plan: updated, event, draft, upserts: [...revived, ...newTasks],
  }
}

function emptyDraft(): PlanDraft {
  return { tasks: [], studyDayCount: 0, finalReviewStart: null, requiredMinutes: 0, capacityMinutes: 0, placedMinutes: 0, shortageMinutes: 0, feasible: false, errors: [], warnings: [], suggestions: { dailyMinutes: null, examDate: null } }
}

/** 기본 재개 시험일 제안: 기존 시험일이 남아 있으면 그대로, 지났으면 4주 뒤 */
export function suggestTargetDate(plan: StudyPlan, today: ISODate): ISODate {
  return plan.target_date > today ? plan.target_date : addDays(today, 28)
}
