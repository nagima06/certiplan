// CertiPlan 도메인 타입 — supabase/migrations 의 테이블 구조와 1:1 대응한다.
// 날짜(date) 컬럼은 'YYYY-MM-DD' 문자열(KST 기준), timestamptz 는 ISO 문자열로 다룬다.

export type ISODate = string // 'YYYY-MM-DD'
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6 // 0 = 일요일

export type SkillLevel = 'beginner' | 'intermediate' | 'advanced'
export type UserRole = 'user' | 'admin'
/** REQ-USR-004: 학년 1~4 및 졸업 */
export type Grade = '1' | '2' | '3' | '4' | 'graduated'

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
  /** REQ-USR-004 */
  grade: Grade | null
  /** REQ-JOB-002: 대표 희망 직무 1개 (관심 직무는 user_job_roles 로 복수 유지) */
  primary_job_role_id: string | null
  /** REQ-PLN-002: 요일별 학습 가능 시간(분), 인덱스 0=일요일. 0~720, 30분 단위. null 이면 daily_study_minutes × study_weekdays */
  weekday_minutes: number[] | null
  /** REQ-USR-003: 필수 약관 동의 */
  terms_agreed_at: string | null
  terms_version: string | null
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
  /** REQ-DAT-005: 출처·수집 방식·검증 상태 */
  source_name: string | null
  collection_method: 'seed' | 'manual' | 'api'
  verification_status: 'unverified' | 'verified' | 'needs_update'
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

/** REQ-PLN-010 paused, REQ-PRG-004 completed(목표 완료 — 자격증 취득과 별개) */
export type PlanStatus = 'active' | 'paused' | 'completed' | 'archived'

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
  /** REQ-PRG-004: 마지막으로 목표를 완료한 시각과 그때의 진도율 (재개 후에도 기록으로 유지) */
  completed_at: string | null
  completion_percent: number | null
  /** REQ-PLN-010: 현재 일시 중지가 시작된 시각 */
  paused_at: string | null
}

export type PlanEventType = 'pause' | 'resume' | 'complete' | 'reopen' | 'archive'

/** REQ-PLN-010 / REQ-PRG-004 / REQ-PRG-008: 계획 상태 변경 이력 */
export interface PlanStatusEvent {
  id: string
  plan_id: string
  user_id: string
  event: PlanEventType
  from_status: PlanStatus
  to_status: PlanStatus
  note: string
  details: Record<string, unknown>
  occurred_at: string
}

/** REQ-PRG-007: 실제 학습 시간 기록 (같은 학습 항목에 여러 번 기록하면 합산) */
export interface StudyTimeLog {
  id: string
  task_id: string
  user_id: string
  minutes: number
  studied_on: ISODate
  created_at: string
}

export type InquiryCategory = 'cert_info_error' | 'app_bug' | 'feature' | 'account' | 'other'
export type InquiryStatus = 'received' | 'in_progress' | 'resolved' | 'rejected'

/** REQ-QLT-008: 사용자 문의 및 오류 제보 */
export interface Inquiry {
  id: string
  user_id: string
  category: InquiryCategory
  title: string
  content: string
  status: InquiryStatus
  admin_note: string | null
  created_at: string
  updated_at: string
  resolved_at: string | null
}

export type VerificationStatus = 'sample' | 'unverified' | 'verified'

/** REQ-JOB-004: 기업 정보 */
export interface Company {
  id: string
  name: string
  industry: string
  description: string
  homepage_url: string | null
  source_name: string | null
  source_url: string | null
  verification_status: VerificationStatus
  verified_at: ISODate | null
}

export interface CompanyJobRole {
  company_id: string
  job_role_id: string
  required_skills: string[]
}

/** REQ-NTF-005 / REQ-EXT-002: 자격증 원서 접수·시험 일정 (검증된 일정만 알림에 사용) */
export interface ExamSchedule {
  id: string
  certification_id: string
  round_name: string
  registration_start: ISODate
  registration_end: ISODate | null
  exam_date: ISODate | null
  source_url: string | null
  verification_status: 'pending_review' | 'verified' | 'rejected'
  verified_at: ISODate | null
  collected_by: 'manual' | 'api'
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
  | 'exam_d3'
  | 'registration'
  | 'goal_complete'
  | 'inquiry'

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
  /** REQ-JOB-004: 기업 정보와 연결 (없으면 null) */
  company_id?: string | null
}

/** 공용(읽기 전용) 카탈로그 데이터 */
export interface Catalog {
  jobRoles: JobRole[]
  certifications: Certification[]
  certJobRoles: CertificationJobRole[]
  relations: CertificationRelation[]
  topics: CertificationTopic[]
  jobPostings: JobPosting[]
  companies: Company[]
  companyJobRoles: CompanyJobRole[]
  examSchedules: ExamSchedule[]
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
  timeLogs: StudyTimeLog[]
  planEvents: PlanStatusEvent[]
  inquiries: Inquiry[]
}
