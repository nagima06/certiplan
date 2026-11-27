// 미완료 학습 자동 재배분 (앱의 핵심 차별화 기능)
// 1) 미완료 학습 확인 → 2) 미완료 학습량 계산 → 3) 시험일까지 남은 학습 가능 날짜 계산
// 4) 날짜별 잔여 학습 가능 시간 계산 → 5) 가능한 날짜에 분배 → 6) 변경 저장 데이터 생성 → 7) 안내 문구 생성
//
// 보장 조건
// - 완료한 학습(done)은 변경하지 않는다.
// - 과거 기록은 삭제하지 않는다: 원래 작업은 status='rescheduled' 로 남고, 새 작업이 origin_task_id 로 연결된다.
// - 휴식일·공부 불가 요일에는 배정하지 않는다.
// - 시험일 당일 이후에는 배정하지 않는다.
// - 같은 날 같은 단원이 이미 있으면 새 작업을 만들지 않고 기존 작업에 시간을 더한다 (중복 배정 방지).
// - 계획별·전체 하루 공부 가능 시간을 넘지 않는다.
// - 들어갈 자리가 없는 작업은 억지로 배정하지 않고 unplaced 로 돌려 경고·대안을 표시한다.
import { addDays, diffDays } from '../lib/date'
import { uuid } from '../lib/id'
import { buildSlots, capOf, studyDays, usageByDate, type DailyCap, type DaySlot, type StudyCalendarRule } from './capacity'
import type { ISODate, ScheduleChangeEntry, StudyPlan, StudyScheduleChange, StudyTask } from './types'

export const RESCHEDULE_MIN_CHUNK = 10

export interface RescheduleInput {
  today: ISODate
  /** true: 오늘 미완료 학습까지 포함 (오늘 학습 마감) → 내일부터 배정 */
  includeToday: boolean
  plans: StudyPlan[]
  tasks: StudyTask[] // 사용자 전체 작업
  globalDailyMinutes: DailyCap
  restDates: ISODate[]
  planIds?: string[]
  /** 지정 시 날짜와 무관하게 이 작업들만 옮긴다 (예: 미래 날짜를 휴식일로 지정할 때) */
  taskIds?: string[]
  nowIso: string
}

export interface PlanRescheduleResult {
  plan: StudyPlan
  moved: StudyTask[] // 재배분 대상이었던 원래 작업
  placedTasks: StudyTask[] // 배정에 성공한 원래 작업
  unplaced: StudyTask[]
  before: ScheduleChangeEntry[]
  after: ScheduleChangeEntry[]
  freeDays: number
}

export interface RescheduleResult {
  upserts: StudyTask[] // 새 작업 + 변경된 작업(원래 작업 상태 변경, 합쳐진 작업)
  changes: StudyScheduleChange[]
  perPlan: PlanRescheduleResult[]
  overdueMinutes: number
  placedMinutes: number
  unplacedMinutes: number
  messages: string[]
  alternatives: string[]
}

export function findOverdueTasks(tasks: StudyTask[], today: ISODate, includeToday: boolean): StudyTask[] {
  return tasks
    .filter((t) => t.status === 'pending' && (includeToday ? t.scheduled_date <= today : t.scheduled_date < today))
    .sort((a, b) => (a.scheduled_date < b.scheduled_date ? -1 : a.scheduled_date > b.scheduled_date ? 1 : a.created_at.localeCompare(b.created_at)))
}

function baseTitle(title: string): string {
  return title.replace(/\s*\(이월\)$/, '')
}

function mergeKey(t: Pick<StudyTask, 'plan_id' | 'topic_id' | 'kind' | 'title' | 'scheduled_date'>): string {
  return `${t.plan_id}|${t.scheduled_date}|${t.topic_id ?? `${t.kind}:${baseTitle(t.title)}`}`
}

