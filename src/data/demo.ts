// 데모 계정 데이터 — 오늘(KST) 기준으로 SQLD·ADsP 학습 계획이 이미 진행 중인 상태를 만든다.
// 포함: 완료한 학습, 오늘 학습(일부 완료), 지난 미완료 학습(재조정 대상), 취득 완료 자격증, 알림, 변경 이력 없음.
import { addDays, startOfWeek } from '../lib/date'
import { uuid } from '../lib/id'
import { draftToTasks, generatePlan } from '../domain/planner'
import type { AppNotification, Catalog, ISODate, Profile, StudyPlan, StudyTask, UserCertification, UserData, Weekday } from '../domain/types'

export const DEMO_USER_ID = 'demo-user'
export const DEFAULT_NOTIFICATION_SETTINGS = {
  inApp: true,
  browser: false,
  studyStartTime: '19:00',
  overdue: true,
  examReminders: true,
  scheduleChange: true,
}

function kstIso(date: ISODate, hh: number, mm = 0): string {
  // KST hh:mm → UTC ISO
  return new Date(`${date}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+09:00`).toISOString()
}

function demoTimeLogs(tasks: StudyTask[], today: ISODate) {
  const done = tasks.filter((t) => t.status === 'done' && t.scheduled_date < today).slice(-3)
  const logs = done.flatMap((t, i) => {
    const total = t.actual_minutes ?? t.estimated_minutes
    const parts = i === 0 ? [Math.ceil(total / 2), Math.floor(total / 2)] : [total]
    return parts.map((m, k) => ({ id: uuid(), task_id: t.id, user_id: DEMO_USER_ID, minutes: m, studied_on: t.scheduled_date, created_at: kstIso(t.scheduled_date, 19 + k) }))
  })
  return logs
}

