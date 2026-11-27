// 최초 가입 절차 — REQ-USR-003(필수 약관 동의), REQ-USR-004(전공·학년·보유 자격증), REQ-JOB-002(대표 희망 직무 1개),
// REQ-PLN-002(요일별 학습 가능 시간), REQ-PLN-003(학습 수준)
import { ArrowLeft, ArrowRight, Check, Star } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Logo } from '../components/Logo'
import { TermsChecklist, TERMS_VERSION } from '../components/Terms'
import { Button, Chip, Field, Input, ProgressBar } from '../components/ui'
import { WeekdayMinutesEditor } from '../components/WeekdayMinutesEditor'
import { DEFAULT_NOTIFICATION_SETTINGS } from '../data/demo'
import { MAJORS } from '../data/majors'
import { GRADE_OPTIONS, SKILL_OPTIONS } from '../data/options'
import { deriveFromWeekdayMinutes, validateWeekdayMinutes, weekdayMinutesOf } from '../domain/profile'
import type { Grade, Profile, SkillLevel, UserCertification } from '../domain/types'
import { todayKst } from '../lib/date'
import { uuid } from '../lib/id'
import { useApp } from '../store/AppStore'

const STEPS = ['약관 동의', '이름', '전공·학년', '희망 직무', '보유 자격증', '역량 수준', '공부 시간']

