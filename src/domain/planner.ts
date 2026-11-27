// 개인별 학습 계획 자동 생성
// 1) 총 학습량 확인 → 2) 학습 가능 일수 계산 → 3) 단원별 학습량 분할
// 4) 날짜별 배정 → 5) 복습·모의고사 배치 → 6) 시험 직전 최종 복습 기간 확보
import { addDays, diffDays } from '../lib/date'
import { uuid } from '../lib/id'
import {
  allocateEvenly,
  allocateSequential,
  buildSlots,
  capOf,
  maxCapOver,
  studyDays,
  sumMinutes,
  usageByDate,
  type AllocationResult,
  type DailyCap,
  type DaySlot,
  type Placement,
  type StudyCalendarRule,
  type WorkItem,
} from './capacity'
import type { CertificationTopic, ISODate, SkillLevel, StudyTask, Weekday } from './types'

export const LEVEL_FACTOR: Record<SkillLevel, number> = { beginner: 1.2, intermediate: 1.0, advanced: 0.8 }
export const LEVEL_LABEL: Record<SkillLevel, string> = { beginner: '처음 공부함', intermediate: '기초는 알고 있음', advanced: '복습 위주' }

const REVIEW_EVERY = 3 // 단원 3개마다 복습
const MOCK_MINUTES = 120

export interface PlanInput {
  certName: string
  topics: CertificationTopic[]
  level: SkillLevel
  startDate: ISODate
  examDate: ISODate
  planDailyMinutes: number // 이 자격증에 쓸 하루 최대 시간
  globalDailyMinutes: DailyCap // 사용자 하루 총 공부 가능 시간 (요일별 가능, REQ-PLN-002)
  weekdays: Weekday[]
  restDates: ISODate[]
  /** 다른 활성 계획의 기존 작업 (하루 총 시간 계산용) */
  otherTasks: StudyTask[]
}

export interface DraftTask {
  topicId: string | null
  kind: StudyTask['kind']
  title: string
  date: ISODate
  minutes: number
}

export interface PlanDraft {
  tasks: DraftTask[]
  studyDayCount: number
  finalReviewStart: ISODate | null
  requiredMinutes: number
  capacityMinutes: number
  placedMinutes: number
  shortageMinutes: number
  feasible: boolean
  errors: string[]
  warnings: string[]
  suggestions: {
    dailyMinutes: number | null // 이 시간으로 늘리면 가능
    examDate: ISODate | null // 이 날짜 이후로 미루면 가능
  }
}

function round5(n: number): number {
  return Math.max(5, Math.round(n / 5) * 5)
}

/** 단원 목록 → 학습 항목(본 학습 + 중간 복습)과 마무리 항목(모의고사 + 최종 복습) */
export function buildWorkItems(topics: CertificationTopic[], level: SkillLevel, studyDayCount: number) {
  const factor = LEVEL_FACTOR[level]
  const sorted = [...topics].sort((a, b) => a.sequence_order - b.sequence_order)
  const main: WorkItem[] = []
  let group: WorkItem[] = []
  let groupIndex = 0
  sorted.forEach((t, i) => {
    const item: WorkItem = { key: t.id, topicId: t.id, kind: 'study', title: t.title, minutes: round5(t.estimated_minutes * factor), splittable: true }
    main.push(item)
    group.push(item)
    const isLast = i === sorted.length - 1
    if (group.length === REVIEW_EVERY || (isLast && group.length >= 2)) {
      groupIndex++
      const mins = round5(Math.max(30, sumMinutes(group) * 0.1))
      const from = i - group.length + 2
      main.push({ key: `review:${groupIndex}`, topicId: null, kind: 'review', title: `복습: ${from}~${i + 1}단원 정리`, minutes: mins, splittable: true })
      group = []
    }
  })
  const studyTotal = sumMinutes(main.filter((m) => m.kind === 'study'))
  const mockCount = studyDayCount >= 20 ? 2 : 1
  const finish: WorkItem[] = []
  for (let k = 1; k <= mockCount; k++) {
    finish.push({ key: `mock:${k}`, topicId: null, kind: 'mock', title: `실전 모의고사 ${k}회 + 오답 정리`, minutes: MOCK_MINUTES, splittable: false })
  }
  finish.push({ key: 'final_review', topicId: null, kind: 'final_review', title: '최종 복습: 오답 노트·핵심 요약', minutes: round5(Math.max(60, studyTotal * 0.08)), splittable: true })
  return { main, finish }
}

