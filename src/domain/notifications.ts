// 알림 규칙 — 앱 실행 시(및 주기적으로) 평가해 아직 없는 알림만 생성한다. dedupe_key 로 중복 생성을 막는다.
import { diffDays, formatMinutes } from '../lib/date'
import { findOverdueTasks } from './reschedule'
import type { AppNotification, Certification, ISODate, NotificationSettings, StudyScheduleChange, StudyTask, UserCertification } from './types'

export type NotificationDraft = Pick<AppNotification, 'title' | 'message' | 'type' | 'dedupe_key' | 'link'>

export interface NotificationRuleInput {
  today: ISODate
  nowHHmm: string // KST 'HH:mm'
  settings: NotificationSettings
  tasks: StudyTask[]
  userCerts: UserCertification[]
  certifications: Certification[]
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
        message: `지난 학습 ${overdue.length}건 (${formatMinutes(mins)})을 완료하지 못했어요. 남은 일정에 자동으로 재배분할 수 있어요.`,
        dedupe_key: `overdue:${today}`,
        link: '/reschedule',
      })
    }
  }

  if (settings.examReminders) {
    const names = new Map(input.certifications.map((c) => [c.id, c.short_name || c.name]))
    for (const uc of input.userCerts) {
      if (uc.status === 'acquired' || !uc.target_exam_date) continue
      const d = diffDays(today, uc.target_exam_date)
      const name = names.get(uc.certification_id) ?? '자격증'
      if (d === 7) {
        out.push({ type: 'exam_d7', title: `${name} 시험 D-7`, message: `${name} 시험까지 일주일 남았어요. 모의고사와 최종 복습을 점검하세요.`, dedupe_key: `exam_d7:${uc.id}:${uc.target_exam_date}`, link: '/roadmap' })
      } else if (d === 1) {
        out.push({ type: 'exam_d1', title: `${name} 시험 D-1`, message: `내일은 ${name} 시험일이에요. 수험표와 신분증을 챙기고 충분히 쉬세요.`, dedupe_key: `exam_d1:${uc.id}:${uc.target_exam_date}`, link: '/roadmap' })
      }
    }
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