/** 원래 작업 하나를 슬롯에 넣어 본다. 전부 들어가지 않으면 아무것도 쓰지 않는다(롤백). */
function tryPlace(minutes: number, slots: DaySlot[], forbiddenDates: Set<ISODate>): Array<{ date: ISODate; minutes: number }> | null {
  const out: Array<{ date: ISODate; minutes: number; idx: number }> = []
  let remaining = minutes
  for (let i = 0; i < slots.length && remaining > 0; i++) {
    if (forbiddenDates.has(slots[i].date)) continue
    const room = slots[i].free
    const need = Math.min(RESCHEDULE_MIN_CHUNK, remaining)
    if (room < need) continue
    let take = Math.min(room, remaining)
    const rest = remaining - take
    if (rest > 0 && rest < RESCHEDULE_MIN_CHUNK && take - (RESCHEDULE_MIN_CHUNK - rest) >= RESCHEDULE_MIN_CHUNK) {
      take -= RESCHEDULE_MIN_CHUNK - rest
    }
    out.push({ date: slots[i].date, minutes: take, idx: i })
    remaining -= take
  }
  if (remaining > 0) return null
  for (const o of out) slots[o.idx].free -= o.minutes
  return out.map(({ date, minutes: m }) => ({ date, minutes: m }))
}

