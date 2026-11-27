import type { ReactNode } from 'react'
import { ArrowLeft, CalendarPlus, ExternalLink, Plus } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Alert, Badge, Button, ButtonLink, Card, DifficultyDots, EmptyState, PageHeader, SectionTitle } from '../components/ui'
import { CATEGORY_LABEL, NeedsCheck } from '../components/certInfo'
import { formatKoreanDate, formatMinutes } from '../lib/date'
import { useApp, useDerived } from '../store/AppStore'

export default function CertDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { catalog, data, addToRoadmap } = useApp()
  const { planByUc } = useDerived()
  const cert = catalog.certifications.find((c) => c.id === id)
  if (!cert) return <EmptyState title="자격증 정보를 찾을 수 없어요" action={<ButtonLink to="/info">자격증 목록</ButtonLink>} />

  const topics = catalog.topics.filter((t) => t.certification_id === cert.id).sort((a, b) => a.sequence_order - b.sequence_order)
  const roles = catalog.certJobRoles.filter((m) => m.certification_id === cert.id).sort((a, b) => b.relevance_score - a.relevance_score)
  const roleName = new Map(catalog.jobRoles.map((r) => [r.id, r.name]))
  const certName = new Map(catalog.certifications.map((c) => [c.id, c.name]))
  const prereqs = catalog.relations.filter((r) => r.certification_id === cert.id && r.relation === 'prerequisite')
  const next = catalog.relations.filter((r) => r.related_id === cert.id && r.relation === 'prerequisite')
  const postings = catalog.jobPostings.filter((p) => p.related_certification_ids.includes(cert.id))
  const schedules = catalog.examSchedules.filter((x) => x.certification_id === cert.id && x.verification_status !== 'rejected').sort((a, b) => a.registration_start.localeCompare(b.registration_start))
  const uc = data.userCerts.find((u) => u.certification_id === cert.id)
  const plan = uc ? planByUc.get(uc.id) : undefined
  const totalMin = topics.reduce((s, t) => s + t.estimated_minutes, 0)

  return (
    <div>
      <button onClick={() => navigate(-1)} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="size-4" /> 뒤로</button>
      <PageHeader
        title={cert.name}
        sub={`${cert.provider} · ${CATEGORY_LABEL[cert.category]}`}
        action={
          uc ? (
            plan ? <ButtonLink to={`/plan/${plan.id}`} variant="secondary">학습 계획 보기</ButtonLink> : <ButtonLink to={`/plan/new?uc=${uc.id}`}><CalendarPlus className="size-4" /> 학습 계획 만들기</ButtonLink>
          ) : (
            <Button onClick={() => void addToRoadmap(cert.id)}><Plus className="size-4" /> 로드맵에 추가</Button>
          )
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-5">
          <Card>
            <p className="text-sm leading-relaxed text-slate-700">{cert.description}</p>
            <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <Info label="시험 기관" value={cert.provider} />
              <Info label="난이도" value={<DifficultyDots level={cert.difficulty} />} />
              <Info label="예상 학습 시간" value={<>약 {cert.estimated_study_hours}시간 {cert.hours_is_estimate && <Badge tone="amber">서비스 추정치</Badge>}</>} />
              <Info label="응시 자격" value={<NeedsCheck value={cert.eligibility} />} />
              <Info label="시험 일정" value={<NeedsCheck value={cert.exam_schedule_note} />} />
              <Info label="응시료" value={<NeedsCheck value={cert.exam_fee_note} />} />
              <Info label="공식 홈페이지" value={cert.official_url ? <a href={cert.official_url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-medium text-brand-600 hover:underline">{cert.official_url.replace(/^https?:\/\//, '')} <ExternalLink className="size-3.5" /></a> : <NeedsCheck value={null} />} />
              <Info label="정보 확인 날짜" value={cert.verified_at ? formatKoreanDate(cert.verified_at, false) : <span className="font-medium text-amber-700">미확인</span>} />
              <Info label="정보 출처" value={cert.source_name ?? <NeedsCheck value={null} />} />
              <Info label="수집 방식 · 검증 상태" value={<>{{ seed: '팀 조사(초기 데이터)', manual: '관리자 입력', api: '자동 수집' }[cert.collection_method]} <Badge tone={cert.verification_status === 'verified' ? 'green' : cert.verification_status === 'needs_update' ? 'rose' : 'amber'}>{{ verified: '검증됨', unverified: '미검증', needs_update: '갱신 필요' }[cert.verification_status]}</Badge></>} />
            </dl>
            {!cert.verified_at && (
              <div className="mt-4"><Alert tone="amber" title="공식 정보로 최종 확인이 필요해요">응시 자격·시험 일정·응시료는 검증된 정보만 표시하며, 확인되지 않은 항목은 ‘확인 필요’로 표시합니다. 접수 전 반드시 공식 홈페이지를 확인하세요.</Alert></div>
            )}
          </Card>

          <Card>
            <SectionTitle title="원서 접수 일정" sub="공식 출처로 확인된 일정만 알림에 사용해요" />
            {schedules.length === 0 ? (
              <p className="text-sm"><NeedsCheck value={null} /> <span className="text-slate-500">— 확인된 접수 일정이 없어 접수 알림을 보내지 않아요. 공식 홈페이지를 확인하세요.</span></p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {schedules.map((sc) => (
                  <li key={sc.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="font-medium text-slate-800">{sc.round_name}</span>
                    <span className="text-xs text-slate-600">접수 {formatKoreanDate(sc.registration_start, false)}{sc.registration_end ? ` ~ ${formatKoreanDate(sc.registration_end, false)}` : ''}{sc.exam_date ? ` · 시험 ${formatKoreanDate(sc.exam_date, false)}` : ''}</span>
                    <Badge tone={sc.verification_status === 'verified' ? 'green' : 'amber'}>{sc.verification_status === 'verified' ? `확인됨 ${sc.verified_at ?? ''}` : '미확인 · 알림 미발송'}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <SectionTitle title="시험 과목" />
            {cert.exam_subjects.length ? (
              <div className="flex flex-wrap gap-1.5">{cert.exam_subjects.map((s) => <Badge key={s} tone="brand">{s}</Badge>)}</div>
            ) : (
              <p className="text-sm"><NeedsCheck value={null} /> <span className="text-slate-500">— 공식 홈페이지에서 시험 과목을 확인하세요.</span></p>
            )}
          </Card>

          <Card>
            <SectionTitle title="학습 단원" sub={`총 ${formatMinutes(totalMin)} · 단원 구성과 시간은 서비스 추정치`} />
            {topics.length === 0 ? <p className="text-sm text-slate-500">등록된 학습 단원이 없어요.</p> : (
              <ol className="divide-y divide-slate-100">
                {topics.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                    <span className="flex items-center gap-2"><span className="flex size-6 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-500">{t.sequence_order}</span>{t.title}</span>
                    <span className="shrink-0 text-xs text-slate-500">{formatMinutes(t.estimated_minutes)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <SectionTitle title="관련 직무" sub="직무 연관도 (서비스 기준 0~100)" />
            <ul className="space-y-2">
              {roles.map((r) => (
                <li key={r.job_role_id}>
                  <div className="flex justify-between text-sm"><span>{roleName.get(r.job_role_id)}</span><span className="text-xs text-slate-500">{r.relevance_score}</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-400" style={{ width: `${r.relevance_score}%` }} /></div>
                </li>
              ))}
            </ul>
          </Card>
          {(prereqs.length > 0 || next.length > 0) && (
            <Card>
              <SectionTitle title="연계 자격증" />
              {prereqs.length > 0 && <p className="text-sm text-slate-600">먼저 학습 권장: {prereqs.map((p) => <Link key={p.related_id} to={`/certs/${p.related_id}`} className="mr-1 font-semibold text-brand-600">{certName.get(p.related_id)}</Link>)}</p>}
              {next.length > 0 && <p className="mt-1 text-sm text-slate-600">다음 단계: {next.map((p) => <Link key={p.certification_id} to={`/certs/${p.certification_id}`} className="mr-1 font-semibold text-brand-600">{certName.get(p.certification_id)}</Link>)}</p>}
            </Card>
          )}
          <Card>
            <SectionTitle title="관련 채용 정보" />
            {postings.length === 0 ? <p className="text-sm text-slate-500">연결된 채용 정보가 없어요.</p> : (
              <ul className="space-y-2">
                {postings.map((p) => (
                  <li key={p.id} className="rounded-lg bg-slate-50 p-3 text-sm">
                    <div className="flex items-center gap-1.5"><span className="font-semibold text-slate-800">{p.title}</span>{p.source === 'sample' && <Badge tone="amber">샘플</Badge>}</div>
                    <p className="text-xs text-slate-500">{p.company}</p>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/info?tab=jobs" className="mt-3 inline-block text-sm font-semibold text-brand-600">채용 정보 전체 보기</Link>
          </Card>
        </div>
      </div>
    </div>
  )
}

function Info({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-1 flex flex-wrap items-center gap-1.5 font-medium text-slate-800">{value}</dd>
    </div>
  )
}