export function createDemoUserData(catalog: Catalog, today: ISODate): UserData {
  const nowIso = new Date().toISOString()
  const weekdays: Weekday[] = [1, 2, 3, 4, 5, 6]
  const profile: Profile = {
    id: DEMO_USER_ID,
    name: '데모 사용자',
    major: '정보시스템학과',
    skill_level: 'beginner',
    daily_study_minutes: 210,
    study_weekdays: weekdays,
    rest_dates: [],
    role: 'admin', // 데모에서는 관리자 화면까지 체험할 수 있도록 허용 (브라우저 내 데이터만 변경)
    onboarded: true,
    auto_reschedule: false,
    notification_settings: { ...DEFAULT_NOTIFICATION_SETTINGS },
    created_at: kstIso(addDays(today, -14), 10),
    grade: '3',
    primary_job_role_id: 'data_analyst',
    weekday_minutes: [0, 210, 210, 210, 210, 210, 210], // 일요일 휴식, 월~토 3시간 30분
    terms_agreed_at: kstIso(addDays(today, -14), 10),
    terms_version: 'demo',
  }

  const ucSqld: UserCertification = { id: uuid(), user_id: DEMO_USER_ID, certification_id: 'sqld', status: 'studying', priority: 1, target_exam_date: addDays(today, 35), acquired_at: null, created_at: profile.created_at }
  const ucAdsp: UserCertification = { id: uuid(), user_id: DEMO_USER_ID, certification_id: 'adsp', status: 'studying', priority: 2, target_exam_date: addDays(today, 75), acquired_at: null, created_at: profile.created_at }
  const ucInfo: UserCertification = { id: uuid(), user_id: DEMO_USER_ID, certification_id: 'info_engineer', status: 'planned', priority: 3, target_exam_date: null, acquired_at: null, created_at: profile.created_at }
  const ucComp2: UserCertification = { id: uuid(), user_id: DEMO_USER_ID, certification_id: 'computer2', status: 'acquired', priority: 4, target_exam_date: null, acquired_at: addDays(today, -200), created_at: profile.created_at }

  const topics = (id: string) => catalog.topics.filter((t) => t.certification_id === id)
  const sqldStart = addDays(startOfWeek(today), -7) // 지난주 월요일부터 시작
  const sqldPlan: StudyPlan = { id: uuid(), user_id: DEMO_USER_ID, user_certification_id: ucSqld.id, start_date: sqldStart, target_date: ucSqld.target_exam_date!, daily_minutes: 120, study_weekdays: weekdays, level: 'intermediate', status: 'active', created_at: kstIso(sqldStart, 9), completed_at: null, completion_percent: null, paused_at: null }
  const sqldDraft = generatePlan({ certName: 'SQLD', topics: topics('sqld'), level: 'intermediate', startDate: sqldStart, examDate: sqldPlan.target_date, planDailyMinutes: 120, globalDailyMinutes: 210, weekdays, restDates: [], otherTasks: [] })
  const sqldTasks = draftToTasks(sqldDraft, sqldPlan.id, DEMO_USER_ID, sqldPlan.created_at)

  const adspStart = addDays(today, -5)
  const adspPlan: StudyPlan = { id: uuid(), user_id: DEMO_USER_ID, user_certification_id: ucAdsp.id, start_date: adspStart, target_date: ucAdsp.target_exam_date!, daily_minutes: 90, study_weekdays: weekdays, level: 'intermediate', status: 'active', created_at: kstIso(adspStart, 9), completed_at: null, completion_percent: null, paused_at: null }
  const adspDraft = generatePlan({ certName: 'ADsP', topics: topics('adsp'), level: 'intermediate', startDate: adspStart, examDate: adspPlan.target_date, planDailyMinutes: 90, globalDailyMinutes: 210, weekdays, restDates: [], otherTasks: sqldTasks })
  const adspTasks = draftToTasks(adspDraft, adspPlan.id, DEMO_USER_ID, adspPlan.created_at)

  // 과거 학습 진행 상황 만들기
  const pastDates = [...new Set([...sqldTasks, ...adspTasks].map((t) => t.scheduled_date).filter((d) => d < today))].sort()
  const missDates = new Set(pastDates.slice(-2)) // 최근 학습일 2일치 중 일부를 미완료로 남김
  let k = 0
  const progress = (t: StudyTask): StudyTask => {
    k++
    if (t.scheduled_date < today) {
      const missed = missDates.has(t.scheduled_date) && (t.plan_id === sqldPlan.id ? k % 2 === 0 : true)
      if (missed) return t
      const variance = [0, 10, -10, 5, -5, 15][k % 6]
      return { ...t, status: 'done', actual_minutes: Math.max(10, t.estimated_minutes + variance), completed_at: kstIso(t.scheduled_date, 20, k % 50) }
    }
    return t
  }
  const tasks = [...sqldTasks, ...adspTasks].map(progress)
  // 오늘 학습 중 첫 번째는 완료 상태
  const todayFirst = tasks.find((t) => t.scheduled_date === today && t.status === 'pending')
  if (todayFirst) Object.assign(todayFirst, { status: 'done', actual_minutes: todayFirst.estimated_minutes, completed_at: new Date(Math.min(Date.now(), Date.parse(kstIso(today, 9)) + 60_000)).toISOString() })

  const notifications: AppNotification[] = [
    { id: uuid(), user_id: DEMO_USER_ID, type: 'system', title: 'CertiPlan 데모에 오신 것을 환영해요', message: 'SQLD·ADsP 학습 계획이 준비되어 있어요. 오늘의 학습을 체크하고, 밀린 학습을 자동 재조정해 보세요.', is_read: false, dedupe_key: 'demo:welcome', link: '/home', created_at: nowIso },
  ]

  return {
    profile,
    jobRoleIds: ['data_analyst', 'data_engineer'],
    userCerts: [ucSqld, ucAdsp, ucInfo, ucComp2],
    plans: [sqldPlan, adspPlan],
    tasks,
    changes: [],
    notifications,
    // REQ-PRG-007: 완료한 학습 일부에 실제 학습 시간 기록 (한 항목은 두 번 나눠 기록 → 합산 예시)
    timeLogs: demoTimeLogs(tasks, today),
    planEvents: [],
    inquiries: [],
  }
}
