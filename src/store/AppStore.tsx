/* eslint-disable react-refresh/only-export-components */
// 앱 전역 상태 — 세션(데모/Supabase), 카탈로그, 사용자 데이터, 모든 변경 동작을 제공한다.
// 변경은 낙관적으로 화면에 먼저 반영하고, 저장 실패 시 이전 상태로 되돌린 뒤 오류를 알린다.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createDemoUserData, DEFAULT_NOTIFICATION_SETTINGS, DEMO_USER_ID } from '../data/demo'
import { SEED_CATALOG } from '../data/catalog'
import { evaluateNotificationRules, scheduleChangeNotification, type NotificationDraft } from '../domain/notifications'
import { draftToTasks, type PlanDraft } from '../domain/planner'
import { computeReschedule, type RescheduleResult } from '../domain/reschedule'
import type { ReplanResult } from '../domain/replan'
import type {
  AppNotification,
  Catalog,
  Certification,
  CertificationJobRole,
  CertificationTopic,
  JobPosting,
  Profile,
  SkillLevel,
  StudyPlan,
  StudyTask,
  UserCertification,
  UserData,
  Weekday,
} from '../domain/types'
import { todayKst } from '../lib/date'
import { uuid } from '../lib/id'
import { getSupabase } from '../lib/supabase'
import { showBrowserNotification } from '../lib/push'
import { LocalRepository } from '../repo/local'
import { SupabaseRepository } from '../repo/supabase'
import type { Repository } from '../repo/types'
import { useToast } from '../components/ui/Toast'

const MODE_KEY = 'certiplan.mode'

export type SessionMode = 'demo' | 'supabase'
export interface Session {
  mode: SessionMode
  userId: string
  email: string | null
}

type Status = 'booting' | 'signed_out' | 'loading' | 'ready' | 'error'

const EMPTY: UserData = { profile: null, jobRoleIds: [], userCerts: [], plans: [], tasks: [], changes: [], notifications: [] }

export interface CreatePlanParams {
  userCert: UserCertification
  draft: PlanDraft
  startDate: string
  targetDate: string
  dailyMinutes: number
  weekdays: Weekday[]
  level: SkillLevel
}

interface AppStore {
  status: Status
  error: string | null
  session: Session | null
  catalog: Catalog
  data: UserData
  today: string
  repo: Repository | null
  // 인증
  startDemo(): Promise<void>
  signInWithGoogle(): Promise<void>
  signOut(): Promise<void>
  reload(): Promise<void>
  resetDemo(): Promise<void>
  // 프로필
  saveProfile(profile: Profile, jobRoleIds: string[]): Promise<boolean>
  // 로드맵
  addToRoadmap(certificationId: string): Promise<UserCertification | null>
  updateUserCerts(ucs: UserCertification[]): Promise<boolean>
  removeUserCert(id: string): Promise<boolean>
  // 계획·작업
  createPlan(p: CreatePlanParams): Promise<StudyPlan | null>
  updatePlan(plan: StudyPlan): Promise<boolean>
  setTaskDone(task: StudyTask, done: boolean, actualMinutes?: number | null): Promise<boolean>
  updateTask(task: StudyTask): Promise<boolean>
  applyReschedule(result: RescheduleResult): Promise<boolean>
  applyReplan(plan: StudyPlan, result: ReplanResult): Promise<boolean>
  // 알림
  pushNotifications(drafts: NotificationDraft[]): Promise<void>
  markRead(ids: string[]): Promise<void>
  deleteNotifications(ids: string[]): Promise<void>
  // 계정
  deleteAllData(): Promise<boolean>
  deleteAccount(): Promise<boolean>
  // 관리자
  saveCertification(cert: Certification, topics: CertificationTopic[], roles: CertificationJobRole[]): Promise<boolean>
  deleteCertification(id: string): Promise<boolean>
  saveJobPosting(p: JobPosting): Promise<boolean>
  deleteJobPosting(id: string): Promise<boolean>
}

const Ctx = createContext<AppStore | null>(null)