export default function Onboarding() {
  const { catalog, data, session, saveProfile, updateUserCerts } = useApp()
  const navigate = useNavigate()
  const p = data.profile
  const alreadyAgreed = !!p?.terms_agreed_at
  const [step, setStep] = useState(alreadyAgreed ? 1 : 0)
  const [terms, setTerms] = useState({ service: alreadyAgreed, privacy: alreadyAgreed })
  const [name, setName] = useState(p?.name ?? '')
  const [major, setMajor] = useState(p?.major ?? '')
  const [grade, setGrade] = useState<Grade | null>(p?.grade ?? null)
  const [primary, setPrimary] = useState<string | null>(p?.primary_job_role_id ?? data.jobRoleIds[0] ?? null)
  const [roles, setRoles] = useState<string[]>(data.jobRoleIds)
  const [held, setHeld] = useState<string[]>(data.userCerts.filter((u) => u.status === 'acquired').map((u) => u.certification_id))
  const [skill, setSkill] = useState<SkillLevel>(p?.skill_level ?? 'beginner')
  const [weekdayMinutes, setWeekdayMinutes] = useState<number[]>(p ? weekdayMinutesOf(p) : [0, 120, 120, 120, 120, 120, 0])
  const [saving, setSaving] = useState(false)

  const majorSuggestions = useMemo(() => (major ? MAJORS.filter((m) => m.includes(major) && m !== major).slice(0, 6) : MAJORS.slice(0, 8)), [major])
  const wmError = validateWeekdayMinutes(weekdayMinutes)
  const valid = [terms.service && terms.privacy, name.trim().length >= 1 && name.trim().length <= 20, major.trim().length > 0 && grade !== null, primary !== null, true, true, wmError === null]
  const toggle = <T,>(xs: T[], v: T) => (xs.includes(v) ? xs.filter((x) => x !== v) : [...xs, v])

  async function finish() {
    if (!session || saving) return // 중복 제출 방지
    setSaving(true)
    const derived = deriveFromWeekdayMinutes(weekdayMinutes)
    const interest = [...new Set([primary!, ...roles])]
    const profile: Profile = {
      id: session.userId,
      name: name.trim(),
      major: major.trim(),
      skill_level: skill,
      daily_study_minutes: derived.daily_study_minutes,
      study_weekdays: derived.study_weekdays,
      rest_dates: p?.rest_dates ?? [],
      role: p?.role ?? 'user',
      onboarded: true,
      auto_reschedule: p?.auto_reschedule ?? false,
      notification_settings: p?.notification_settings ?? { ...DEFAULT_NOTIFICATION_SETTINGS },
      created_at: p?.created_at ?? new Date().toISOString(),
      grade,
      primary_job_role_id: primary,
      weekday_minutes: weekdayMinutes,
      terms_agreed_at: p?.terms_agreed_at ?? new Date().toISOString(),
      terms_version: p?.terms_version ?? TERMS_VERSION,
    }
    const ok = await saveProfile(profile, interest)
    if (ok) {
      // 이미 등록된 자격증은 새로 만들지 않고 상태만 갱신 (중복 생성 방지)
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
          <span>{alreadyAgreed ? '프로필 설정' : '가입 절차'}</span>
        </div>
        <ProgressBar value={((step + 1) / STEPS.length) * 100} className="mt-2" />

        <div className="mt-6 rounded-3xl bg-white p-6 shadow-card ring-1 ring-slate-200/70">
          {step === 0 && <TermsChecklist value={terms} onChange={setTerms} />}
          {step === 1 && (
            <Field label="이름 또는 닉네임" htmlFor="name" hint="대시보드 환영 메시지에 표시돼요 (20자 이내)">
              <Input id="name" autoFocus value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="예: 김서티" />
            </Field>
          )}
          {step === 2 && (
            <div className="space-y-5">
              <Field label="전공" htmlFor="major" hint="목록에서 고르거나 직접 입력하세요. 추천의 전공 적합도에 사용돼요.">
                <Input id="major" autoFocus value={major} maxLength={60} onChange={(e) => setMajor(e.target.value)} placeholder="전공 검색 또는 입력" />
                <div className="mt-3 flex flex-wrap gap-2">
                  {majorSuggestions.map((m) => <Chip key={m} selected={false} onClick={() => setMajor(m)}>{m}</Chip>)}
                </div>
              </Field>
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-700">학년</p>
                <div className="flex flex-wrap gap-2">{GRADE_OPTIONS.map((g) => <Chip key={g.value} selected={grade === g.value} onClick={() => setGrade(g.value)}>{g.label}</Chip>)}</div>
              </div>
            </div>
          )}
          {step === 3 && (
            <div>
              <h2 className="text-sm font-semibold text-slate-700">대표 희망 직무 1개를 고르고, 함께 관심 있는 직무를 추가로 표시하세요</h2>
              <p className="mt-1 text-xs text-slate-500">★ = 대표 희망 직무(추천 우선순위 기준) · 체크 = 관심 직무(선택)</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {catalog.jobRoles.map((r) => {
                  const isPrimary = primary === r.id
                  const on = isPrimary || roles.includes(r.id)
                  return (
                    <div key={r.id} className={`flex items-start gap-2 rounded-xl p-3 ring-1 transition ${isPrimary ? 'bg-brand-50 ring-brand-500' : on ? 'bg-slate-50 ring-brand-200' : 'bg-white ring-slate-200'}`}>
                      <button type="button" aria-pressed={on} aria-label={`${r.name} 관심 직무`} disabled={isPrimary} onClick={() => setRoles(toggle(roles, r.id))} className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md ${on ? 'bg-brand-600 text-white' : 'ring-1 ring-slate-300'}`}>{on && <Check className="size-3.5" />}</button>
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setRoles(toggle(roles, r.id))}>
                        <span className="block text-sm font-semibold text-slate-800">{r.name}</span>
                        <span className="block text-xs text-slate-500">{r.description}</span>
                      </button>
                      <button type="button" aria-pressed={isPrimary} aria-label={`${r.name}을 대표 희망 직무로`} onClick={() => setPrimary(r.id)} className={`shrink-0 rounded-lg p-1 ${isPrimary ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'}`}><Star className="size-5" fill={isPrimary ? 'currentColor' : 'none'} /></button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          {step === 4 && (
            <div>
              <h2 className="text-sm font-semibold text-slate-700">현재 보유한 자격증 (복수 선택)</h2>
              <p className="mt-1 text-xs text-slate-500">없으면 다음으로 넘어가세요. 보유 자격은 추천에서 '취득'으로 구분되고 연계 자격 점수에 반영돼요.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {catalog.certifications.filter((c) => c.is_active).map((c) => (
                  <Chip key={c.id} selected={held.includes(c.id)} onClick={() => setHeld(toggle(held, c.id))}>{c.name}</Chip>
                ))}
              </div>
            </div>
          )}
          {step === 5 && (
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
          {step === 6 && (
            <div>
              <h2 className="mb-3 text-sm font-semibold text-slate-700">요일별 공부 가능 시간</h2>
              <WeekdayMinutesEditor value={weekdayMinutes} onChange={setWeekdayMinutes} />
              {wmError && <p className="mt-2 text-xs font-medium text-rose-600">{wmError}</p>}
            </div>
          )}

          <div className="mt-8 flex justify-between gap-2">
            <Button variant="ghost" onClick={() => setStep((x) => x - 1)} disabled={step === 0 || (alreadyAgreed && step === 1)}><ArrowLeft className="size-4" /> 이전</Button>
            {step < STEPS.length - 1 ? (
              <Button onClick={() => setStep((x) => x + 1)} disabled={!valid[step]}>{step === 0 ? '동의하고 계속' : '다음'} <ArrowRight className="size-4" /></Button>
            ) : (
              <Button onClick={finish} loading={saving} disabled={!valid.every(Boolean)}>완료하고 추천 받기 <Check className="size-4" /></Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