export function computeReschedule(input: RescheduleInput): RescheduleResult {
  const { today, includeToday, nowIso } = input
  const startDate = includeToday ? addDays(today, 1) : today
  const activePlans = input.plans
    .filter((p) => p.status === 'active' && (!input.planIds || input.planIds.includes(p.id)))
    .sort((a, b) => (a.target_date < b.target_date ? -1 : 1)) // 시험이 가까운 계획부터 자리를 잡는다

  // 작업 상태를 복사본으로 관리 (입력은 변경하지 않음)
  const working = new Map(input.tasks.map((t) => [t.id, { ...t }]))
  const changed = new Set<string>()
  const overdueAll = input.taskIds
    ? input.tasks.filter((t) => t.status === 'pending' && input.taskIds!.includes(t.id))
    : findOverdueTasks(input.tasks, today, includeToday)
  const overdueIds = new Set(overdueAll.map((t) => t.id))
  // 이동 대상은 용량 계산에서 제외 (과거/오늘 날짜라 어차피 배정 범위 밖이지만 명시적으로 제외)
  // 하루 용량은 '진행 중(active)' 계획의 작업만 차지한다 — 일시 중지·완료·보관 계획의 작업은 다른 계획을 막지 않음 (REQ-PLN-010)
  const activePlanIds = new Set(input.plans.filter((p) => p.status === 'active').map((p) => p.id))
  const capacityTasks = () => [...working.values()].filter((t) => activePlanIds.has(t.plan_id) && (!overdueIds.has(t.id) || t.status !== 'pending'))

  const perPlan: PlanRescheduleResult[] = []
  const changes: StudyScheduleChange[] = []

  for (const plan of activePlans) {
    const moved = overdueAll.filter((t) => t.plan_id === plan.id)
    if (moved.length === 0) continue
    const rule: StudyCalendarRule = { weekdays: plan.study_weekdays, restDates: input.restDates }
    const days = studyDays(startDate, plan.target_date, rule).filter((d) => capOf(input.globalDailyMinutes, d) > 0)
    const all = capacityTasks()
    const slots = buildSlots(days, {
      globalDailyMinutes: input.globalDailyMinutes,
      planDailyMinutes: plan.daily_minutes,
      globalUsage: usageByDate(all),
      planUsage: usageByDate(all, (t) => t.plan_id === plan.id),
    })
    const freeDays = slots.filter((s) => s.free >= RESCHEDULE_MIN_CHUNK).length

    // 날짜별 기존 대기 작업 색인 (합치기용)
    const pendingByKey = new Map<string, string>()
    for (const t of working.values()) {
      if (t.plan_id === plan.id && t.status === 'pending' && !overdueIds.has(t.id)) pendingByKey.set(mergeKey(t), t.id)
    }

    const placedTasks: StudyTask[] = []
    const unplaced: StudyTask[] = []
    const before: ScheduleChangeEntry[] = []
    const after: ScheduleChangeEntry[] = []

    for (const task of moved) {
      const minutes = task.estimated_minutes
      // 같은 단원 작업이 이미 있는 날은 합치기로 처리되므로 금지할 날짜는 없다.
      const result = tryPlace(minutes, slots, new Set())
      if (!result) {
        unplaced.push(task)
        continue
      }
      placedTasks.push(task)
      before.push({ task_id: task.id, title: task.title, date: task.scheduled_date, minutes })
      const orig = working.get(task.id)!
      orig.status = 'rescheduled'
      changed.add(orig.id)

      for (const part of result) {
        const key = mergeKey({ ...task, scheduled_date: part.date })
        const existingId = pendingByKey.get(key)
        if (existingId) {
          const ex = working.get(existingId)!
          ex.estimated_minutes += part.minutes
          changed.add(ex.id)
          after.push({ task_id: ex.id, title: `${ex.title} (+${part.minutes}분 합침)`, date: part.date, minutes: part.minutes })
        } else {
          const nt: StudyTask = {
            id: uuid(),
            plan_id: plan.id,
            user_id: task.user_id,
            topic_id: task.topic_id,
            kind: task.kind,
            title: `${baseTitle(task.title)} (이월)`,
            scheduled_date: part.date,
            estimated_minutes: part.minutes,
            actual_minutes: null,
            status: 'pending',
            completed_at: null,
            origin_task_id: task.id,
            created_at: nowIso,
          }
          working.set(nt.id, nt)
          changed.add(nt.id)
          pendingByKey.set(key, nt.id)
          after.push({ task_id: nt.id, title: nt.title, date: part.date, minutes: part.minutes })
        }
      }
    }

    perPlan.push({ plan, moved, placedTasks, unplaced, before, after, freeDays })
    if (placedTasks.length > 0) {
      const placedMin = placedTasks.reduce((s, t) => s + t.estimated_minutes, 0)
      changes.push({
        id: uuid(),
        plan_id: plan.id,
        user_id: plan.user_id,
        changed_at: nowIso,
        change_type: 'reschedule',
        change_reason: `${input.taskIds ? '휴식일 지정으로 학습' : '미완료 학습'} ${placedTasks.length}건(${placedMin}분)을 ${new Set(after.map((a) => a.date)).size}일에 재배분`,
        before_data: before,
        after_data: after,
      })
    }
  }

  const overdueMinutes = perPlan.reduce((s, p) => s + p.moved.reduce((a, t) => a + t.estimated_minutes, 0), 0)
  const unplacedMinutes = perPlan.reduce((s, p) => s + p.unplaced.reduce((a, t) => a + t.estimated_minutes, 0), 0)
  const placedMinutes = overdueMinutes - unplacedMinutes

  const messages: string[] = []
  const alternatives: string[] = []
  if (overdueMinutes === 0) messages.push('재배분할 미완료 학습이 없습니다.')
  if (placedMinutes > 0) messages.push(`미완료 학습 ${placedMinutes}분을 시험일 전 여유 시간에 나누어 배정합니다.`)
  if (unplacedMinutes > 0) {
    messages.push(`남은 시간에 들어가지 않는 학습이 ${unplacedMinutes}분 있습니다. 무리하게 배정하지 않았습니다.`)
    for (const p of perPlan.filter((x) => x.unplaced.length > 0)) {
      const um = p.unplaced.reduce((a, t) => a + t.estimated_minutes, 0)
      const daysLeft = Math.max(1, diffDays(startDate, p.plan.target_date))
      alternatives.push(`하루 공부 시간을 약 ${Math.ceil(um / Math.max(1, p.freeDays || daysLeft) / 10) * 10}분 늘리기`)
    }
    alternatives.push('시험일을 미루고 학습 계획 다시 계산하기')
    alternatives.push('중요도가 낮은 학습을 건너뛰기로 처리하기')
  }

  return {
    upserts: [...changed].map((id) => working.get(id)!),
    changes,
    perPlan,
    overdueMinutes,
    placedMinutes,
    unplacedMinutes,
    messages,
    alternatives,
  }
}
