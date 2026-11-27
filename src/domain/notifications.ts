// 알림 규칙 — 앱 실행 시(및 주기적으로) 평가해 아직 없는 알림만 생성한다. dedupe_key 로 중복 생성을 막는다.
// REQ-NTF-002 일일 학습(하루 1회) · REQ-NTF-003 미완료(하루 1회) · REQ-NTF-004 일정 변경(변경당 1회)
// REQ-NTF-005 접수 일정(D-3·D-1·당일, 검증된 일정만) · REQ-NTF-006 시험일 임박(D-7·D-3·D-1)
// 일시 중지·완료된 계획의 작업은 호출 측에서 제외해 전달한다 (학습 알림 중단 — REQ-PLN-010, REQ-PRG-004)
import { diffDays, formatKoreanDate, formatMinutes } from '../lib/date'
import { findOverdueTasks } from './reschedule'
import type { AppNotification, Certification, ExamSchedule, ISODate, NotificationSettings, StudyPlan, StudyScheduleChange, StudyTask, UserCertification } from './types'

export type NotificationDraft = Pick<AppNotification, 'title' | 'message' | 'type' | 'dedupe_key' | 'link'>

export const EXAM_REMINDER_DAYS = [7, 3, 1] as const
export const REGISTRATION_REMINDER_DAYS = [3, 1, 0] as const
export const NOTIFY_TIME_MIN = '08:00'
export const NOTIFY_TIME_MAX = '22:00'

/** REQ-NTF-001: 알림 시각은 08:00~22:00, 'HH:mm' */
export function validateNotifyTime(t: string): string | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return '시각은 HH:mm 형식으로 입력하세요.'
  if (t < NOTIFY_TIME_MIN || t > NOTIFY_TIME_MAX) return `알림 시각은 ${NOTIFY_TIME_MIN}~${NOTIFY_TIME_MAX} 사이로 설정하세요.`
  return null
}

export interface NotificationRuleInput {
  today: ISODate
  nowHHmm: string // KST 'HH:mm'
  settings: NotificationSettings
  /** 진행 중(active) 계획의 작업만 */
  tasks: StudyTask[]
  userCerts: UserCertification[]
  certifications: Certification[]
  examSchedules?: ExamSchedule[]
  /** 일시 중지·완료된 계획 — 해당 자격증의 시험·접수 알림은 유지, 학습 알림만 제외됨 */
  plans?: StudyPlan[]
}

export function evaluateNotificationRules(input: NotificationRuleInput): NotificationDraft[] {
  const { today, settings } = input
  if (!settings.inApp) return []
  const out: NotificationDraft[] = []

  const todayPending = input.tasks.filter((t) => t.scheduled_date === today && t.status === 'pending')
  if (todayPending.length > 0 && input.nowHHmm >= settings.studyStartTime) {
    const mins = todayPending.reduce((s, t) => s + t.estimated_minutes, 0)
    out.push({
      type: 'study_start',
      title: '오늘의 학습을 시작해 볼까요?',
      message: `오늘 예정된 학습 ${todayPending.length}건 (${formatMinutes(mins)})이 기다리고 있어요.`,
      dedupe_key: `study_start:${today}`,
      link: '/study',
    })
  }

  if (settings.overdue) {
    const overdue = findOverdueTasks(input.tasks, today, false)
    if (overdue.length > 0) {
      const mins = overdue.reduce((s, t) => s + t.estimated_minutes, 0)
      out.push({
        type: 'overdue',
        title: '미완료 학습이 있어요',
        message: `지난 학습 ${overdue.length}건 (${formatMinutes(mins)})을 완료하지 못했어요. 확인 후 남은 일정에 재배분할 수 있어요.`,
        dedupe_key: `overdue:${today}`,
        link: '/tasks',
      })
    }
  }

  if (settings.examReminders) {
    const names = new Map(input.certifications.map((c) => [c.id, c.short_name || c.name]))
    for (const uc of input.userCerts) {
      if (uc.status === 'acquired' || !uc.target_exam_date) continue
      const d = diffDays(today, uc.target_exam_date)
      const name = names.get(uc.certification_id) ?? '자격증'
      if ((EXAM_REMINDER_DAYS as readonly number[]).includes(d)) {
        const type = d === 7 ? 'exam_d7' : d === 3 ? 'exam_d3' : 'exam_d1'
        const msg = d === 1 ? `내일은 ${name} 시험일이에요. 수험표와 신분증을 챙기고 충분히 쉬세요.` : d === 3 ? `${name} 시험까지 3일 남았어요. 오답 노트와 핵심 요약을 점검하세요.` : `${name} 시험까지 일주일 남았어요. 모의고사와 최종 복습을 점검하세요.`
        out.push({ type, title: `${name} 시험 D-${d}`, message: msg, dedupe_key: `${type}:${uc.id}:${uc.target_exam_date}`, link: '/roadmap' })
      }
    }
    out.push(...registrationReminders(input))
  }
  return out
}

/** REQ-NTF-005: 목표 자격증의 '검증된' 원서 접수 시작일 기준 D-3·D-1·당일 알림. 미확인 일정으로는 알림을 만들지 않는다. */
export function registrationReminders(input: Pick<NotificationRuleInput, 'today' | 'userCerts' | 'certifications' | 'examSchedules'>): NotificationDraft[] {
  const out: NotificationDraft[] = []
  const targets = new Set(input.userCerts.filter((u) => u.status !== 'acquired').map((u) => u.certification_id))
  const certs = new Map(input.certifications.map((c) => [c.id, c]))
  for (const s of input.examSchedules ?? []) {
    if (s.verification_status !== 'verified' || !targets.has(s.certification_id)) continue
    const d = diffDays(input.today, s.registration_start)
    if (!(REGISTRATION_REMINDER_DAYS as readonly number[]).includes(d)) continue
    const cert = certs.get(s.certification_id)
    const name = cert?.short_name || cert?.name || '자격증'
    const when = d === 0 ? '오늘' : `${d}일 후`
    out.push({
      type: 'registration',
      title: `${name} 원서 접수 ${d === 0 ? '시작' : `D-${d}`}`,
      message: `${name} ${s.round_name} 원서 접수가 ${when}(${formatKoreanDate(s.registration_start)}) 시작돼요.${s.source_url ? ` 접수처: ${s.source_url}` : ''}`,
      dedupe_key: `registration:${s.id}:${d}`,
      link: s.source_url ?? `/certs/${s.certification_id}`,
    })
  }
  return out
}

export function scheduleChangeNotification(change: StudyScheduleChange, certName: string): NotificationDraft {
  return {
    type: 'schedule_change',
    title: `${certName} 학습 일정이 변경되었어요`,
    message: change.change_reason,
    dedupe_key: `change:${change.id}`,
    link: '/reschedule',
  }
}

/** REQ-PRG-004: 목표 완료 안내 (완료 1회당 1건) */
export function goalCompleteNotification(plan: StudyPlan, certName: string): NotificationDraft {
  return {
    type: 'goal_complete',
    title: `${certName} 학습 목표를 완료했어요 🎉`,
    message: `계획한 필수 학습을 모두 마쳤어요. 이 목표의 미완료 알림은 더 이상 보내지 않아요. 학습 이력은 계획 상세에서 계속 볼 수 있어요.`,
    dedupe_key: `goal_complete:${plan.id}:${plan.completed_at ?? ''}`,
    link: `/plan/${plan.id}`,
  }
}
