// 데이터 접근 계층 인터페이스 — 화면/스토어는 이 인터페이스만 사용한다.
// 구현체: LocalRepository(데모 모드, 브라우저 저장소) / SupabaseRepository(실서비스)
import type {
  AppNotification,
  Company,
  CompanyJobRole,
  ExamSchedule,
  Inquiry,
  PlanStatusEvent,
  StudyTimeLog,
  Catalog,
  Certification,
  CertificationJobRole,
  CertificationTopic,
  JobPosting,
  JobRole,
  Profile,
  StudyPlan,
  StudyScheduleChange,
  StudyTask,
  UserCertification,
  UserData,
} from '../domain/types'

export interface TaskChangeSet {
  upserts: StudyTask[]
  deletes: string[]
  change?: StudyScheduleChange | null
}

export interface PushSubscriptionInput {
  endpoint: string
  p256dh: string
  auth: string
  userAgent: string
}

export interface Repository {
  readonly mode: 'demo' | 'supabase'
  loadCatalog(): Promise<Catalog>
  loadUserData(userId: string): Promise<UserData>
  saveProfile(profile: Profile, jobRoleIds: string[]): Promise<void>
  upsertUserCerts(ucs: UserCertification[]): Promise<void>
  deleteUserCert(id: string): Promise<void>
  createPlan(plan: StudyPlan, tasks: StudyTask[], archivePlanIds: string[]): Promise<void>
  updatePlan(plan: StudyPlan): Promise<void>
  updateTask(task: StudyTask): Promise<void>
  applyTaskChanges(set: TaskChangeSet): Promise<void>
  /** dedupe_key 가 이미 있는 알림은 무시하고, 실제로 추가된 알림만 반환 */
  addNotifications(userId: string, ns: AppNotification[]): Promise<AppNotification[]>
  markNotificationsRead(ids: string[]): Promise<void>
  deleteNotifications(ids: string[]): Promise<void>
  savePushSubscription(userId: string, sub: PushSubscriptionInput): Promise<void>
  deletePushSubscriptions(userId: string): Promise<void>
  deleteAllUserData(userId: string): Promise<void>
  deleteAccount(userId: string): Promise<void>
  /** REQ-USR-003: 로그인 사용자 프로필을 '없으면 생성, 있으면 그대로' (중복 생성 없음) */
  ensureProfile(userId: string): Promise<{ created: boolean; isNewUser: boolean }>
  /** REQ-PLN-010 / REQ-PRG-004 / REQ-PRG-008: 작업 변경 + 계획 상태 + 이력을 한 번에 */
  applyPlanTransition(plan: StudyPlan, event: PlanStatusEvent | null, set: TaskChangeSet): Promise<void>
  /** REQ-PRG-007 */
  addTimeLog(log: StudyTimeLog): Promise<void>
  deleteTimeLog(log: StudyTimeLog): Promise<void>
  /** REQ-QLT-008 */
  createInquiry(inq: Inquiry): Promise<void>
  listAllInquiries(): Promise<Inquiry[]> // 관리자
  updateInquiryStatus(inq: Inquiry): Promise<void> // 관리자
  // 관리자
  saveJobRole(role: JobRole): Promise<void>
  saveCompany(company: Company, roles: CompanyJobRole[]): Promise<void>
  deleteCompany(id: string): Promise<void>
  saveExamSchedule(s: ExamSchedule): Promise<void>
  deleteExamSchedule(id: string): Promise<void>
  saveCertification(cert: Certification, topics: CertificationTopic[], jobRoles: CertificationJobRole[]): Promise<void>
  deleteCertification(id: string): Promise<void>
  saveJobPosting(p: JobPosting): Promise<void>
  deleteJobPosting(id: string): Promise<void>
}

export class RepoError extends Error {
  readonly original: unknown
  constructor(message: string, original?: unknown) {
    super(message)
    this.name = 'RepoError'
    this.original = original
  }
}
