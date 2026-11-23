// 데모 모드 저장소 — 브라우저 localStorage 에 JSON 으로 저장한다 (새로고침해도 유지).
// Google 인증·Supabase 설정 없이 모든 핵심 학습 기능을 체험할 수 있다.
import { SEED_CATALOG } from '../data/catalog'
import type { AppNotification, Catalog, UserData } from '../domain/types'
import type { Repository, TaskChangeSet } from './types'

export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const USERS_KEY = 'certiplan.demo.users.v1'
const CATALOG_KEY = 'certiplan.demo.catalog.v1'

type Store = Record<string, UserData>

const emptyUser = (): UserData => ({ profile: null, jobRoleIds: [], userCerts: [], plans: [], tasks: [], changes: [], notifications: [] })
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

export class LocalRepository implements Repository {
  readonly mode = 'demo' as const
  private storage: KeyValueStorage
  constructor(storage: KeyValueStorage) {
    this.storage = storage
  }

  private read(): Store {
    try {
      return JSON.parse(this.storage.getItem(USERS_KEY) ?? '{}') as Store
    } catch {
      return {}
    }
  }
  private write(s: Store) {
    try {
      this.storage.setItem(USERS_KEY, JSON.stringify(s))
    } catch {
      throw new Error('브라우저 저장 공간에 저장하지 못했습니다. 저장 공간이 가득 찼거나 비공개 모드일 수 있습니다.')
    }
  }
  private update(userId: string, fn: (u: UserData) => void) {
    const s = this.read()
    const u = s[userId] ?? emptyUser()
    fn(u)
    s[userId] = u
    this.write(s)
  }
  private userIdOfPlan(planId: string): string | null {
    const s = this.read()
    for (const [uid, u] of Object.entries(s)) if (u.plans.some((p) => p.id === planId)) return uid
    return null
  }

  hasUser(userId: string): boolean {
    return !!this.read()[userId]
  }
  seedUser(userId: string, data: UserData) {
    const s = this.read()
    s[userId] = clone(data)
    this.write(s)
  }
  resetAll() {
    this.storage.removeItem(USERS_KEY)
    this.storage.removeItem(CATALOG_KEY)
  }

  async loadCatalog(): Promise<Catalog> {
    try {
      const raw = this.storage.getItem(CATALOG_KEY)
      if (raw) return JSON.parse(raw) as Catalog
    } catch {
      /* 손상된 데이터는 초기값으로 */
    }
    return clone(SEED_CATALOG)
  }
  private async writeCatalog(fn: (c: Catalog) => void) {
    const c = await this.loadCatalog()
    fn(c)
    this.storage.setItem(CATALOG_KEY, JSON.stringify(c))
  }

  async loadUserData(userId: string): Promise<UserData> {
    return clone(this.read()[userId] ?? emptyUser())
  }

  async saveProfile(profile: UserData['profile'] & object, jobRoleIds: string[]) {
    this.update(profile.id, (u) => {
      u.profile = clone(profile)
      u.jobRoleIds = [...new Set(jobRoleIds)]
    })
  }

  async upsertUserCerts(ucs: UserData['userCerts']) {
    if (ucs.length === 0) return
    this.update(ucs[0].user_id, (u) => {
      for (const uc of ucs) {
        if (u.userCerts.some((x) => x.certification_id === uc.certification_id && x.id !== uc.id)) {
          throw new Error('이미 로드맵에 추가된 자격증입니다.')
        }
        const i = u.userCerts.findIndex((x) => x.id === uc.id)
        if (i >= 0) u.userCerts[i] = clone(uc)
        else u.userCerts.push(clone(uc))
      }
    })
  }

  async deleteUserCert(id: string) {
    const s = this.read()
    for (const u of Object.values(s)) {
      if (!u.userCerts.some((x) => x.id === id)) continue
      const planIds = new Set(u.plans.filter((p) => p.user_certification_id === id).map((p) => p.id))
      u.userCerts = u.userCerts.filter((x) => x.id !== id)
      u.plans = u.plans.filter((p) => !planIds.has(p.id)) // ON DELETE CASCADE 와 동일
      u.tasks = u.tasks.filter((t) => !planIds.has(t.plan_id))
      u.changes = u.changes.filter((c) => !c.plan_id || !planIds.has(c.plan_id))
    }
    this.write(s)
  }

  async createPlan(plan: UserData['plans'][number], tasks: UserData['tasks'], archivePlanIds: string[]) {
    this.update(plan.user_id, (u) => {
      u.plans = u.plans.map((p) => (archivePlanIds.includes(p.id) ? { ...p, status: 'archived' } : p))
      // 보관된 계획의 대기 작업은 일정에서 제외 (기록은 유지)
      u.tasks = u.tasks.map((t) => (archivePlanIds.includes(t.plan_id) && t.status === 'pending' ? { ...t, status: 'skipped' } : t))
      u.plans.push(clone(plan))
      u.tasks.push(...clone(tasks))
    })
  }