function placementTitle(p: Placement): string {
  return p.parts > 1 ? `${p.item.title} (${p.part}/${p.parts})` : p.item.title
}

export function placementsToDraft(placements: Placement[]): DraftTask[] {
  return placements
    .map((p) => ({ topicId: p.item.topicId, kind: p.item.kind, title: placementTitle(p), date: p.date, minutes: p.minutes }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

/**
 * 본 학습 구간과 최종 복습 구간에 항목을 배정한다.
 * 최종 구간을 분리한 배정이 실패하면 전체 기간 순차 배정으로 다시 시도한다.
 */
export function scheduleItems(main: WorkItem[], finish: WorkItem[], slots: DaySlot[]): { result: AllocationResult; finalStart: ISODate | null } {
  const n = slots.length
  const finalCount = n >= 4 ? Math.min(7, Math.max(1, Math.round(n * 0.15))) : 0
  if (finalCount > 0 && finish.length > 0) {
    const mainSlots = slots.slice(0, n - finalCount)
    const finalSlots = slots.slice(n - finalCount)
    const a = allocateEvenly(main, mainSlots)
    const b = allocateSequential(finish, finalSlots)
    if (a.unplaced.length === 0 && b.unplaced.length === 0) {
      return { result: { placements: [...a.placements, ...b.placements], unplaced: [] }, finalStart: finalSlots[0].date }
    }
  }
  const all = allocateEvenly([...main, ...finish], slots)
  if (all.unplaced.length === 0) return { result: all, finalStart: null }
  // 고르게 분산이 불가능 → 앞에서부터 꽉 채워 최대한 배정
  return { result: allocateSequential([...main, ...finish], slots), finalStart: null }
}

/** 부족분을 해소할 수 있는 하루 공부 시간 / 시험일 제안 */
function suggest(
  required: number,
  days: ISODate[],
  input: Pick<PlanInput, 'planDailyMinutes' | 'globalDailyMinutes' | 'weekdays' | 'restDates' | 'examDate'>,
  otherUsage: Map<ISODate, number>,
): PlanDraft['suggestions'] {
  let dailyMinutes: number | null = null
  if (days.length > 0) {
    const avgOther = days.reduce((s, d) => s + (otherUsage.get(d) ?? 0), 0) / days.length
    const need = Math.ceil(required / days.length / 10) * 10 + 10
    const total = need + Math.ceil(avgOther / 10) * 10
    dailyMinutes = total <= 960 ? need : null
  }
  // 현재 하루 시간으로 몇 일이 더 필요한지 계산
  let examDate: ISODate | null = null
  const perDay = (d: ISODate) => Math.min(input.planDailyMinutes, capOf(input.globalDailyMinutes, d))
  if (input.planDailyMinutes > 0 && input.weekdays.length > 0) {
    const rule: StudyCalendarRule = { weekdays: input.weekdays, restDates: input.restDates }
    let capacity = days.reduce((s, d) => s + Math.max(0, Math.min(perDay(d), capOf(input.globalDailyMinutes, d) - (otherUsage.get(d) ?? 0))), 0)
    let d = input.examDate
    for (let guard = 0; guard < 730 && capacity < required * 1.05; guard++) {
      if (studyDays(d, addDays(d, 1), rule).length) capacity += perDay(d)
      d = addDays(d, 1)
    }
    examDate = capacity >= required ? addDays(d, 1) : null
  }
  return { dailyMinutes, examDate }
}

export function generatePlan(input: PlanInput): PlanDraft {
  const errors: string[] = []
  const warnings: string[] = []
  if (input.topics.length === 0) errors.push('이 자격증에 등록된 학습 단원이 없습니다. 관리자에게 단원 등록을 요청하세요.')
  if (input.examDate <= input.startDate) errors.push('목표 시험일은 학습 시작일 이후여야 합니다.')
  if (input.weekdays.length === 0) errors.push('공부 가능한 요일을 하나 이상 선택하세요.')
  if (input.planDailyMinutes < 15) errors.push('하루 공부 시간은 15분 이상이어야 합니다.')

  const rule: StudyCalendarRule = { weekdays: input.weekdays, restDates: input.restDates }
  // 요일별 학습 시간이 0분인 날은 학습 가능일에서 제외 (REQ-PLN-002)
  const days = errors.length ? [] : studyDays(input.startDate, input.examDate, rule).filter((d) => capOf(input.globalDailyMinutes, d) > 0)
  if (!errors.length && days.length === 0) errors.push('시작일과 시험일 사이에 공부 가능한 날짜가 없습니다.')

  const empty: PlanDraft = {
    tasks: [], studyDayCount: days.length, finalReviewStart: null, requiredMinutes: 0, capacityMinutes: 0,
    placedMinutes: 0, shortageMinutes: 0, feasible: false, errors, warnings, suggestions: { dailyMinutes: null, examDate: null },
  }
  if (errors.length) return empty

  const otherUsage = usageByDate(input.otherTasks)
  const slots = buildSlots(days, {
    globalDailyMinutes: input.globalDailyMinutes,
    planDailyMinutes: input.planDailyMinutes,
    globalUsage: otherUsage,
    planUsage: new Map(),
  })
  const { main, finish } = buildWorkItems(input.topics, input.level, days.length)
  return finalizeDraft(main, finish, slots, days, input, otherUsage, warnings)
}

export function finalizeDraft(
  main: WorkItem[],
  finish: WorkItem[],
  slots: DaySlot[],
  days: ISODate[],
  input: Pick<PlanInput, 'planDailyMinutes' | 'globalDailyMinutes' | 'weekdays' | 'restDates' | 'examDate' | 'certName'>,
  otherUsage: Map<ISODate, number>,
  warnings: string[] = [],
): PlanDraft {
  const required = sumMinutes(main) + sumMinutes(finish)
  const capacity = slots.reduce((s, x) => s + x.free, 0)
  const { result, finalStart } = scheduleItems(main, finish, slots)
  const placed = sumMinutes(result.placements)
  const shortage = required - placed
  const feasible = shortage <= 0
  const fullCap = (d: ISODate) => Math.min(input.planDailyMinutes, capOf(input.globalDailyMinutes, d))
  const sharedDays = slots.filter((s) => s.free < fullCap(s.date)).length
  if (sharedDays > 0) warnings.push(`다른 자격증 학습과 겹치는 ${sharedDays}일은 하루 총 공부 시간(최대 ${maxCapOver(input.globalDailyMinutes, days)}분)을 넘지 않도록 배정량을 줄였습니다.`)
  if (!feasible) {
    warnings.push(`현재 조건으로는 약 ${Math.ceil(shortage / 60)}시간(${shortage}분)이 부족합니다. 시험일을 미루거나 하루 공부 시간을 늘려 주세요.`)
  } else if (finalStart === null && days.length >= 4) {
    warnings.push('일정이 빠듯해 별도의 최종 복습 기간을 확보하지 못했습니다.')
  }
  const daysLeft = days.length ? diffDays(days[0], input.examDate) : 0
  const avgCap = days.length ? days.reduce((a, d) => a + fullCap(d), 0) / days.length : 0
  if (feasible && days.length > 0 && placed / Math.max(1, days.length) > avgCap * 0.9) {
    warnings.push(`${daysLeft}일 동안 거의 매일 최대 시간으로 공부해야 하는 빠듯한 일정입니다.`)
  }
  return {
    tasks: placementsToDraft(result.placements),
    studyDayCount: days.length,
    finalReviewStart: finalStart,
    requiredMinutes: required,
    capacityMinutes: capacity,
    placedMinutes: placed,
    shortageMinutes: Math.max(0, shortage),
    feasible,
    errors: [],
    warnings,
    suggestions: feasible ? { dailyMinutes: null, examDate: null } : suggest(required, days, input, otherUsage),
  }
}

export function draftToTasks(draft: PlanDraft, planId: string, userId: string, nowIso: string): StudyTask[] {
  return draft.tasks.map((t) => ({
    id: uuid(),
    plan_id: planId,
    user_id: userId,
    topic_id: t.topicId,
    kind: t.kind,
    title: t.title,
    scheduled_date: t.date,
    estimated_minutes: t.minutes,
    actual_minutes: null,
    status: 'pending',
    completed_at: null,
    origin_task_id: null,
    created_at: nowIso,
  }))
}
