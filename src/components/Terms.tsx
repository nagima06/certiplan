/* eslint-disable react-refresh/only-export-components */
// 필수 약관 동의 — REQ-USR-003 (최초 가입 시 1회, 동일 Google 계정은 프로필 1개)
import { Check, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../store/AppStore'
import { Logo } from './Logo'
import { Button } from './ui'

export const TERMS_VERSION = '2026-11'

export const SERVICE_TERMS = [
  'CertiPlan은 ICT 자격증 추천과 학습 일정 관리를 돕는 학습 보조 서비스입니다.',
  '자격증 시험 일정·응시 자격 등은 공식 기관 정보를 대신하지 않으며, 접수 전 공식 홈페이지 확인이 필요합니다.',
  '채용·기업 정보 중 "샘플" 표시 항목은 실제 정보가 아닙니다.',
  '다른 사용자의 정보에 접근하거나 서비스를 방해하는 행위를 금지합니다.',
]
export const PRIVACY_TERMS = [
  '수집 항목: Google 계정 식별자·이메일·이름(로그인 시 Google 제공), 닉네임, 전공, 학년, 관심 직무, 보유 자격증, 학습 계획·기록, 문의 내용',
  '이용 목적: 자격증 추천, 학습 계획 생성·관리, 알림 발송, 문의 처리',
  '보관 기간: 회원 탈퇴 시 계정과 모든 학습 기록·문의를 즉시 삭제합니다.',
  'Google 계정 비밀번호는 저장하지 않습니다.',
]

export function TermsChecklist({ value, onChange }: { value: { service: boolean; privacy: boolean }; onChange: (v: { service: boolean; privacy: boolean }) => void }) {
  const all = value.service && value.privacy
  return (
    <div className="space-y-3">
      <h2 className="text-base font-bold text-slate-900">서비스 이용을 위해 약관에 동의해 주세요</h2>
      <button type="button" onClick={() => onChange({ service: !all, privacy: !all })} className={`flex w-full items-center gap-3 rounded-xl p-3 text-left ring-1 ${all ? 'bg-brand-50 ring-brand-400' : 'ring-slate-200'}`}>
        <Box on={all} /> <span className="font-semibold text-slate-800">전체 동의</span>
      </button>
      <TermRow label="[필수] 서비스 이용약관" items={SERVICE_TERMS} on={value.service} toggle={() => onChange({ ...value, service: !value.service })} />
      <TermRow label="[필수] 개인정보 수집·이용 동의" items={PRIVACY_TERMS} on={value.privacy} toggle={() => onChange({ ...value, privacy: !value.privacy })} />
      <p className="text-xs text-slate-500">약관 버전 {TERMS_VERSION} · 동의 시각은 서버에 기록돼요. 필수 항목에 동의하지 않으면 가입할 수 없어요.</p>
    </div>
  )
}

function Box({ on }: { on: boolean }) {
  return <span className={`flex size-5 shrink-0 items-center justify-center rounded-md ${on ? 'bg-brand-600 text-white' : 'ring-1 ring-slate-300'}`}>{on && <Check className="size-3.5" />}</span>
}

function TermRow({ label, items, on, toggle }: { label: string; items: string[]; on: boolean; toggle: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-xl ring-1 ring-slate-200">
      <div className="flex items-center gap-3 p-3">
        <button type="button" role="checkbox" aria-checked={on} aria-label={label} onClick={toggle} className="flex items-center gap-3 text-left">
          <Box on={on} /> <span className="text-sm text-slate-800">{label}</span>
        </button>
        <button type="button" onClick={() => setOpen((o) => !o)} className="ml-auto rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-expanded={open} aria-label={`${label} 내용 보기`}><ChevronDown className={`size-4 transition ${open ? 'rotate-180' : ''}`} /></button>
      </div>
      {open && <ul className="list-disc space-y-1 border-t border-slate-100 py-3 pr-3 pl-10 text-xs text-slate-600">{items.map((i) => <li key={i}>{i}</li>)}</ul>}
    </div>
  )
}

/** 약관 동의 이전에 가입한 기존 사용자에게 1회 재동의를 받는 화면 */
export function TermsGate() {
  const { data, saveProfile, signOut } = useApp()
  const navigate = useNavigate()
  const [v, setV] = useState({ service: false, privacy: false })
  const [busy, setBusy] = useState(false)
  return (
    <div className="min-h-dvh bg-slate-50">
      <div className="mx-auto max-w-xl px-5 py-6">
        <Logo />
        <div className="mt-6 rounded-3xl bg-white p-6 shadow-card ring-1 ring-slate-200/70">
          <TermsChecklist value={v} onChange={setV} />
          <div className="mt-6 flex justify-between gap-2">
            <Button variant="ghost" onClick={async () => { await signOut(); navigate('/') }}>동의하지 않고 나가기</Button>
            <Button loading={busy} disabled={!v.service || !v.privacy} onClick={async () => {
              if (!data.profile) return
              setBusy(true)
              await saveProfile({ ...data.profile, terms_agreed_at: new Date().toISOString(), terms_version: TERMS_VERSION }, data.jobRoleIds)
              setBusy(false)
            }}>동의하고 계속</Button>
          </div>
        </div>
      </div>
    </div>
  )
}
