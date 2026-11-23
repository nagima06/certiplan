// CertiPlan 도메인 타입 — supabase/migrations 의 테이블 구조와 1:1 대응한다.
// 날짜(date) 컬럼은 'YYYY-MM-DD' 문자열(KST 기준), timestamptz 는 ISO 문자열로 다룬다.

export type ISODate = string // 'YYYY-MM-DD'
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6 // 0 = 일요일

export type SkillLevel = 'beginner' | 'intermediate' | 'advanced'
export type UserRole = 'user' | 'admin'

export interface NotificationSettings {
  inApp: boolean
  browser: boolean
  studyStartTime: string // 'HH:mm'
  overdue: boolean
  examReminders: boolean
  scheduleChange: boolean
}

export interface Profile {
  id: string
  name: string
  major: string
  skill_level: SkillLevel
  daily_study_minutes: number
  study_weekdays: Weekday[]
  rest_dates: ISODate[]
  role: UserRole
  onboarded: boolean
  auto_reschedule: boolean
  notification_settings: NotificationSettings
  created_at: string
}

export interface JobRole {
  id: string
  name: string
  description: string
  required_skills: string[]
  sort_order: number
}

export type CertCategory = 'national' | 'national_private' | 'private'

export interface Certification {
  id: string
  name: string
  short_name: string
  provider: string
  category: CertCategory
  description: string
  difficulty: 1 | 2 | 3 | 4 | 5
  estimated_study_hours: number
  hours_is_estimate: boolean // true → '서비스 추정치'
  eligibility: string | null // null → '확인 필요'
  exam_subjects: string[]
  exam_schedule_note: string | null // null → '확인 필요'
  exam_fee_note: string | null // null → '확인 필요'
  official_url: string | null
  verified_at: ISODate | null
  major_keywords: string[]
  recommend_reason: string
  is_active: boolean
}

export interface CertificationJobRole {
  certification_id: string
  job_role_id: string
  relevance_score: number // 1~100
}

/**
 * 자격증 간 관계
 * - prerequisite: related_id 를 먼저 학습/취득하는 것을 권장 (예: SQLP ← SQLD)
 * - supersedes: certification_id 가 related_id 의 상위 등급 (예: 컴활 1급 ⊃ 2급)
 */
export interface CertificationRelation {
  certification_id: string
  related_id: string
  relation: 'prerequisite' | 'supersedes'
}

export interface CertificationTopic {
  id: string
  certification_id: string
  title: string
  description: string
  estimated_minutes: number
  sequence_order: number
}

export type UserCertStatus = 'planned' | 'studying' | 'acquired'

export interface UserCertification {
  id: string
  user_id: string
  certification_id: string
  status: UserCertStatus
  priority: number
  target_exam_date: ISODate | null
  acquired_at: ISODate | null
  created_at: string
}

export type PlanStatus = 'active' | 'completed' | 'archived'

export interface StudyPlan {
  id: string
  user_id: string
  user_certification_id: string
  start_date: ISODate
  target_date: ISODate
  daily_minutes: number
  study_weekdays: Weekday[]
  level: SkillLevel
  status: PlanStatus
  created_at: string
}

export type TaskKind = 'study' | 'review' | 'mock' | 'final_review'
export type TaskStatus = 'pending' | 'done' | 'rescheduled' | 'skipped'

export interface StudyTask {
  id: string
  plan_id: string
  user_id: string
  topic_id: string | null
  kind: TaskKind
  title: string
  scheduled_date: ISODate
  estimated_minutes: number
  actual_minutes: number | null
  status: TaskStatus
  completed_at: string | null
  origin_task_id: string | null
  created_at: string
}

export type ScheduleChangeType = 'reschedule' | 'replan' | 'manual'

export interface ScheduleChangeEntry {
  task_id: string
  title: string
  date: ISODate
  minutes: number
}

export interface StudyScheduleChange {
  id: string
  plan_id: string | null
  user_id: string
  changed_at: string
  change_type: ScheduleChangeType
  change_reason: string
  before_data: ScheduleChangeEntry[]
  after_data: ScheduleChangeEntry[]
}

export type NotificationType =
  | 'study_start'
  | 'overdue'
  | 'exam_d7'
  | 'exam_d1'
  | 'schedule_change'
  | 'system'

export interface AppNotification {
  id: string
  user_id: string
  title: string
  message: string
  type: NotificationType
  is_read: boolean
  dedupe_key: string | null
  link: string | null
  created_at: string
}

export type JobPostingSource = 'manual' | 'sample' | 'api'

export interface JobPosting {
  id: string
  company: string
  title: string
  job_role_id: string | null
  requirements: string[]
  related_certification_ids: string[]
  url: string | null
  deadline: ISODate | null
  source: JobPostingSource
  verified_at: ISODate | null
}

/** 공용(읽기 전용) 카탈로그 데이터 */
export interface Catalog {
  jobRoles: JobRole[]
  certifications: Certification[]
  certJobRoles: CertificationJobRole[]
  relations: CertificationRelation[]
  topics: CertificationTopic[]
  jobPostings: JobPosting[]
}

/** 사용자별 데이터 묶음 */
export interface UserData {
  profile: Profile | null
  jobRoleIds: string[]
  userCerts: UserCertification[]
  plans: StudyPlan[]
  tasks: StudyTask[]
  changes: StudyScheduleChange[]
  notifications: AppNotification[]
}
