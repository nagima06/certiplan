import { SEED_CATALOG } from '../src/data/catalog'
import type { StudyPlan, StudyTask, Weekday } from '../src/domain/types'
import { draftToTasks, generatePlan, type PlanInput } from '../src/domain/planner'

export const catalog = SEED_CATALOG
export const topicsOf = (certId: string) => catalog.topics.filter((t) => t.certification_id === certId)
export const ALL_DAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6]
export const NOW = '2026-11-23T00:00:00.000Z'

export function makePlan(id: string, over: Partial<StudyPlan> = {}): StudyPlan {
  return {
    id, user_id: 'u1', user_certification_id: `uc-${id}`, start_date: '2026-11-23', target_date: '2026-12-28',
    daily_minutes: 120, study_weekdays: ALL_DAYS, level: 'intermediate', status: 'active', created_at: NOW,
    completed_at: null, completion_percent: null, paused_at: null, ...over,
  }
}

export function makeTask(id: string, planId: string, date: string, minutes: number, over: Partial<StudyTask> = {}): StudyTask {
  return {
    id, plan_id: planId, user_id: 'u1', topic_id: `${id}-topic`, kind: 'study', title: `task ${id}`, scheduled_date: date,
    estimated_minutes: minutes, actual_minutes: null, status: 'pending', completed_at: null, origin_task_id: null, created_at: NOW, ...over,
  }
}

export function planFor(certId: string, over: Partial<PlanInput> = {}) {
  const input: PlanInput = {
    certName: certId, topics: topicsOf(certId), level: 'intermediate', startDate: '2026-11-23', examDate: '2027-01-10',
    planDailyMinutes: 120, globalDailyMinutes: 180, weekdays: [1, 2, 3, 4, 5, 6], restDates: [], otherTasks: [], ...over,
  }
  const draft = generatePlan(input)
  return { input, draft, tasks: draftToTasks(draft, `plan-${certId}`, 'u1', NOW) }
}

export function minutesByDate(tasks: StudyTask[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const t of tasks) if (t.status === 'pending' || t.status === 'done') m.set(t.scheduled_date, (m.get(t.scheduled_date) ?? 0) + t.estimated_minutes)
  return m
}