function errMsg(e: unknown): string {
  if (e instanceof Error) {
    if (/Failed to fetch|NetworkError|network/i.test(e.message)) return '네트워크 연결을 확인해 주세요. 서버에 연결할 수 없습니다.'
    return e.message
  }
  return '알 수 없는 오류가 발생했습니다.'
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const toast = useToast()
  const [status, setStatus] = useState<Status>('booting')
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [catalog, setCatalog] = useState<Catalog>(SEED_CATALOG)
  const [data, setData] = useState<UserData>(EMPTY)
  const [today, setToday] = useState(todayKst())
  const dataRef = useRef(data)
  dataRef.current = data
  const sessionRef = useRef<Session | null>(null)
  sessionRef.current = session

  const local = useMemo(() => {
    const s = safeStorage()
    const mem = new Map<string, string>()
    return new LocalRepository(
      s ?? { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) },
    )
  }, [])
  const remote = useMemo(() => {
    const sb = getSupabase()
    return sb ? new SupabaseRepository(sb) : null
  }, [])
  const repo: Repository | null = session?.mode === 'demo' ? local : session?.mode === 'supabase' ? remote : null

  // 자정(KST)이 지나면 '오늘'을 갱신
  useEffect(() => {
    const id = window.setInterval(() => setToday(todayKst()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const loadSeq = useRef(0)
  const load = useCallback(
    async (s: Session) => {
      const r = s.mode === 'demo' ? local : remote
      if (!r) return
      // 데모↔실제 계정, 계정↔계정 전환 시 이전 불러오기 결과가 새 세션 화면에 섞이지 않게 한다
      const seq = ++loadSeq.current
      const stale = () => seq !== loadSeq.current
      setStatus('loading')
      setError(null)
      try {
        const cat = await r.loadCatalog()
        if (stale()) return
        setCatalog(cat)
        if (s.mode === 'demo' && !local.hasUser(DEMO_USER_ID)) {
          local.seedUser(DEMO_USER_ID, createDemoUserData(cat, todayKst()))
        }
        const ud = await r.loadUserData(s.userId)
        if (stale()) return
        if (s.mode === 'supabase' && ud.profile && ud.profile.id !== s.userId) throw new Error('세션과 다른 사용자의 데이터가 반환되었습니다. 다시 로그인해 주세요.')
        if (!ud.profile && s.mode === 'supabase') {
          // 트리거로 생성되지 않은 경우(마이그레이션 이전 가입자 등)를 대비
          throw new Error('프로필이 아직 생성되지 않았습니다. 잠시 후 다시 시도하거나 관리자에게 문의하세요.')
        }
        if (ud.profile) ud.profile.notification_settings = { ...DEFAULT_NOTIFICATION_SETTINGS, ...ud.profile.notification_settings }
        setData(ud)
        setStatus('ready')
      } catch (e) {
        if (stale()) return
        setError(errMsg(e))
        setStatus('error')
      }
    },
    [local, remote],
  )

  // 부팅: 저장된 모드/세션 복원
  useEffect(() => {
    const storage = safeStorage()
    const sb = getSupabase()
    if (storage?.getItem(MODE_KEY) === 'demo') {
      const s: Session = { mode: 'demo', userId: DEMO_USER_ID, email: null }
      setSession(s)
      void load(s)
      return
    }
    if (!sb) {
      setStatus('signed_out')
      return
    }
    let active = true
    sb.auth.getSession().then(({ data: d, error: e }) => {
      if (!active) return
      if (e || !d.session) {
        setStatus('signed_out')
        return
      }
      const s: Session = { mode: 'supabase', userId: d.session.user.id, email: d.session.user.email ?? null }
      setSession(s)
      void load(s)
    })
    const { data: sub } = sb.auth.onAuthStateChange((event, sess) => {
      if (event === 'SIGNED_IN' && sess) {
        // 데모 체험 중에는 브라우저에 남은 실제 로그인 세션이 있어도 전환하지 않는다 (데모/실제 데이터 분리)
        if (sessionRef.current?.mode === 'demo' || safeStorage()?.getItem(MODE_KEY) === 'demo') return
        const prev = sessionRef.current
        if (prev?.mode === 'supabase' && prev.userId === sess.user.id) return
        const s: Session = { mode: 'supabase', userId: sess.user.id, email: sess.user.email ?? null }
        sessionRef.current = s
        setSession(s)
        // onAuthStateChange 콜백 안에서 Supabase 호출을 바로 하면 교착될 수 있어 다음 틱으로 미룬다
        window.setTimeout(() => void load(s), 0)
      } else if (event === 'SIGNED_OUT') {
        if (sessionRef.current?.mode !== 'supabase') return
        sessionRef.current = null
        setSession(null)
        setData(EMPTY)
        setStatus((st) => (st === 'ready' || st === 'loading' ? 'signed_out' : st))
      }
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [load])

  /** 낙관적 변경 + 실패 시 롤백 */
  const mutate = useCallback(
    async (next: (d: UserData) => UserData, persist: (r: Repository) => Promise<void>, successMsg?: string): Promise<boolean> => {
      if (!repo) return false
      const prev = dataRef.current
      const updated = next(prev)
      dataRef.current = updated
      setData(updated)
      try {
        await persist(repo)
        if (successMsg) toast.success(successMsg)
        return true
      } catch (e) {
        dataRef.current = prev
        setData(prev)
        toast.error(errMsg(e))
        return false
      }
    },
    [repo, toast],
  )

  const pushNotifications = useCallback(
    async (drafts: NotificationDraft[]) => {
      const uid = session?.userId
      if (!repo || !uid || drafts.length === 0) return
      const existing = new Set(dataRef.current.notifications.map((n) => n.dedupe_key))
      const fresh = drafts.filter((d) => !d.dedupe_key || !existing.has(d.dedupe_key))
      if (fresh.length === 0) return
      const rows: AppNotification[] = fresh.map((d) => ({ ...d, id: uuid(), user_id: uid, is_read: false, created_at: new Date().toISOString() }))
      try {
        const added = await repo.addNotifications(uid, rows)
        if (added.length === 0) return
        setData((d) => ({ ...d, notifications: [...added, ...d.notifications.filter((n) => !added.some((a) => a.id === n.id))] }))
        const settings = dataRef.current.profile?.notification_settings
        if (settings?.browser) for (const n of added) void showBrowserNotification(n.title, n.message, n.link ?? '/notifications')
      } catch {
        /* 알림 저장 실패는 학습 흐름을 막지 않는다 */
      }
    },
    [repo, session?.userId],
  )

  const applyReschedule = useCallback(
    async (result: RescheduleResult) => {
      if (result.upserts.length === 0) return false
      const ok = await mutate(
        (d) => {
          const byId = new Map(d.tasks.map((t) => [t.id, t]))
          result.upserts.forEach((t) => byId.set(t.id, t))
          return { ...d, tasks: [...byId.values()], changes: [...result.changes, ...d.changes] }
        },
        async (r) => {
          // 계획별로 원자적 적용 (첫 계획에 변경 이력 포함)
          const byPlan = new Map<string, StudyTask[]>()
          result.upserts.forEach((t) => byPlan.set(t.plan_id, [...(byPlan.get(t.plan_id) ?? []), t]))
          for (const [planId, ups] of byPlan) {
            await r.applyTaskChanges({ upserts: ups, deletes: [], change: result.changes.find((c) => c.plan_id === planId) ?? null })
          }
        },
        `미완료 학습 ${result.placedMinutes}분을 재배분했어요.`,
      )
      if (ok && dataRef.current.profile?.notification_settings.scheduleChange) {
        const names = new Map(catalog.certifications.map((c) => [c.id, c.short_name || c.name]))
        const drafts = result.changes.map((c) => {
          const plan = dataRef.current.plans.find((p) => p.id === c.plan_id)
          const uc = dataRef.current.userCerts.find((u) => u.id === plan?.user_certification_id)
          return scheduleChangeNotification(c, names.get(uc?.certification_id ?? '') ?? '자격증')
        })
        void pushNotifications(drafts)
      }
      return ok
    },
    [mutate, catalog.certifications, pushNotifications],
  )

  // 알림 규칙 평가 + 자동 재조정 (데이터 준비 후, 5분마다)
  const autoRanRef = useRef<string>('')
  useEffect(() => {
    if (status !== 'ready' || !data.profile?.onboarded) return
    const run = () => {
      const d = dataRef.current
      if (!d.profile) return
      const now = new Date()
      const hhmm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(now)
      const drafts = evaluateNotificationRules({ today, nowHHmm: hhmm, settings: d.profile.notification_settings, tasks: d.tasks, userCerts: d.userCerts, certifications: catalog.certifications })
      void pushNotifications(drafts)
      if (d.profile.auto_reschedule && autoRanRef.current !== today) {
        autoRanRef.current = today
        const result = computeReschedule({ today, includeToday: false, plans: d.plans, tasks: d.tasks, globalDailyMinutes: d.profile.daily_study_minutes, restDates: d.profile.rest_dates, nowIso: now.toISOString() })
        if (result.upserts.length > 0) void applyReschedule(result)
      }
    }
    run()
    const id = window.setInterval(run, 5 * 60_000)
    return () => window.clearInterval(id)
  }, [status, data.profile?.onboarded, today, catalog.certifications, pushNotifications, applyReschedule])

  const store: AppStore = {
    status,
    error,
    session,
    catalog,
    data,
    today,
    repo,

    async startDemo() {
      safeStorage()?.setItem(MODE_KEY, 'demo')
      const s: Session = { mode: 'demo', userId: DEMO_USER_ID, email: null }
      sessionRef.current = s
      setData(EMPTY)
      setSession(s)
      await load(s)
    },
    async signInWithGoogle() {
      const sb = getSupabase()
      if (!sb) {
        toast.error('Google 로그인이 아직 설정되지 않았습니다. 데모 체험을 이용해 주세요.')
        return
      }
      safeStorage()?.removeItem(MODE_KEY)
      const { error: e } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      })
      if (e) toast.error(`로그인을 시작하지 못했습니다: ${errMsg(e)}`)
    },
    async signOut() {
      if (session?.mode === 'supabase') await getSupabase()?.auth.signOut()
      safeStorage()?.removeItem(MODE_KEY)
      loadSeq.current++
      sessionRef.current = null
      setSession(null)
      setData(EMPTY)
      setStatus('signed_out')
    },
    async reload() {
      if (session) await load(session)
    },
    async resetDemo() {
      local.resetAll()
      if (session?.mode === 'demo') await load(session)
      toast.success('데모 데이터를 처음 상태로 되돌렸어요.')
    },

    saveProfile(profile, jobRoleIds) {
      return mutate((d) => ({ ...d, profile, jobRoleIds }), (r) => r.saveProfile(profile, jobRoleIds), '저장했어요.')
    },

    async addToRoadmap(certificationId) {
      const uid = session?.userId
      if (!uid) return null
      const existing = dataRef.current.userCerts.find((u) => u.certification_id === certificationId)
      if (existing) {
        toast.info('이미 로드맵에 있는 자격증이에요.')
        return existing
      }
      const priority = Math.max(0, ...dataRef.current.userCerts.filter((u) => u.status !== 'acquired').map((u) => u.priority)) + 1
      const uc: UserCertification = { id: uuid(), user_id: uid, certification_id: certificationId, status: 'planned', priority, target_exam_date: null, acquired_at: null, created_at: new Date().toISOString() }
      const ok = await mutate((d) => ({ ...d, userCerts: [...d.userCerts, uc] }), (r) => r.upsertUserCerts([uc]), '로드맵에 추가했어요.')
      return ok ? uc : null
    },
    updateUserCerts(ucs) {
      return mutate(
        (d) => {
          const byId = new Map(d.userCerts.map((u) => [u.id, u]))
          ucs.forEach((u) => byId.set(u.id, u))
          return { ...d, userCerts: [...byId.values()].sort((a, b) => a.priority - b.priority) }
        },
        (r) => r.upsertUserCerts(ucs),
      )
    },
    removeUserCert(id) {
      return mutate(
        (d) => {
          const planIds = new Set(d.plans.filter((p) => p.user_certification_id === id).map((p) => p.id))
          return {
            ...d,
            userCerts: d.userCerts.filter((u) => u.id !== id),
            plans: d.plans.filter((p) => !planIds.has(p.id)),
            tasks: d.tasks.filter((t) => !planIds.has(t.plan_id)),
          }
        },
        (r) => r.deleteUserCert(id),
        '로드맵에서 삭제했어요.',
      )
    },

    async createPlan(p) {
      const uid = session?.userId
      if (!uid) return null
      const nowIso = new Date().toISOString()
      const plan: StudyPlan = {
        id: uuid(), user_id: uid, user_certification_id: p.userCert.id, start_date: p.startDate, target_date: p.targetDate,
        daily_minutes: p.dailyMinutes, study_weekdays: p.weekdays, level: p.level, status: 'active', created_at: nowIso,
      }
      const tasks = draftToTasks(p.draft, plan.id, uid, nowIso)
      const archive = dataRef.current.plans.filter((x) => x.user_certification_id === p.userCert.id && x.status === 'active').map((x) => x.id)
      const uc: UserCertification = { ...p.userCert, status: 'studying', target_exam_date: p.targetDate }
      const ok = await mutate(
        (d) => ({
          ...d,
          userCerts: d.userCerts.map((u) => (u.id === uc.id ? uc : u)),
          plans: [...d.plans.map((x) => (archive.includes(x.id) ? { ...x, status: 'archived' as const } : x)), plan],
          tasks: [...d.tasks.map((t) => (archive.includes(t.plan_id) && t.status === 'pending' ? { ...t, status: 'skipped' as const } : t)), ...tasks],
        }),
        async (r) => {
          await r.upsertUserCerts([uc])
          await r.createPlan(plan, tasks, archive)
        },
        '학습 계획을 저장했어요.',
      )
      return ok ? plan : null
    },

    updatePlan(plan) {
      return mutate((d) => ({ ...d, plans: d.plans.map((p) => (p.id === plan.id ? plan : p)) }), (r) => r.updatePlan(plan))
    },
    setTaskDone(task, done, actualMinutes) {
      const updated: StudyTask = done
        ? { ...task, status: 'done', completed_at: task.completed_at ?? new Date().toISOString(), actual_minutes: actualMinutes ?? task.actual_minutes ?? task.estimated_minutes }
        : { ...task, status: 'pending', completed_at: null, actual_minutes: null }
      return mutate((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === task.id ? updated : t)) }), (r) => r.updateTask(updated))
    },
    updateTask(task) {
      return mutate((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === task.id ? task : t)) }), (r) => r.updateTask(task), '저장했어요.')
    },
    applyReschedule,
    applyReplan(plan, result) {
      const del = new Set(result.deletes)
      return mutate(
        (d) => {
          const byId = new Map(d.tasks.filter((t) => !del.has(t.id)).map((t) => [t.id, t]))
          result.upserts.forEach((t) => byId.set(t.id, t))
          return {
            ...d,
            plans: d.plans.map((p) => (p.id === plan.id ? plan : p)),
            userCerts: d.userCerts.map((u) => (u.id === plan.user_certification_id ? { ...u, target_exam_date: plan.target_date } : u)),
            tasks: [...byId.values()],
            changes: [result.change, ...d.changes],
          }
        },
        async (r) => {
          await r.updatePlan(plan)
          const uc = dataRef.current.userCerts.find((u) => u.id === plan.user_certification_id)
          if (uc) await r.upsertUserCerts([uc])
          await r.applyTaskChanges({ upserts: result.upserts, deletes: result.deletes, change: result.change })
        },
        '학습 계획을 다시 계산했어요.',
      )
    },

    pushNotifications,
    async markRead(ids) {
      if (ids.length === 0) return
      await mutate((d) => ({ ...d, notifications: d.notifications.map((n) => (ids.includes(n.id) ? { ...n, is_read: true } : n)) }), (r) => r.markNotificationsRead(ids))
    },
    async deleteNotifications(ids) {
      await mutate((d) => ({ ...d, notifications: d.notifications.filter((n) => !ids.includes(n.id)) }), (r) => r.deleteNotifications(ids))
    },

    async deleteAllData() {
      if (!repo || !session) return false
      try {
        await repo.deleteAllUserData(session.userId)
        await load(session)
        toast.success('학습 데이터를 모두 삭제했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },
    async deleteAccount() {
      if (!repo || !session) return false
      try {
        await repo.deleteAccount(session.userId)
        safeStorage()?.removeItem(MODE_KEY)
        setSession(null)
        setData(EMPTY)
        setStatus('signed_out')
        toast.success('계정과 모든 데이터를 삭제했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },

    async saveCertification(cert, topics, roles) {
      if (!repo) return false
      try {
        await repo.saveCertification(cert, topics, roles)
        setCatalog(await repo.loadCatalog())
        toast.success('자격증 정보를 저장했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },
    async deleteCertification(id) {
      if (!repo) return false
      try {
        await repo.deleteCertification(id)
        setCatalog(await repo.loadCatalog())
        toast.success('삭제했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },
    async saveJobPosting(p) {
      if (!repo) return false
      try {
        await repo.saveJobPosting(p)
        setCatalog(await repo.loadCatalog())
        toast.success('채용 정보를 저장했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },
    async deleteJobPosting(id) {
      if (!repo) return false
      try {
        await repo.deleteJobPosting(id)
        setCatalog(await repo.loadCatalog())
        toast.success('삭제했어요.')
        return true
      } catch (e) {
        toast.error(errMsg(e))
        return false
      }
    },
  }

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function useApp(): AppStore {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp must be used within AppStoreProvider')
  return v
}

/** 자주 쓰는 파생 데이터 */
export function useDerived() {
  const { catalog, data } = useApp()
  return useMemo(() => {
    const certById = new Map(catalog.certifications.map((c) => [c.id, c]))
    const ucById = new Map(data.userCerts.map((u) => [u.id, u]))
    const activePlans = data.plans.filter((p) => p.status === 'active')
    const planByUc = new Map(activePlans.map((p) => [p.user_certification_id, p]))
    const planById = new Map(data.plans.map((p) => [p.id, p]))
    const certOfPlan = (planId: string) => {
      const plan = planById.get(planId)
      const uc = plan ? ucById.get(plan.user_certification_id) : undefined
      return uc ? certById.get(uc.certification_id) : undefined
    }
    const activeTasks = data.tasks.filter((t) => planById.get(t.plan_id)?.status === 'active')
    return { certById, ucById, activePlans, planByUc, planById, certOfPlan, activeTasks }
  }, [catalog, data])
}
