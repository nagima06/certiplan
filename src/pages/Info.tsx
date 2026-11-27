import { Briefcase, Building2, ExternalLink, Search } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Alert, Badge, Card, Chip, DifficultyDots, EmptyState, Input, PageHeader } from '../components/ui'
import { formatKoreanDate } from '../lib/date'
import type { VerificationStatus } from '../domain/types'

const VERIFY: Record<VerificationStatus, { label: string; tone: 'amber' | 'slate' | 'green' }> = { sample: { label: '샘플 (실제 기업 아님)', tone: 'amber' }, unverified: { label: '미확인', tone: 'slate' }, verified: { label: '출처 확인됨', tone: 'green' } }
import { useApp } from '../store/AppStore'
import { CATEGORY_LABEL, NeedsCheck } from '../components/certInfo'

export default function Info() {
  const { catalog, data, repo } = useApp()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'jobs' ? 'jobs' : params.get('tab') === 'companies' ? 'companies' : 'certs'
  const [q, setQ] = useState('')
  // REQ-JOB-004: 기업 탭은 대표 희망 직무로 먼저 걸러서 보여 준다
  const [role, setRole] = useState<string | null>(params.get('tab') === 'companies' ? data.profile?.primary_job_role_id ?? null : null)
  const roleName = new Map(catalog.jobRoles.map((r) => [r.id, r.name]))
  const certName = new Map(catalog.certifications.map((c) => [c.id, c.short_name || c.name]))

  const certs = catalog.certifications.filter((c) => c.is_active && (!q || c.name.toLowerCase().includes(q.toLowerCase()) || c.provider.includes(q)) && (!role || catalog.certJobRoles.some((m) => m.certification_id === c.id && m.job_role_id === role)))
  const posts = catalog.jobPostings.filter((p) => (!role || p.job_role_id === role) && (!q || p.company.includes(q) || p.title.includes(q)))
  const hasSample = catalog.jobPostings.some((p) => p.source === 'sample')

  return (
    <div>
      <PageHeader title="자격증 및 채용 정보" sub="자격증 시험 정보와 직무별 요구 역량을 확인하세요." />
      <div className="mb-4 flex gap-2">
        <Chip selected={tab === 'certs'} onClick={() => setParams({})}>자격증 정보</Chip>
        <Chip selected={tab === 'companies'} onClick={() => { setParams({ tab: 'companies' }); setRole(data.profile?.primary_job_role_id ?? null) }}>직무별 기업 정보</Chip>
        <Chip selected={tab === 'jobs'} onClick={() => setParams({ tab: 'jobs' })}>채용 정보·요구 역량</Chip>
      </div>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'certs' ? '자격증·시험 기관 검색' : tab === 'companies' ? '기업명·업종 검색' : '기업·직무명 검색'} className="pl-9" aria-label="검색" />
      </div>
      <div className="scrollbar-none mb-5 flex gap-1.5 overflow-x-auto pb-1">
        <Chip selected={role === null} onClick={() => setRole(null)}>전체 직무</Chip>
        {catalog.jobRoles.map((r) => <span key={r.id} className="shrink-0"><Chip selected={role === r.id} onClick={() => setRole(r.id)}>{r.name}{data.jobRoleIds.includes(r.id) ? ' ★' : ''}</Chip></span>)}
      </div>

      {tab === 'companies' ? (
        <CompanyList role={role} q={q} />
      ) : tab === 'certs' ? (
        certs.length === 0 ? <EmptyState title="검색 결과가 없어요" /> : (
          <ul className="grid gap-3 md:grid-cols-2">
            {certs.map((c) => (
              <Card as="li" key={c.id}>
                <Link to={`/certs/${c.id}`} className="block">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-slate-900">{c.name}</h3>
                    <Badge tone={c.category === 'national' ? 'brand' : 'sky'}>{CATEGORY_LABEL[c.category]}</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">{c.provider}</p>
                  <dl className="mt-3 space-y-1 text-xs text-slate-600">
                    <div className="flex gap-2"><dt className="w-16 shrink-0 text-slate-400">응시 자격</dt><dd><NeedsCheck value={c.eligibility} /></dd></div>
                    <div className="flex gap-2"><dt className="w-16 shrink-0 text-slate-400">시험 과목</dt><dd>{c.exam_subjects.length ? c.exam_subjects.join(', ') : <NeedsCheck value={null} />}</dd></div>
                    <div className="flex gap-2"><dt className="w-16 shrink-0 text-slate-400">시험 일정</dt><dd><NeedsCheck value={c.exam_schedule_note} /></dd></div>
                    <div className="flex gap-2"><dt className="w-16 shrink-0 text-slate-400">난이도</dt><dd><DifficultyDots level={c.difficulty} /></dd></div>
                    <div className="flex gap-2"><dt className="w-16 shrink-0 text-slate-400">정보 확인</dt><dd>{c.verified_at ? formatKoreanDate(c.verified_at, false) : <span className="text-amber-700">미확인</span>}</dd></div>
                  </dl>
                </Link>
                {c.official_url && <a href={c.official_url} target="_blank" rel="noreferrer noopener" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-600">공식 홈페이지 <ExternalLink className="size-3" /></a>}
              </Card>
            ))}
          </ul>
        )
      ) : (
        <div className="space-y-5">
          {hasSample && (
            <Alert tone="amber" title="샘플 데이터 안내">
              실시간 채용 공고 수집 API가 아직 연결되지 않아, ‘샘플’ 표시 항목은 학습용 가상 기업 데이터입니다. {repo?.mode === 'supabase' ? '관리자가 실제 공고를 등록하거나 수집 API를 연결하면 대체됩니다.' : ''}
            </Alert>
          )}
          {role && (
            <Card>
              <p className="text-sm font-bold text-slate-900">{roleName.get(role)} 요구 역량</p>
              <div className="mt-2 flex flex-wrap gap-1.5">{catalog.jobRoles.find((r) => r.id === role)?.required_skills.map((s) => <Badge key={s} tone="brand">{s}</Badge>)}</div>
            </Card>
          )}
          {posts.length === 0 ? <EmptyState icon={<Briefcase className="size-6" />} title="채용 정보가 없어요" /> : (
            <ul className="grid gap-3 md:grid-cols-2">
              {posts.map((p) => (
                <Card as="li" key={p.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900">{p.title}</h3>
                      <p className="text-xs text-slate-500">{p.company}{p.job_role_id && ` · ${roleName.get(p.job_role_id)}`}</p>
                    </div>
                    {p.source === 'sample' ? <Badge tone="amber">샘플</Badge> : p.source === 'api' ? <Badge tone="sky">자동 수집</Badge> : <Badge tone="green">관리자 등록</Badge>}
                  </div>
                  <p className="mt-3 text-xs font-semibold text-slate-500">요구 역량</p>
                  <ul className="mt-1 list-disc pl-4 text-sm text-slate-700">{p.requirements.map((r) => <li key={r}>{r}</li>)}</ul>
                  <div className="mt-3 flex flex-wrap gap-1">{p.related_certification_ids.map((id) => <Link key={id} to={`/certs/${id}`}><Badge tone="brand">{certName.get(id) ?? id}</Badge></Link>)}</div>
                  <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                    <span>마감일: {p.deadline ? formatKoreanDate(p.deadline, false) : '정보 없음'}</span>
                    {p.url ? <a href={p.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-semibold text-brand-600">공고 보기 <ExternalLink className="size-3" /></a> : <span>공고 링크 없음</span>}
                  </div>
                </Card>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

/** REQ-JOB-004: 직무별 기업 정보 — 기업명, 관련 직무, 요구 역량, 정보 출처·검증 상태 */
function CompanyList({ role, q }: { role: string | null; q: string }) {
  const { catalog } = useApp()
  const roleName = new Map(catalog.jobRoles.map((r) => [r.id, r.name]))
  const list = catalog.companies
    .filter((c) => !role || catalog.companyJobRoles.some((m) => m.company_id === c.id && m.job_role_id === role))
    .filter((c) => !q || c.name.includes(q) || c.industry.includes(q))
    .sort((a, b) => Number(a.verification_status === 'sample') - Number(b.verification_status === 'sample') || a.name.localeCompare(b.name))
  const hasSample = list.some((c) => c.verification_status === 'sample')
  if (list.length === 0) return <EmptyState icon={<Building2 className="size-6" />} title="이 직무와 연결된 기업 정보가 없어요" description="관리자가 기업 정보를 등록하면 여기에 표시돼요." />
  return (
    <div className="space-y-4">
      {hasSample && <Alert tone="amber" title="샘플 기업 안내">‘샘플’ 표시 기업은 기능 시연을 위한 가상 기업이며 실제 채용 정보가 아닙니다. 관리자가 출처를 확인한 기업은 ‘출처 확인됨’으로 표시돼요.</Alert>}
      <ul className="grid gap-3 md:grid-cols-2">
        {list.map((c) => {
          const roles = catalog.companyJobRoles.filter((m) => m.company_id === c.id)
          const postings = catalog.jobPostings.filter((p) => p.company_id === c.id)
          return (
            <Card as="li" key={c.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-900">{c.name}</h3>
                  <p className="text-xs text-slate-500">{c.industry}{c.description ? ` · ${c.description}` : ''}</p>
                </div>
                <Badge tone={VERIFY[c.verification_status].tone}>{VERIFY[c.verification_status].label}</Badge>
              </div>
              <ul className="mt-3 space-y-2">
                {roles.map((m) => (
                  <li key={m.job_role_id} className="rounded-lg bg-slate-50 p-2.5">
                    <p className="text-xs font-semibold text-slate-700">{roleName.get(m.job_role_id)}</p>
                    <div className="mt-1 flex flex-wrap gap-1">{m.required_skills.map((sk) => <Badge key={sk} tone="brand">{sk}</Badge>)}</div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 space-y-0.5 text-xs text-slate-500">
                <p>정보 출처: {c.source_url ? <a href={c.source_url} target="_blank" rel="noreferrer noopener" className="font-semibold text-brand-600">{c.source_name ?? c.source_url}</a> : <span>{c.source_name ?? '확인 필요'}</span>}{c.verified_at && ` · 확인일 ${formatKoreanDate(c.verified_at, false)}`}</p>
                {c.homepage_url && <p><a href={c.homepage_url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-semibold text-brand-600">홈페이지 <ExternalLink className="size-3" /></a></p>}
                <p>연결된 채용 공고 {postings.length}건</p>
              </div>
            </Card>
          )
        })}
      </ul>
    </div>
  )
}