  async updatePlan(plan: UserData['plans'][number]) {
    this.update(plan.user_id, (u) => {
      u.plans = u.plans.map((p) => (p.id === plan.id ? clone(plan) : p))
    })
  }

  async updateTask(task: UserData['tasks'][number]) {
    this.update(task.user_id, (u) => {
      const i = u.tasks.findIndex((t) => t.id === task.id)
      if (i < 0) throw new Error('학습 항목을 찾을 수 없습니다.')
      u.tasks[i] = clone(task)
    })
  }

  async applyTaskChanges(set: TaskChangeSet) {
    const planId = set.upserts[0]?.plan_id ?? set.change?.plan_id ?? null
    const uid = set.upserts[0]?.user_id ?? set.change?.user_id ?? (planId ? this.userIdOfPlan(planId) : null)
    if (!uid) return
    this.update(uid, (u) => {
      const del = new Set(set.deletes)
      u.tasks = u.tasks.filter((t) => !(del.has(t.id) && t.status === 'pending'))
      const byId = new Map(u.tasks.map((t, i) => [t.id, i]))
      for (const t of set.upserts) {
        const i = byId.get(t.id)
        if (i === undefined) u.tasks.push(clone(t))
        else if (u.tasks[i].status !== 'done' || t.status === 'done') u.tasks[i] = clone(t) // 완료 기록 보호
      }
      if (set.change) u.changes.unshift(clone(set.change))
    })
  }

  async addNotifications(userId: string, ns: AppNotification[]) {
    const added: AppNotification[] = []
    this.update(userId, (u) => {
      const keys = new Set(u.notifications.map((n) => n.dedupe_key).filter(Boolean))
      for (const n of ns) {
        if (n.dedupe_key && keys.has(n.dedupe_key)) continue
        if (n.dedupe_key) keys.add(n.dedupe_key)
        u.notifications.unshift(clone(n))
        added.push(n)
      }
      u.notifications = u.notifications.slice(0, 200)
    })
    return added
  }

  async markNotificationsRead(ids: string[]) {
    const s = this.read()
    for (const u of Object.values(s)) u.notifications = u.notifications.map((n) => (ids.includes(n.id) ? { ...n, is_read: true } : n))
    this.write(s)
  }

  async deleteNotifications(ids: string[]) {
    const s = this.read()
    for (const u of Object.values(s)) u.notifications = u.notifications.filter((n) => !ids.includes(n.id))
    this.write(s)
  }

  async savePushSubscription() {
    throw new Error('데모 모드에서는 푸시 구독을 서버에 저장하지 않습니다. 실서비스(Supabase) 연결 후 사용할 수 있습니다.')
  }
  async deletePushSubscriptions() {}

  async deleteAllUserData(userId: string) {
    this.update(userId, (u) => {
      const profile = u.profile ? { ...u.profile, onboarded: false } : null
      Object.assign(u, emptyUser(), { profile })
    })
  }

  async deleteAccount(userId: string) {
    const s = this.read()
    delete s[userId]
    this.write(s)
  }

  async saveCertification(cert: Catalog['certifications'][number], topics: Catalog['topics'], jobRoles: Catalog['certJobRoles']) {
    await this.writeCatalog((c) => {
      const i = c.certifications.findIndex((x) => x.id === cert.id)
      if (i >= 0) c.certifications[i] = clone(cert)
      else c.certifications.push(clone(cert))
      c.topics = [...c.topics.filter((t) => t.certification_id !== cert.id), ...clone(topics)]
      c.certJobRoles = [...c.certJobRoles.filter((m) => m.certification_id !== cert.id), ...clone(jobRoles)]
    })
  }
  async deleteCertification(id: string) {
    const s = this.read()
    if (Object.values(s).some((u) => u.userCerts.some((x) => x.certification_id === id))) {
      throw new Error('사용자 로드맵에서 사용 중인 자격증은 삭제할 수 없습니다. 대신 비활성화하세요.')
    }
    await this.writeCatalog((c) => {
      c.certifications = c.certifications.filter((x) => x.id !== id)
      c.topics = c.topics.filter((t) => t.certification_id !== id)
      c.certJobRoles = c.certJobRoles.filter((m) => m.certification_id !== id)
      c.relations = c.relations.filter((r) => r.certification_id !== id && r.related_id !== id)
    })
  }
  async saveJobPosting(p: Catalog['jobPostings'][number]) {
    await this.writeCatalog((c) => {
      const i = c.jobPostings.findIndex((x) => x.id === p.id)
      if (i >= 0) c.jobPostings[i] = clone(p)
      else c.jobPostings.unshift(clone(p))
    })
  }
  async deleteJobPosting(id: string) {
    await this.writeCatalog((c) => {
      c.jobPostings = c.jobPostings.filter((x) => x.id !== id)
    })
  }
}
