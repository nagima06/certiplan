// 관리자 화면 확장
// REQ-DAT-006 직무 기초 데이터 수정 · REQ-JOB-004 기업 정보·관련 직무 관리
// REQ-NTF-005 / REQ-EXT-002 원서 접수 일정(검증 후 반영) · REQ-QLT-008 문의 처리
// 서버(RLS)가 관리자 여부를 다시 검증한다. 수정 내역은 DB 트리거가 catalog_change_log 에 기록한다.
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Alert, Badge, Button, Card, Chip, EmptyState, Field, Input, Modal, Select } from '../components/ui'
import { INQUIRY_CATEGORY_LABEL, INQUIRY_STATUS_LABEL } from '../data/options'
import type { Company, CompanyJobRole, ExamSchedule, Inquiry, InquiryStatus, JobRole, VerificationStatus } from '../domain/types'
import { formatKoreanDate, isValidDate, todayKst, toKstDate } from '../lib/date'
import { uuid } from '../lib/id'
import { useApp } from '../store/AppStore'

const split = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)
const isUrl = (u: string | null) => !u || /^https?:\/\//.test(u)

// ───────── 직무 ─────────
export function AdminJobRoles() {
  const { catalog, saveJobRole } = useApp()
  const [edit, setEdit] = useState<JobRole | 'new' | null>(null)
  return (
    <>
      <Button className="mb-3" onClick={() => setEdit('new')}><Plus className="size-4" /> 직무 추가</Button>
      <ul className="space-y-2">
        {catalog.jobRoles.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-white p-3.5 ring-1 ring-slate-200">
            <div className="min-w-0"><p className="font-semibold text-slate-800">{r.name}</p><p className="truncate text-xs text-slate-500">주요 역량 {r.required_skills.length}개 · {r.required_skills.join(', ')}</p></div>
            <Button size="sm" variant="outline" onClick={() => setEdit(r)}><Pencil className="size-3.5" /> 수정</Button>
          </li>
        ))}
      </ul>
      {edit && <JobRoleEditor role={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSave={saveJobRole} />}
    </>
  )
}

function JobRoleEditor({ role, onClose, onSave }: { role: JobRole | null; onClose: () => void; onSave: (r: JobRole) => Promise<boolean> }) {
  const { catalog } = useApp()
  const [r, setR] = useState<JobRole>(role ?? { id: '', name: '', description: '', required_skills: [], sort_order: catalog.jobRoles.length + 1 })
  const [skills, setSkills] = useState(r.required_skills.join(', '))
  const [busy, setBusy] = useState(false)
  const errs: string[] = []
  if (!/^[a-z0-9_]{2,40}$/.test(r.id)) errs.push('ID는 영문 소문자·숫자·_ 2~40자')
  if (!role && catalog.jobRoles.some((x) => x.id === r.id)) errs.push('이미 있는 ID')
  if (!r.name.trim()) errs.push('직무명 필수')
  if (split(skills).length < 3) errs.push('주요 역량 3개 이상 (REQ-JOB-003)')
  return (
    <Modal open onClose={onClose} title={role ? '직무 수정' : '직무 추가'} footer={<><Button variant="ghost" onClick={onClose}>취소</Button><Button loading={busy} disabled={errs.length > 0} onClick={async () => { setBusy(true); if (await onSave({ ...r, name: r.name.trim(), required_skills: split(skills) })) onClose(); setBusy(false) }}>저장</Button></>}>
      <div className="space-y-3">
        <Field label="ID" htmlFor="jr-id"><Input id="jr-id" value={r.id} disabled={!!role} onChange={(e) => setR({ ...r, id: e.target.value })} /></Field>
        <Field label="직무명" htmlFor="jr-name"><Input id="jr-name" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} /></Field>
        <Field label="설명" htmlFor="jr-desc"><Input id="jr-desc" value={r.description} onChange={(e) => setR({ ...r, description: e.target.value })} /></Field>
        <Field label="주요 역량 (쉼표 구분, 3개 이상)" htmlFor="jr-sk"><Input id="jr-sk" value={skills} onChange={(e) => setSkills(e.target.value)} /></Field>
        {errs.length > 0 && <Alert tone="rose">{errs.join(' · ')}</Alert>}
      </div>
    </Modal>
  )
}

