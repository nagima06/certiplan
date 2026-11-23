import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Logo } from '../components/Logo'
import { Button, Chip, Field, Input, ProgressBar } from '../components/ui'
import { MAJORS } from '../data/majors'
import { DEFAULT_NOTIFICATION_SETTINGS } from '../data/demo'
import { DAILY_OPTIONS, SKILL_OPTIONS } from '../data/options'
import type { Profile, SkillLevel, UserCertification, Weekday } from '../domain/types'
import { WEEKDAY_LABELS, todayKst } from '../lib/date'
import { uuid } from '../lib/id'
import { useApp } from '../store/AppStore'

const STEPS = ['이름', '전공', '관심 직무', '보유 자격증', '역량 수준', '공부 시간']

export default function Onboarding() {
  const { catalog, data, session, saveProfile, updateUserCerts } = useApp()
  const navigate = useNavigate()
  const p = data.profile
  const [step, setStep] = useState(0)
  const [name, setName] = useState(p?.name ?? '')
  const [major, setMajor] = useState(p?.major ?? '')
  const [roles, setRoles] = useState<string[]>(data.jobRoleIds)
  const [held, setHeld] = useState<string[]>(data.userCerts.filter((u) => u.status === 'acquired').map((u) => u.certification_id))
  const [skill, setSkill] = useState<SkillLevel>(p?.skill_level ?? 'beginner')
  const [daily, setDaily] = useState(p?.daily_study_minutes ?? 120)
  const [weekdays, setWeekdays] = useState<Weekday[]>(p?.study_weekdays ?? [1, 2, 3, 4, 5])
  const [saving, setSaving] = useState(false)

  const majorSuggestions = useMemo(() => (major ? MAJORS.filter((m) => m.includes(major) && m !== major).slice(0, 6) : MAJORS.slice(0, 8)), [major])
  const valid = [name.trim().length >= 1 && name.trim().length <= 20, major.trim().length > 0, roles.length > 0, true, true, daily >= 15 && weekdays.length > 0]
  const toggle = <T,>(xs: T[], v: T) => (xs.includes(v) ? xs.filter((x) => x !== v) : [...xs, v])

  async function finish() {
    if (!session) return
    setSaving(true)
    const profile: Profile = {
      id: session.userId,
      name: name.trim(),
      major: major.trim(),
      skill_level: skill,
      daily_study_minutes: daily,
      study_weekdays: [...weekdays].sort(),
      rest_dates: p?.rest_dates ?? [],
      role: p?.role ?? 'user',
      onboarded: true,
      auto_reschedule: p?.auto_reschedule ?? false,
      notification_settings: p?.notification_settings ?? { ...DEFAULT_NOTIFICATION_SETTINGS },
      created_at: p?.created_at ?? new Date().toISOString(),
    }
    const ok = await saveProfile(profile, roles)
    if (ok) {
      const existing = new Map(data.userCerts.map((u) => [u.certification_id, u]))
      const acquired: UserCertification[] = held.map((cid, i) => {
        const ex = existing.get(cid)
        return ex
          ? { ...ex, status: 'acquired', acquired_at: ex.acquired_at ?? todayKst() }
          : { id: uuid(), user_id: session.userId, certification_id: cid, status: 'acquired', priority: 90 + i, target_exam_date: null, acquired_at: todayKst(), created_at: new Date().toISOString() }
      })
      if (acquired.length) await updateUserCerts(acquired)
      navigate('/recommend', { replace: true })
    }
    setSaving(false)
  }

  return (
    <div className="min-h-dvh bg-slate-50">
      <div className="mx-auto max-w-xl px-5 py-6">
        <Logo />
        <div className="mt-6 flex items-center justify-between text-xs font-medium text-slate-500">
          <span>{step + 1} / {STEPS.length} · {STEPS[step]}</span>
          <span>프로필 설정</span>
        </div>
        <ProgressBar value={((step + 1) / STEPS.length) * 100} className="mt-2" />

        <div className="mt-6 rounded-3xl bg-white p-6 shadow-card ring-1 ring-slate-200/70">
          {step === 0 && (
            <Field label="이름 또는 닉네임" htmlFor="name" hint="대시보드 환영 메시지에 표시돼요 (20자 이내)">
              <Input id="name" autoFocus value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="예: 김서티" />
            </Field>
          )}
          {step === 1 && (
            <Field label="전공" htmlFor="major" hint="목록에서 고르거나 직접 입력하세요. 추천의 전공 적합도에 사용돼요.">
              <Input id="major" autoFocus value={major} maxLength={60} onChange={(e) => setMajor(e.target.value)} placeholder="전공 검색 또는 입력" />
              <div className="mt-3 flex flex-wrap gap-2">
                {majorSuggestions.map((m) => <Chip key={m} selected={false} onClick={() => setMajor(m)}>{m}</Chip>)}
              </div>
            </Field>
          )}
          {step === 2 && (
            <div>
              <h2 className="text-sm font-semibold text-slate-700">관심 ICT 직무 (복수 선택)</h2>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {catalog.jobRoles.map((r) => {
                  const on = roles.includes(r.id)
                  return (
                    <button key={r.id} type="button" aria-pressed={on} onClick={() => setRoles(toggle(roles, r.id))} className={`flex items-start gap-2 rounded-xl p-3 text-left ring-1 transition ${on ? 'bg-brand-50 ring-brand-400' : 'bg-white ring-slate-200 hover:bg-slate-50'}`}>
                      <span className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md ${on ? 'bg-brand-600 text-white' : 'ring-1 ring-slate-300'}`}>{on && <Check className="size-3.5" />}</span>
                      <span><span className="block text-sm font-semibold text-slate-800">{r.name}</span><span className="block text-xs text-slate-500">{r.description}</span></span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          {step === 3 && (
            <div>
              <h2 className="text-sm font-semibold text-slate-700">현재 보유한 자격증</h2>
              <p className="mt-1 text-xs text-slate-500">없으면 다음으로 넘어가세요. 보유 자격은 추천에서 제외되고 연계 자격 점수에 반영돼요.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {catalog.certifications.filter((c) => c.is_active).map((c) => (
                  <Chip key={c.id} selected={held.includes(c.id)} onClick={() => setHeld(toggle(held, c.id))}>{c.name}</Chip>
                ))}
              </div>
            </div>
          )}
          {step === 4 && (
            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-slate-700">자기평가 역량 수준</h2>
              {SKILL_OPTIONS.map((o) => (
                <button key={o.value} type="button" aria-pressed={skill === o.value} onClick={() => setSkill(o.value)} className={`block w-full rounded-xl p-4 text-left ring-1 ${skill === o.value ? 'bg-brand-50 ring-brand-400' : 'ring-slate-200 hover:bg-slate-50'}`}>
                  <span className="font-semibold text-slate-800">{o.label}</span>
                  <span className="mt-0.5 block text-sm text-slate-500">{o.desc}</span>
                </button>
              ))}
            </div>
          )}
          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-700">하루 평균 공부 가능 시간</h2>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {DAILY_OPTIONS.map((m) => <Chip key={m} selected={daily === m} onClick={() => setDaily(m)}>{m < 60 ? `${m}분` : `${m / 60}시간`}</Chip>)}
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Input type="number" min={15} max={960} step={5} value={daily} onChange={(e) => setDaily(Number(e.target.value))} className="w-28" aria-label="하루 공부 시간(분)" />
                  <span className="text-sm text-slate-500">분 (직접 입력)</span>
                </div>
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-700">공부 가능한 요일</h2>
                <div className="mt-3 flex gap-1.5">
                  {WEEKDAY_LABELS.map((l, i) => (
                    <Chip key={l} selected={weekdays.includes(i as Weekday)} onClick={() => setWeekdays(toggle(weekdays, i as Weekday))}>{l}</Chip>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="mt-8 flex justify-between gap-2">
            <Button variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={step === 0}><ArrowLeft className="size-4" /> 이전</Button>
            {step < STEPS.length - 1 ? (
              <Button onClick={() => setStep((s) => s + 1)} disabled={!valid[step]}>다음 <ArrowRight className="size-4" /></Button>
            ) : (
              <Button onClick={finish} loading={saving} disabled={!valid.every(Boolean)}>완료하고 추천 받기 <Check className="size-4" /></Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
