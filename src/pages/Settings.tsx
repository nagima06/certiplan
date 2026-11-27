import { BellRing, LogOut, RotateCcw, Save, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert, Badge, Button, Card, Chip, Field, Input, Modal, PageHeader, SectionTitle, Select, Toggle } from '../components/ui'
import { useToast } from '../components/ui/Toast'
import { GRADE_OPTIONS, SKILL_OPTIONS } from '../data/options'
import { WeekdayMinutesEditor } from '../components/WeekdayMinutesEditor'
import { deriveFromWeekdayMinutes, validateWeekdayMinutes, weekdayMinutesOf } from '../domain/profile'
import { validateNotifyTime } from '../domain/notifications'
import { Link } from 'react-router-dom'
import { MAJORS } from '../data/majors'
import type { Grade, NotificationSettings, Profile, SkillLevel } from '../domain/types'
import { isPushConfigured } from '../lib/env'
import { notificationPermission, pushSupport, requestNotificationPermission, showBrowserNotification, subscribePush, unsubscribePush } from '../lib/push'
import { useApp } from '../store/AppStore'

export default function Settings() {
  const { data, catalog, session, repo, saveProfile, signOut, deleteAllData, deleteAccount, resetDemo } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const p = data.profile!
  const [form, setForm] = useState<Profile>({ ...p, weekday_minutes: weekdayMinutesOf(p) })
  const [roles, setRoles] = useState<string[]>(data.jobRoleIds)
  const [saving, setSaving] = useState(false)
  const [confirm, setConfirm] = useState<'data' | 'account' | null>(null)
  const [confirmText, setConfirmText] = useState('')
  const [perm, setPerm] = useState(notificationPermission())
  const [pushBusy, setPushBusy] = useState(false)
  const dirty = JSON.stringify(form) !== JSON.stringify({ ...p, weekday_minutes: weekdayMinutesOf(p) }) || roles.join() !== data.jobRoleIds.join()
  const wmError = validateWeekdayMinutes(form.weekday_minutes ?? [])
  const timeError = validateNotifyTime(form.notification_settings.studyStartTime)
  const valid = form.name.trim().length > 0 && form.name.length <= 20 && !wmError && !timeError && !!form.primary_job_role_id
  const ns = form.notification_settings
  const setNs = (patch: Partial<NotificationSettings>) => setForm((f) => ({ ...f, notification_settings: { ...f.notification_settings, ...patch } }))
  const support = pushSupport()

  async function save() {
    setSaving(true)
    const derived = deriveFromWeekdayMinutes(form.weekday_minutes!)
    await saveProfile({ ...form, ...derived, name: form.name.trim(), major: form.major.trim() }, [...new Set([form.primary_job_role_id!, ...roles])])
    setSaving(false)
  }

  async function enableBrowser(on: boolean) {
    if (!on) return setNs({ browser: false })
    const r = await requestNotificationPermission()
    setPerm(r)
    if (r === 'granted') {
      setNs({ browser: true })
      toast.success('브라우저 알림을 허용했어요. 저장을 눌러 적용하세요.')
    } else toast.error(r === 'unsupported' ? '이 브라우저는 알림을 지원하지 않아요.' : '브라우저 알림 권한이 거부되었어요. 브라우저 설정에서 허용해 주세요.')
  }

  async function enablePush() {
    if (!repo || !session) return
    setPushBusy(true)
    const r = await subscribePush()
    if (!r.ok || !r.subscription) toast.error(r.reason ?? '푸시 구독에 실패했어요.')
    else {
      try {
        await repo.savePushSubscription(session.userId, { ...r.subscription, userAgent: navigator.userAgent })
        toast.success('이 기기의 푸시 구독 정보를 서버에 저장했어요. 실제 발송은 서버 발송 함수 배포 후 이루어져요.')
      } catch (e) {
        await unsubscribePush()
        toast.error(e instanceof Error ? e.message : '구독 저장 실패')
      }
    }
    setPushBusy(false)
  }

  return (
    <div className="space-y-5">
      <PageHeader title="설정" action={<Button onClick={save} loading={saving} disabled={!dirty || !valid}><Save className="size-4" /> 저장</Button>} />

      <Card>
        <SectionTitle title="프로필" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="이름 또는 닉네임" htmlFor="s-name" error={form.name.trim() ? undefined : '이름을 입력하세요'}><Input id="s-name" maxLength={20} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="전공" htmlFor="s-major">
            <Input id="s-major" list="majors" maxLength={60} value={form.major} onChange={(e) => setForm({ ...form, major: e.target.value })} />
            <datalist id="majors">{MAJORS.map((m) => <option key={m} value={m} />)}</datalist>
          </Field>
          <Field label="학년" htmlFor="s-grade">
            <Select id="s-grade" value={form.grade ?? ''} onChange={(e) => setForm({ ...form, grade: (e.target.value || null) as Grade | null })}><option value="">선택 안 함</option>{GRADE_OPTIONS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}</Select>
          </Field>
          <Field label="역량 수준" htmlFor="s-skill">
            <Select id="s-skill" value={form.skill_level} onChange={(e) => setForm({ ...form, skill_level: e.target.value as SkillLevel })}>{SKILL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label} — {o.desc}</option>)}</Select>
          </Field>
        </div>
      </Card>

      <Card>
        <SectionTitle title="희망 직무" sub="대표 희망 직무 1개가 추천 우선순위 기준이 되고, 관심 직무는 보조로 반영돼요" />
        <Field label="대표 희망 직무 (1개)" htmlFor="s-primary">
          <Select id="s-primary" value={form.primary_job_role_id ?? ''} onChange={(e) => setForm({ ...form, primary_job_role_id: e.target.value || null })}>
            <option value="" disabled>선택하세요</option>
            {catalog.jobRoles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </Field>
        <p className="mt-4 mb-2 text-sm font-semibold text-slate-700">함께 관심 있는 직무 (선택)</p>
        <div className="flex flex-wrap gap-2">{catalog.jobRoles.filter((r) => r.id !== form.primary_job_role_id).map((r) => <Chip key={r.id} selected={roles.includes(r.id)} onClick={() => setRoles((xs) => (xs.includes(r.id) ? xs.filter((x) => x !== r.id) : [...xs, r.id]))}>{r.name}</Chip>)}</div>
      </Card>

      <Card>
        <SectionTitle title="요일별 학습 가능 시간" sub="새로 만드는 계획과 재배분에 적용돼요. 기존 계획은 계획 상세에서 ‘재계산’하세요." />
        <WeekdayMinutesEditor value={form.weekday_minutes ?? [0, 0, 0, 0, 0, 0, 0]} onChange={(v) => setForm({ ...form, weekday_minutes: v })} />
        {wmError && <p className="mt-2 text-xs font-medium text-rose-600">{wmError}</p>}
        <p className="mt-3 text-xs text-slate-500">특정 날짜 휴식일은 캘린더에서 지정할 수 있어요. 현재 휴식일 {form.rest_dates.length}일.</p>
        <div className="mt-3 border-t border-slate-100 pt-2">
          <Toggle checked={form.auto_reschedule} onChange={(v) => setForm({ ...form, auto_reschedule: v })} label="미완료 학습 자동 재조정" description="앱을 열 때 지난 미완료 학습을 남은 일정에 자동으로 재배분하고 알림으로 알려 드려요." />
        </div>
      </Card>

      <Card>
        <div id="notifications" />
        <SectionTitle title="알림" />
        <Toggle checked={ns.inApp} onChange={(v) => setNs({ inApp: v })} label="앱 내 알림 센터" description="아래 알림을 알림 센터에 기록해요" />
        <div className="flex items-center justify-between gap-3 py-2">
          <label htmlFor="s-time" className="text-sm font-medium text-slate-800">학습 시작 알림 시각</label>
          <Input id="s-time" type="time" min="08:00" max="22:00" step={600} value={ns.studyStartTime} onChange={(e) => setNs({ studyStartTime: e.target.value || '19:00' })} className="!w-32" />
        </div>
        {timeError && <p className="text-xs font-medium text-rose-600">{timeError}</p>}
        <p className="text-xs text-slate-500">알림 시각은 08:00~22:00 사이에서 고를 수 있어요. 일일 학습·미완료 알림은 각각 하루 최대 1회예요.</p>
        <Toggle checked={ns.overdue} onChange={(v) => setNs({ overdue: v })} label="미완료 학습 알림" />
        <Toggle checked={ns.examReminders} onChange={(v) => setNs({ examReminders: v })} label="시험·접수 일정 알림" description="시험 D-7·D-3·D-1, 원서 접수 시작 D-3·D-1·당일 (확인된 접수 일정만)" />
        <Toggle checked={ns.scheduleChange} onChange={(v) => setNs({ scheduleChange: v })} label="학습 일정 변경 알림" />
        <div className="mt-2 border-t border-slate-100 pt-2">
          <Toggle checked={ns.browser && perm === 'granted'} onChange={enableBrowser} label="브라우저 알림" description={perm === 'unsupported' ? '이 브라우저는 알림을 지원하지 않아요' : perm === 'denied' ? '권한이 거부됨 — 브라우저 사이트 설정에서 허용하세요' : '앱이 열려 있을 때 기기 알림으로도 표시해요'} />
          {perm === 'granted' && <Button size="sm" variant="outline" onClick={async () => { const ok = await showBrowserNotification('CertiPlan 테스트 알림', '브라우저 알림이 정상적으로 동작해요.', '/notifications'); if (!ok) toast.error('알림을 표시하지 못했어요.') }}><BellRing className="size-3.5" /> 테스트 알림 보내기</Button>}
        </div>
        <div className="mt-4 rounded-xl bg-slate-50 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-800">푸시 알림 (Web Push · 앱이 닫혀 있어도 수신)</p>
            <Badge tone={isPushConfigured ? 'green' : 'slate'}>{isPushConfigured ? '서버 설정됨' : '미설정'}</Badge>
          </div>
          {!isPushConfigured ? (
            <p className="mt-1 text-xs text-slate-500">VAPID 키·Supabase·발송 함수(send-push)가 설정되지 않아 푸시는 발송되지 않아요. 현재는 앱 내 알림과 브라우저 알림만 동작합니다.</p>
          ) : (
            <>
              <p className="mt-1 text-xs text-slate-500">HTTPS 필요 · iPhone은 홈 화면에 추가한 앱(iOS 16.4+)에서만 지원 {support.standaloneNeeded && '· 지금은 Safari 브라우저 상태예요'}</p>
              <Button size="sm" className="mt-2" onClick={enablePush} loading={pushBusy}>이 기기에서 푸시 받기</Button>
            </>
          )}
        </div>
      </Card>

      <Card>
        <SectionTitle title="계정" sub={session?.mode === 'demo' ? '데모 모드: 데이터는 이 브라우저에만 저장돼요' : session?.email ?? undefined} />
        <p className="mb-3 text-xs text-slate-500">문의나 오류 제보는 <Link to="/support" className="font-semibold text-brand-600">문의·오류 제보</Link>에서 보낼 수 있어요. 회원 탈퇴 시 보관 정책: 계정·프로필·학습 기록·문의를 즉시 영구 삭제합니다(별도 보관 기간 없음).</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={async () => { await signOut(); navigate('/') }}><LogOut className="size-4" /> {session?.mode === 'demo' ? '데모 종료' : '로그아웃'}</Button>
          {session?.mode === 'demo' && <Button variant="outline" onClick={() => void resetDemo()}><RotateCcw className="size-4" /> 데모 데이터 초기화</Button>}
          <Button variant="outline" className="text-rose-600" onClick={() => { setConfirm('data'); setConfirmText('') }}><Trash2 className="size-4" /> 학습 데이터 삭제</Button>
          <Button variant="danger" onClick={() => { setConfirm('account'); setConfirmText('') }}><Trash2 className="size-4" /> 계정 삭제</Button>
        </div>
      </Card>

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === 'account' ? '계정을 삭제할까요?' : '학습 데이터를 삭제할까요?'}
        footer={<>
          <Button variant="ghost" onClick={() => setConfirm(null)}>취소</Button>
          <Button variant="danger" disabled={confirmText !== '삭제'} onClick={async () => {
            if (confirm === 'account') { if (await deleteAccount()) navigate('/') }
            else if (await deleteAllData()) { setConfirm(null); navigate('/onboarding') }
          }}>영구 삭제</Button>
        </>}
      >
        <Alert tone="rose">{confirm === 'account' ? '계정과 프로필, 로드맵, 학습 계획·기록, 알림이 모두 영구 삭제되며 복구할 수 없어요.' : '로드맵, 학습 계획·기록, 변경 이력, 알림을 삭제해요. 계정과 기본 프로필은 남고 온보딩을 다시 진행합니다.'}</Alert>
        <Field label="확인을 위해 ‘삭제’를 입력하세요" htmlFor="confirm"><Input id="confirm" className="mt-3" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} /></Field>
      </Modal>
    </div>
  )
}