// ───────── 기업 ─────────
export function AdminCompanies() {
  const { catalog, deleteCompany } = useApp()
  const [edit, setEdit] = useState<Company | 'new' | null>(null)
  const [confirm, setConfirm] = useState<Company | null>(null)
  return (
    <>
      <Button className="mb-3" onClick={() => setEdit('new')}><Plus className="size-4" /> 기업 추가</Button>
      <ul className="space-y-2">
        {catalog.companies.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 rounded-xl bg-white p-3.5 ring-1 ring-slate-200">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5"><span className="font-semibold text-slate-800">{c.name}</span><Badge tone={c.verification_status === 'verified' ? 'green' : c.verification_status === 'sample' ? 'amber' : 'slate'}>{{ sample: '샘플', unverified: '미확인', verified: '확인됨' }[c.verification_status]}</Badge></div>
              <p className="text-xs text-slate-500">관련 직무 {catalog.companyJobRoles.filter((m) => m.company_id === c.id).length}개 · 출처 {c.source_name ?? '없음'}</p>
            </div>
            <div className="flex shrink-0 gap-1">
              <Button size="sm" variant="outline" onClick={() => setEdit(c)}><Pencil className="size-3.5" /> 수정</Button>
              <Button size="sm" variant="ghost" className="text-rose-600" aria-label={`${c.name} 삭제`} onClick={() => setConfirm(c)}><Trash2 className="size-3.5" /></Button>
            </div>
          </li>
        ))}
      </ul>
      {edit && <CompanyEditor company={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="기업 정보 삭제" footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>취소</Button><Button variant="danger" onClick={async () => { if (confirm && (await deleteCompany(confirm.id))) setConfirm(null) }}>삭제</Button></>}>
        <p className="text-sm text-slate-600"><b>{confirm?.name}</b>을(를) 삭제합니다. 연결된 채용 공고는 남고 기업 연결만 해제돼요. 변경 이력은 보존됩니다.</p>
      </Modal>
    </>
  )
}

