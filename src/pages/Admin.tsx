import { Pencil, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react'
import { AdminCompanies, AdminExamSchedules, AdminInquiries, AdminJobRoles } from './AdminExtra'
import { useState } from 'react'
import { Alert, Badge, Button, Card, Chip, EmptyState, Field, Input, Modal, PageHeader, Select } from '../components/ui'
import { useToast } from '../components/ui/Toast'
import type { CertCategory, Certification, CertificationJobRole, CertificationTopic, JobPosting, JobPostingSource } from '../domain/types'
import { isValidDate, todayKst } from '../lib/date'
import { uuid } from '../lib/id'
import { getSupabase } from '../lib/supabase'
import { useApp } from '../store/AppStore'
import { CATEGORY_LABEL } from '../components/certInfo'

const splitList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)

export default function Admin() {
  const { data, catalog, session, deleteCertification, deleteJobPosting } = useApp()
  const toast = useToast()
  const [tab, setTab] = useState<'certs' | 'roles' | 'companies' | 'schedules' | 'inquiries' | 'jobs' | 'sync'>('certs')
  const [editCert, setEditCert] = useState<Certification | 'new' | null>(null)
  const [editJob, setEditJob] = useState<JobPosting | 'new' | null>(null)
  const [syncing, setSyncing] = useState(false)

  if (data.profile?.role !== 'admin') {
    return <EmptyState icon={<ShieldAlert className="size-6" />} title="관리자 권한이 필요해요" description="관리자 권한은 Supabase SQL Editor에서 profiles.role 을 'admin'으로 지정해야 부여됩니다. 서버(RLS)에서도 권한을 다시 검증해요." />
  }

  async function runSync() {
    const sb = getSupabase()
    if (!sb || session?.mode !== 'supabase') return
    setSyncing(true)
    const { data: res, error } = await sb.functions.invoke('sync-external-data', { body: { source: 'all' } })
    setSyncing(false)
    if (error) toast.error(`수집 함수 호출 실패: ${error.message}`)
    else toast.info(typeof res === 'object' && res && 'message' in res ? String((res as { message: string }).message) : '완료')
  }

  return (
    <div>
      <PageHeader title="관리자 · 데이터 관리" sub={session?.mode === 'demo' ? '데모 모드: 변경 사항은 이 브라우저에만 저장돼요' : '변경 사항은 모든 사용자에게 반영돼요 (서버 RLS로 관리자만 쓰기 가능)'} />
      <div className="scrollbar-none mb-4 flex gap-2 overflow-x-auto pb-1">
        {([['certs', `자격증 (${catalog.certifications.length})`], ['roles', `직무 (${catalog.jobRoles.length})`], ['companies', `기업 (${catalog.companies.length})`], ['schedules', `접수 일정 (${catalog.examSchedules.length})`], ['inquiries', '문의'], ['jobs', `채용 정보 (${catalog.jobPostings.length})`], ['sync', '외부 데이터 수집']] as const).map(([k, label]) => (
          <span key={k} className="shrink-0"><Chip selected={tab === k} onClick={() => setTab(k)}>{label}</Chip></span>
        ))}
      </div>
      {tab === 'roles' && <AdminJobRoles />}
      {tab === 'companies' && <AdminCompanies />}
      {tab === 'schedules' && <AdminExamSchedules />}
      {tab === 'inquiries' && <AdminInquiries />}

      {tab === 'certs' && (
        <>
          <Button className="mb-3" onClick={() => setEditCert('new')}><Plus className="size-4" /> 자격증 추가</Button>
          <ul className="space-y-2">
            {catalog.certifications.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 rounded-xl bg-white p-3.5 ring-1 ring-slate-200">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5"><span className="font-semibold text-slate-800">{c.name}</span>{!c.is_active && <Badge tone="slate">비활성</Badge>}{c.verified_at ? <Badge tone="green">확인 {c.verified_at}</Badge> : <Badge tone="amber">미확인</Badge>}</div>
                  <p className="text-xs text-slate-500">{c.id} · {c.provider} · 단원 {catalog.topics.filter((t) => t.certification_id === c.id).length}개</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant="outline" onClick={() => setEditCert(c)}><Pencil className="size-3.5" /> 수정</Button>
                  <Button size="sm" variant="ghost" className="text-rose-600" aria-label="삭제" onClick={() => { if (window.confirm(`${c.name}을(를) 삭제할까요? 사용 중이면 삭제되지 않아요.`)) void deleteCertification(c.id) }}><Trash2 className="size-3.5" /></Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === 'jobs' && (
        <>
          <Button className="mb-3" onClick={() => setEditJob('new')}><Plus className="size-4" /> 채용 정보 추가</Button>
          <ul className="space-y-2">
            {catalog.jobPostings.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 rounded-xl bg-white p-3.5 ring-1 ring-slate-200">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5"><span className="font-semibold text-slate-800">{p.title}</span><Badge tone={p.source === 'sample' ? 'amber' : 'green'}>{p.source}</Badge></div>
                  <p className="text-xs text-slate-500">{p.company} · 마감 {p.deadline ?? '없음'}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant="outline" onClick={() => setEditJob(p)}><Pencil className="size-3.5" /> 수정</Button>
                  <Button size="sm" variant="ghost" className="text-rose-600" aria-label="삭제" onClick={() => { if (window.confirm('삭제할까요?')) void deleteJobPosting(p.id) }}><Trash2 className="size-3.5" /></Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === 'sync' && (
        <Card className="space-y-3">
          <p className="text-sm text-slate-700">외부 채용 공고·시험 일정 자동 수집을 위한 확장 구조가 준비되어 있어요.</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>DB: <code>external_data_sources</code>(수집 소스), <code>data_sync_runs</code>(실행 기록), <code>job_postings.source/external_id</code>(중복 방지)</li>
            <li>서버: <code>supabase/functions/sync-external-data</code> — 소스별 어댑터를 구현하면 수집 결과를 upsert</li>
            <li>프론트: 데이터 접근 계층(<code>src/repo</code>)만 사용하므로 화면 수정 없이 수집 데이터가 표시됨</li>
          </ul>
          <Alert tone="amber">현재 실제 외부 API 어댑터는 연결되어 있지 않아요. 함수는 활성화된 소스가 없으면 ‘건너뜀’을 기록하고 아무 데이터도 만들지 않습니다.</Alert>
          <Button onClick={runSync} loading={syncing} disabled={session?.mode !== 'supabase'}><RefreshCw className="size-4" /> 수집 함수 실행</Button>
          {session?.mode !== 'supabase' && <p className="text-xs text-slate-500">데모 모드에서는 서버 함수를 호출하지 않아요.</p>}
        </Card>
      )}

      {editCert && <CertEditor cert={editCert === 'new' ? null : editCert} onClose={() => setEditCert(null)} />}
      {editJob && <JobEditor job={editJob === 'new' ? null : editJob} onClose={() => setEditJob(null)} />}
    </div>
  )
}

function CertEditor({ cert, onClose }: { cert: Certification | null; onClose: () => void }) {
  const { catalog, saveCertification } = useApp()
  const [c, setC] = useState<Certification>(cert ?? { id: '', name: '', short_name: '', provider: '', category: 'national_private', description: '', difficulty: 3, estimated_study_hours: 60, hours_is_estimate: true, eligibility: null, exam_subjects: [], exam_schedule_note: null, exam_fee_note: null, official_url: null, verified_at: null, major_keywords: [], recommend_reason: '', is_active: true, source_name: null, collection_method: 'manual', verification_status: 'unverified' })
  const [subjects, setSubjects] = useState(c.exam_subjects.join(', '))
  const [keywords, setKeywords] = useState(c.major_keywords.join(', '))
  const [topicsText, setTopicsText] = useState(catalog.topics.filter((t) => t.certification_id === c.id).sort((a, b) => a.sequence_order - b.sequence_order).map((t) => `${t.title} | ${t.estimated_minutes}`).join('\n'))
  const [rel, setRel] = useState<Record<string, string>>(Object.fromEntries(catalog.certJobRoles.filter((m) => m.certification_id === c.id).map((m) => [m.job_role_id, String(m.relevance_score)])))
  const [busy, setBusy] = useState(false)

  const topicLines = topicsText.split('\n').map((l) => l.trim()).filter(Boolean)
  const topicsParsed = topicLines.map((l) => { const [t, m] = l.split('|').map((x) => x.trim()); return { title: t, minutes: Number(m) } })
  const errors: string[] = []
  if (!/^[a-z0-9_]{2,40}$/.test(c.id)) errors.push('ID는 영문 소문자·숫자·_ 2~40자')
  if (!cert && catalog.certifications.some((x) => x.id === c.id)) errors.push('이미 있는 ID')
  if (!c.name.trim() || !c.provider.trim()) errors.push('이름·시험 기관 필수')
  if (c.official_url && !/^https?:\/\//.test(c.official_url)) errors.push('공식 URL은 http(s)://로 시작')
  if (c.verified_at && !isValidDate(c.verified_at)) errors.push('확인 날짜 형식 오류')
  if (topicsParsed.some((t) => !t.title || !Number.isFinite(t.minutes) || t.minutes < 5 || t.minutes > 6000)) errors.push('단원은 "제목 | 분(5~6000)" 형식')
  if (Object.values(rel).some((v) => v !== '' && (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 100))) errors.push('직무 연관도는 1~100')
  if (!(c.estimated_study_hours > 0)) errors.push('예상 학습 시간 > 0')
  if (c.verification_status === 'verified' && !c.verified_at) errors.push('검증됨은 정보 확인 날짜 필요')

  async function save() {
    setBusy(true)
    const final: Certification = { ...c, collection_method: cert ? c.collection_method : 'manual', source_name: c.source_name?.trim() || null, name: c.name.trim(), exam_subjects: splitList(subjects), major_keywords: splitList(keywords), eligibility: c.eligibility?.trim() || null, exam_schedule_note: c.exam_schedule_note?.trim() || null, exam_fee_note: c.exam_fee_note?.trim() || null, official_url: c.official_url?.trim() || null, verified_at: c.verified_at || null }
    const topics: CertificationTopic[] = topicsParsed.map((t, i) => ({ id: `${c.id}-${String(i + 1).padStart(2, '0')}`, certification_id: c.id, title: t.title, description: '', estimated_minutes: Math.round(t.minutes), sequence_order: i + 1 }))
    const roles: CertificationJobRole[] = Object.entries(rel).filter(([, v]) => v !== '').map(([job_role_id, v]) => ({ certification_id: c.id, job_role_id, relevance_score: Number(v) }))
    const ok = await saveCertification(final, topics, roles)
    setBusy(false)
    if (ok) onClose()
  }

  const text = (k: keyof Certification, label: string, opts: { hint?: string; nullable?: boolean } = {}) => (
    <Field label={label} htmlFor={`c-${k}`} hint={opts.hint}>
      <Input id={`c-${k}`} value={(c[k] as string | null) ?? ''} onChange={(e) => setC({ ...c, [k]: opts.nullable && e.target.value === '' ? null : e.target.value })} />
    </Field>
  )

  return (
    <Modal open onClose={onClose} title={cert ? '자격증 수정' : '자격증 추가'} wide footer={<><Button variant="ghost" onClick={onClose}>취소</Button><Button onClick={save} loading={busy} disabled={errors.length > 0}>저장</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="ID" htmlFor="c-id" hint="예: aws_saa (저장 후 변경 불가)"><Input id="c-id" value={c.id} disabled={!!cert} onChange={(e) => setC({ ...c, id: e.target.value })} /></Field>
        {text('name', '자격증 이름')}
        {text('short_name', '약칭')}
        {text('provider', '시험 기관')}
        <Field label="구분" htmlFor="c-cat"><Select id="c-cat" value={c.category} onChange={(e) => setC({ ...c, category: e.target.value as CertCategory })}>{(Object.keys(CATEGORY_LABEL) as CertCategory[]).map((k) => <option key={k} value={k}>{CATEGORY_LABEL[k]}</option>)}</Select></Field>
        <Field label="난이도 (1~5)" htmlFor="c-diff"><Select id="c-diff" value={c.difficulty} onChange={(e) => setC({ ...c, difficulty: Number(e.target.value) as Certification['difficulty'] })}>{[1, 2, 3, 4, 5].map((d) => <option key={d}>{d}</option>)}</Select></Field>
        <Field label="예상 학습 시간 (시간)" htmlFor="c-h"><Input id="c-h" type="number" min={1} value={c.estimated_study_hours} onChange={(e) => setC({ ...c, estimated_study_hours: Number(e.target.value) })} /></Field>
        {text('official_url', '공식 홈페이지', { nullable: true })}
        {text('eligibility', '응시 자격', { hint: '비우면 ‘확인 필요’ 표시 — 검증된 정보만 입력', nullable: true })}
        {text('exam_schedule_note', '시험 일정', { hint: '비우면 ‘확인 필요’', nullable: true })}
        {text('exam_fee_note', '응시료', { hint: '비우면 ‘확인 필요’', nullable: true })}
        <Field label="정보 확인 날짜" htmlFor="c-ver" hint="공식 홈페이지에서 확인한 날"><div className="flex gap-2"><Input id="c-ver" type="date" value={c.verified_at ?? ''} onChange={(e) => setC({ ...c, verified_at: e.target.value || null })} /><Button variant="outline" onClick={() => setC({ ...c, verified_at: todayKst() })}>오늘</Button></div></Field>
        {text('source_name', '정보 출처', { hint: 'REQ-DAT-005 예: Q-Net 공식 공고 (비우면 확인 필요)', nullable: true })}
        <Field label="검증 상태" htmlFor="c-vs" hint="검증됨은 정보 확인 날짜가 있어야 해요">
          <Select id="c-vs" value={c.verification_status} onChange={(e) => setC({ ...c, verification_status: e.target.value as Certification['verification_status'] })}>
            <option value="unverified">미검증</option><option value="verified">검증됨</option><option value="needs_update">갱신 필요</option>
          </Select>
        </Field>
        <Field label="시험 과목 (쉼표 구분)" htmlFor="c-sub"><Input id="c-sub" value={subjects} onChange={(e) => setSubjects(e.target.value)} /></Field>
        <Field label="전공 키워드 (쉼표 구분)" htmlFor="c-kw" hint="추천 전공 적합도 계산에 사용"><Input id="c-kw" value={keywords} onChange={(e) => setKeywords(e.target.value)} /></Field>
      </div>
      <div className="mt-3 space-y-3">
        {text('description', '설명')}
        {text('recommend_reason', '추천 이유')}
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={c.is_active} onChange={(e) => setC({ ...c, is_active: e.target.checked })} /> 활성 (추천·목록 표시)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={c.hours_is_estimate} onChange={(e) => setC({ ...c, hours_is_estimate: e.target.checked })} /> 학습 시간은 서비스 추정치</label>
        </div>
        <Field label="학습 단원 (한 줄에 하나: 제목 | 예상 분)" htmlFor="c-topics">
          <textarea id="c-topics" rows={6} value={topicsText} onChange={(e) => setTopicsText(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:border-brand-400 focus:outline-none" />
        </Field>
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-700">직무 연관도 (1~100, 비우면 무관)</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {catalog.jobRoles.map((r) => <label key={r.id} className="flex items-center justify-between gap-2 text-xs"><span className="truncate">{r.name}</span><Input className="!h-9 !w-16" inputMode="numeric" value={rel[r.id] ?? ''} onChange={(e) => setRel({ ...rel, [r.id]: e.target.value.trim() })} /></label>)}
          </div>
        </div>
        {errors.length > 0 && <Alert tone="rose">{errors.join(' · ')}</Alert>}
      </div>
    </Modal>
  )
}

function JobEditor({ job, onClose }: { job: JobPosting | null; onClose: () => void }) {
  const { catalog, saveJobPosting } = useApp()
  const [j, setJ] = useState<JobPosting>(job ?? { id: uuid(), company: '', title: '', job_role_id: null, requirements: [], related_certification_ids: [], url: null, deadline: null, source: 'manual', verified_at: null })
  const [reqs, setReqs] = useState(j.requirements.join(', '))
  const [busy, setBusy] = useState(false)
  const valid = j.company.trim() && j.title.trim() && (!j.url || /^https?:\/\//.test(j.url)) && (!j.deadline || isValidDate(j.deadline))
  return (
    <Modal open onClose={onClose} title={job ? '채용 정보 수정' : '채용 정보 추가'} footer={<><Button variant="ghost" onClick={onClose}>취소</Button><Button disabled={!valid} loading={busy} onClick={async () => { setBusy(true); const ok = await saveJobPosting({ ...j, requirements: splitList(reqs), url: j.url || null, deadline: j.deadline || null }); setBusy(false); if (ok) onClose() }}>저장</Button></>}>
      <div className="space-y-3">
        <Field label="기업명" htmlFor="j-c"><Input id="j-c" value={j.company} onChange={(e) => setJ({ ...j, company: e.target.value })} /></Field>
        <Field label="직무명" htmlFor="j-t"><Input id="j-t" value={j.title} onChange={(e) => setJ({ ...j, title: e.target.value })} /></Field>
        <Field label="관련 직무" htmlFor="j-r"><Select id="j-r" value={j.job_role_id ?? ''} onChange={(e) => setJ({ ...j, job_role_id: e.target.value || null })}><option value="">선택 안 함</option>{catalog.jobRoles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>
        <Field label="요구 역량 (쉼표 구분)" htmlFor="j-q"><Input id="j-q" value={reqs} onChange={(e) => setReqs(e.target.value)} /></Field>
        <div>
          <p className="mb-1.5 text-sm font-semibold text-slate-700">관련 자격증</p>
          <div className="flex flex-wrap gap-1.5">{catalog.certifications.map((c) => <Chip key={c.id} selected={j.related_certification_ids.includes(c.id)} onClick={() => setJ({ ...j, related_certification_ids: j.related_certification_ids.includes(c.id) ? j.related_certification_ids.filter((x) => x !== c.id) : [...j.related_certification_ids, c.id] })}>{c.short_name || c.name}</Chip>)}</div>
        </div>
        <Field label="공고 링크" htmlFor="j-u"><Input id="j-u" value={j.url ?? ''} onChange={(e) => setJ({ ...j, url: e.target.value })} placeholder="https://" /></Field>
        <Field label="공고 마감일" htmlFor="j-d"><Input id="j-d" type="date" value={j.deadline ?? ''} onChange={(e) => setJ({ ...j, deadline: e.target.value || null })} /></Field>
        <Field label="출처" htmlFor="j-s" hint="sample = 가상 샘플 데이터로 화면에 ‘샘플’ 표시"><Select id="j-s" value={j.source} onChange={(e) => setJ({ ...j, source: e.target.value as JobPostingSource })}><option value="manual">manual (관리자 입력)</option><option value="sample">sample (샘플)</option></Select></Field>
      </div>
    </Modal>
  )
}