function CompanyEditor({ company, onClose }: { company: Company | null; onClose: () => void }) {
  const { catalog, saveCompany } = useApp()
  const [c, setC] = useState<Company>(company ?? { id: uuid(), name: '', industry: '', description: '', homepage_url: null, source_name: null, source_url: null, verification_status: 'unverified', verified_at: null })
  const [roles, setRoles] = useState<Record<string, string>>(Object.fromEntries(catalog.companyJobRoles.filter((m) => m.company_id === c.id).map((m) => [m.job_role_id, m.required_skills.join(', ')])))
  const [busy, setBusy] = useState(false)
  const errs: string[] = []
  if (!c.name.trim()) errs.push('기업명 필수')
  if (catalog.companies.some((x) => x.name === c.name.trim() && x.id !== c.id)) errs.push('같은 이름의 기업이 있어요')
  if (!isUrl(c.homepage_url) || !isUrl(c.source_url)) errs.push('링크는 http(s)://로 시작')
  if (c.verification_status === 'verified' && (!c.source_name || !c.verified_at)) errs.push('출처 확인됨은 출처명과 확인일이 필요')
  if (Object.keys(roles).length === 0) errs.push('관련 직무를 1개 이상 선택')
  const save = async () => {
    setBusy(true)
    const cr: CompanyJobRole[] = Object.entries(roles).map(([job_role_id, sk]) => ({ company_id: c.id, job_role_id, required_skills: split(sk) }))
    if (await saveCompany({ ...c, name: c.name.trim(), homepage_url: c.homepage_url || null, source_url: c.source_url || null, source_name: c.source_name?.trim() || null }, cr)) onClose()
    setBusy(false)
  }
  return (
    <Modal open onClose={onClose} title={company ? '기업 정보 수정' : '기업 추가'} wide footer={<><Button variant="ghost" onClick={onClose}>취소</Button><Button loading={busy} disabled={errs.length > 0} onClick={save}>저장</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="기업명" htmlFor="co-name"><Input id="co-name" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field>
        <Field label="업종" htmlFor="co-ind"><Input id="co-ind" value={c.industry} onChange={(e) => setC({ ...c, industry: e.target.value })} /></Field>
        <Field label="정보 출처" htmlFor="co-src" hint="예: 공식 채용 홈페이지"><Input id="co-src" value={c.source_name ?? ''} onChange={(e) => setC({ ...c, source_name: e.target.value || null })} /></Field>
        <Field label="출처 링크" htmlFor="co-srcu"><Input id="co-srcu" value={c.source_url ?? ''} onChange={(e) => setC({ ...c, source_url: e.target.value || null })} placeholder="https://" /></Field>
        <Field label="홈페이지" htmlFor="co-home"><Input id="co-home" value={c.homepage_url ?? ''} onChange={(e) => setC({ ...c, homepage_url: e.target.value || null })} placeholder="https://" /></Field>
        <Field label="검증 상태" htmlFor="co-vs">
          <Select id="co-vs" value={c.verification_status} onChange={(e) => setC({ ...c, verification_status: e.target.value as VerificationStatus, verified_at: e.target.value === 'verified' ? c.verified_at ?? todayKst() : c.verified_at })}>
            <option value="unverified">미확인</option><option value="verified">출처 확인됨</option><option value="sample">샘플 (가상)</option>
          </Select>
        </Field>
      </div>
      <div className="mt-3"><Field label="설명" htmlFor="co-desc"><Input id="co-desc" value={c.description} onChange={(e) => setC({ ...c, description: e.target.value })} /></Field></div>
      <p className="mt-4 mb-2 text-sm font-semibold text-slate-700">관련 직무와 요구 역량 (쉼표 구분)</p>
      <div className="space-y-2">
        {catalog.jobRoles.map((r) => {
          const on = r.id in roles
          return (
            <div key={r.id} className="flex flex-wrap items-center gap-2">
              <Chip selected={on} onClick={() => setRoles((x) => { const n = { ...x }; if (on) delete n[r.id]; else n[r.id] = r.required_skills.slice(0, 3).join(', '); return n })}>{r.name}</Chip>
              {on && <Input aria-label={`${r.name} 요구 역량`} className="!h-9 flex-1" value={roles[r.id]} onChange={(e) => setRoles({ ...roles, [r.id]: e.target.value })} />}
            </div>
          )
        })}
      </div>
      {errs.length > 0 && <div className="mt-3"><Alert tone="rose">{errs.join(' · ')}</Alert></div>}
    </Modal>
  )
}

// ───────── 원서 접수 일정 ─────────
export function AdminExamSchedules() {
  const { catalog, saveExamSchedule, deleteExamSchedule } = useApp()
  const [edit, setEdit] = useState<ExamSchedule | 'new' | null>(null)
  const name = new Map(catalog.certifications.map((c) => [c.id, c.short_name || c.name]))
  return (
    <>
      <Alert tone="amber" title="검증된 일정만 알림에 사용돼요">공식 홈페이지에서 확인한 일정만 ‘확인됨’으로 바꾸세요(출처 링크·확인일 필수). ‘검증 대기’ 일정은 화면에 ‘미확인’으로 표시되고 알림을 보내지 않아요.</Alert>
      <Button className="my-3" onClick={() => setEdit('new')}><Plus className="size-4" /> 접수 일정 추가</Button>
      {catalog.examSchedules.length === 0 ? <EmptyState title="등록된 접수 일정이 없어요" description="확인된 일정만 등록하세요. 임의 날짜로 알림을 보내지 않습니다." /> : (
        <ul className="space-y-2">
          {catalog.examSchedules.map((sc) => (
            <li key={sc.id} className="flex items-center justify-between gap-2 rounded-xl bg-white p-3.5 ring-1 ring-slate-200">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5"><span className="font-semibold text-slate-800">{name.get(sc.certification_id)} {sc.round_name}</span><Badge tone={sc.verification_status === 'verified' ? 'green' : sc.verification_status === 'rejected' ? 'rose' : 'amber'}>{{ verified: '확인됨', pending_review: '검증 대기', rejected: '반려' }[sc.verification_status]}</Badge>{sc.collected_by === 'api' && <Badge tone="sky">자동 수집</Badge>}</div>
                <p className="text-xs text-slate-500">접수 시작 {sc.registration_start}{sc.exam_date ? ` · 시험 ${sc.exam_date}` : ''}</p>
              </div>
              <div className="flex shrink-0 gap-1">
                {sc.verification_status === 'pending_review' && sc.source_url && <Button size="sm" variant="secondary" onClick={() => void saveExamSchedule({ ...sc, verification_status: 'verified', verified_at: todayKst() })}>확인 완료</Button>}
                <Button size="sm" variant="outline" onClick={() => setEdit(sc)}><Pencil className="size-3.5" /></Button>
                <Button size="sm" variant="ghost" className="text-rose-600" aria-label="삭제" onClick={() => void deleteExamSchedule(sc.id)}><Trash2 className="size-3.5" /></Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {edit && <ScheduleEditor sched={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function ScheduleEditor({ sched, onClose }: { sched: ExamSchedule | null; onClose: () => void }) {
  const { catalog, saveExamSchedule } = useApp()
  const [s, setS] = useState<ExamSchedule>(sched ?? { id: uuid(), certification_id: catalog.certifications[0]?.id ?? '', round_name: '', registration_start: '', registration_end: null, exam_date: null, source_url: null, verification_status: 'pending_review', verified_at: null, collected_by: 'manual' })
  const [busy, setBusy] = useState(false)
  const errs: string[] = []
  if (!s.round_name.trim()) errs.push('회차명 필수')
  if (!isValidDate(s.registration_start)) errs.push('접수 시작일 필수')
  if (s.registration_end && s.registration_end < s.registration_start) errs.push('접수 마감일은 시작일 이후')
  if (s.exam_date && s.exam_date < s.registration_start) errs.push('시험일은 접수 시작일 이후')
  if (!isUrl(s.source_url)) errs.push('출처 링크는 http(s)://')
  if (s.verification_status === 'verified' && (!s.source_url || !s.verified_at)) errs.push('확인됨은 출처 링크와 확인일 필요')
  if (catalog.examSchedules.some((x) => x.id !== s.id && x.certification_id === s.certification_id && x.round_name === s.round_name.trim())) errs.push('같은 자격증에 같은 회차명이 있어요')
  return (
    <Modal open onClose={onClose} title={sched ? '접수 일정 수정' : '접수 일정 추가'} footer={<><Button variant="ghost" onClick={onClose}>취소</Button><Button loading={busy} disabled={errs.length > 0} onClick={async () => { setBusy(true); if (await saveExamSchedule({ ...s, round_name: s.round_name.trim(), registration_end: s.registration_end || null, exam_date: s.exam_date || null, source_url: s.source_url || null })) onClose(); setBusy(false) }}>저장</Button></>}>
      <div className="space-y-3">
        <Field label="자격증" htmlFor="es-cert"><Select id="es-cert" value={s.certification_id} onChange={(e) => setS({ ...s, certification_id: e.target.value })}>{catalog.certifications.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="회차명" htmlFor="es-round" hint="예: 2027년 제1회"><Input id="es-round" value={s.round_name} onChange={(e) => setS({ ...s, round_name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="접수 시작일" htmlFor="es-rs"><Input id="es-rs" type="date" value={s.registration_start} onChange={(e) => setS({ ...s, registration_start: e.target.value })} /></Field>
          <Field label="접수 마감일" htmlFor="es-re"><Input id="es-re" type="date" value={s.registration_end ?? ''} onChange={(e) => setS({ ...s, registration_end: e.target.value || null })} /></Field>
        </div>
        <Field label="시험일" htmlFor="es-ex"><Input id="es-ex" type="date" value={s.exam_date ?? ''} onChange={(e) => setS({ ...s, exam_date: e.target.value || null })} /></Field>
        <Field label="공식 출처 링크" htmlFor="es-src"><Input id="es-src" value={s.source_url ?? ''} onChange={(e) => setS({ ...s, source_url: e.target.value || null })} placeholder="https://" /></Field>
        <Field label="검증 상태" htmlFor="es-vs">
          <Select id="es-vs" value={s.verification_status} onChange={(e) => setS({ ...s, verification_status: e.target.value as ExamSchedule['verification_status'], verified_at: e.target.value === 'verified' ? s.verified_at ?? todayKst() : s.verified_at })}>
            <option value="pending_review">검증 대기 (알림 없음)</option><option value="verified">확인됨 (알림 사용)</option><option value="rejected">반려</option>
          </Select>
        </Field>
        {errs.length > 0 && <Alert tone="rose">{errs.join(' · ')}</Alert>}
      </div>
    </Modal>
  )
}

// ───────── 문의 처리 ─────────
export function AdminInquiries() {
  const { listAllInquiries, updateInquiryStatus, session } = useApp()
  const [list, setList] = useState<Inquiry[] | null>(null)
  const [filter, setFilter] = useState<InquiryStatus | 'all'>('all')
  const [edit, setEdit] = useState<Inquiry | null>(null)
  const reload = useCallback(async () => setList(await listAllInquiries()), [listAllInquiries])
  useEffect(() => { void reload() }, [session?.userId]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!list) return <p className="text-sm text-slate-500">불러오는 중…</p>
  const shown = list.filter((q) => filter === 'all' || q.status === filter)
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {(['all', 'received', 'in_progress', 'resolved', 'rejected'] as const).map((f) => <Chip key={f} selected={filter === f} onClick={() => setFilter(f)}>{f === 'all' ? '전체' : INQUIRY_STATUS_LABEL[f].label} {f === 'all' ? list.length : list.filter((q) => q.status === f).length}</Chip>)}
        <Button size="sm" variant="ghost" onClick={() => void reload()}><RefreshCw className="size-3.5" /> 새로고침</Button>
      </div>
      {shown.length === 0 ? <EmptyState title="문의가 없어요" /> : (
        <ul className="space-y-2">
          {shown.map((q) => (
            <Card as="li" key={q.id} className="!p-4">
              <div className="flex flex-wrap items-center gap-1.5"><Badge tone={INQUIRY_STATUS_LABEL[q.status].tone}>{INQUIRY_STATUS_LABEL[q.status].label}</Badge><Badge tone="slate">{INQUIRY_CATEGORY_LABEL[q.category]}</Badge><span className="text-xs text-slate-400">{formatKoreanDate(toKstDate(q.created_at), false)} · 작성자 {q.user_id.slice(0, 8)}…</span></div>
              <p className="mt-2 font-semibold text-slate-800">{q.title}</p>
              <p className="mt-1 text-sm whitespace-pre-wrap text-slate-600">{q.content}</p>
              {q.admin_note && <p className="mt-2 text-xs text-brand-800">답변: {q.admin_note}</p>}
              <Button size="sm" variant="outline" className="mt-3" onClick={() => setEdit(q)}>처리 상태 변경</Button>
            </Card>
          ))}
        </ul>
      )}
      {edit && <InquiryEditor inq={edit} onClose={() => setEdit(null)} onSave={async (x) => { if (await updateInquiryStatus(x)) { setEdit(null); await reload() } }} />}
    </>
  )
}

function InquiryEditor({ inq, onClose, onSave }: { inq: Inquiry; onClose: () => void; onSave: (i: Inquiry) => Promise<void> }) {
  const [status, setStatus] = useState<InquiryStatus>(inq.status)
  const [note, setNote] = useState(inq.admin_note ?? '')
  const [busy, setBusy] = useState(false)
  return (
    <Modal open onClose={onClose} title="문의 처리" footer={<><Button variant="ghost" onClick={onClose}>취소</Button><Button loading={busy} disabled={note.length > 1000} onClick={async () => { setBusy(true); await onSave({ ...inq, status, admin_note: note.trim() || null }); setBusy(false) }}>저장</Button></>}>
      <p className="mb-3 text-sm font-semibold text-slate-800">{inq.title}</p>
      <Field label="처리 상태" htmlFor="iq-st"><Select id="iq-st" value={status} onChange={(e) => setStatus(e.target.value as InquiryStatus)}>{(Object.keys(INQUIRY_STATUS_LABEL) as InquiryStatus[]).map((k) => <option key={k} value={k}>{INQUIRY_STATUS_LABEL[k].label}</option>)}</Select></Field>
      <div className="mt-3"><Field label="답변 (작성자에게 표시, 1000자 이내)" htmlFor="iq-note"><textarea id="iq-note" rows={4} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:border-brand-400 focus:outline-none" /></Field></div>
    </Modal>
  )
}
