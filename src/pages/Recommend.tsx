import { Check, ChevronDown, Clock, ExternalLink, Plus, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Badge, Button, Card, Chip, DifficultyDots, EmptyState, PageHeader } from '../components/ui'
import { SKILL_LABEL } from '../data/options'
import { orderRoadmap, recommendCertifications, SCORE_LIMITS, type Recommendation } from '../domain/recommend'
import type { UserCertification } from '../domain/types'
import { useApp } from '../store/AppStore'

const BREAKDOWN_LABEL: Record<keyof Recommendation['breakdown'], string> = {
  jobRelevance: '직무 연관성',
  majorFit: '전공 적합도',
  skillFit: '역량-난이도',
  heldRelation: '보유 자격 연계',
  prerequisite: '선수 지식',
}

export default function Recommend() {
  const { catalog, data, addToRoadmap, updateUserCerts } = useApp()
  const navigate = useNavigate()
  const profile = data.profile!
  const [roles, setRoles] = useState<string[]>(data.jobRoleIds)
  const [busy, setBusy] = useState(false)
  const held = data.userCerts.filter((u) => u.status === 'acquired').map((u) => u.certification_id)
  const inRoadmap = new Set(data.userCerts.map((u) => u.certification_id))

  const recs = useMemo(
    () => recommendCertifications({ jobRoleIds: roles, primaryJobRoleId: roles.includes(profile.primary_job_role_id ?? '') ? profile.primary_job_role_id : null, major: profile.major, skillLevel: profile.skill_level, heldCertIds: held }, catalog),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roles, profile.primary_job_role_id, profile.major, profile.skill_level, catalog, held.join()],
  )
  const roleName = new Map(catalog.jobRoles.map((r) => [r.id, r.name]))
  const certName = new Map(catalog.certifications.map((c) => [c.id, c.short_name || c.name]))

  async function buildRoadmap() {
    setBusy(true)
    const top = recs.slice(0, 4).map((r) => r.certification.id)
    const scores = Object.fromEntries(recs.map((r) => [r.certification.id, r.score]))
    const order = orderRoadmap(top, catalog, scores)
    const added: UserCertification[] = []
    for (const id of order) {
      const uc = data.userCerts.find((u) => u.certification_id === id) ?? (await addToRoadmap(id))
      if (uc) added.push(uc)
    }
    // 추천 순서대로 우선순위 재설정 (기존 준비 항목은 뒤로)
    const others = data.userCerts.filter((u) => u.status !== 'acquired' && !order.includes(u.certification_id))
    const updated = [...added, ...others].map((u, i) => ({ ...u, priority: i + 1 }))
    await updateUserCerts(updated)
    setBusy(false)
    navigate('/roadmap')
  }

  return (
    <div>
      <PageHeader title="직무별 자격증 추천" sub={`${profile.major || '전공 미입력'} · 역량 ${SKILL_LABEL[profile.skill_level]} · 보유 자격 ${held.length}개 기준 규칙 기반 점수`} />

      <Card className="mb-5">
        <p className="mb-2 text-sm font-semibold text-slate-700">관심 직무 <span className="font-normal text-slate-500">(바꿔 보면서 추천을 비교할 수 있어요. 저장은 설정에서)</span></p>
        <div className="flex flex-wrap gap-2">
          {catalog.jobRoles.map((r) => (
            <Chip key={r.id} selected={roles.includes(r.id)} onClick={() => setRoles((xs) => (xs.includes(r.id) ? xs.filter((x) => x !== r.id) : [...xs, r.id]))}>{r.id === profile.primary_job_role_id ? '★ ' : ''}{r.name}</Chip>
          ))}
        </div>
      </Card>

      {recs.length === 0 ? (
        <EmptyState title="추천할 자격증이 없어요" description="관심 직무를 하나 이상 선택하거나, 이미 관련 자격증을 모두 보유하고 있을 수 있어요." />
      ) : (
        <>
          <Alert tone="brand" icon={<Sparkles className="mt-0.5 size-4 shrink-0" />} title="추천 상위 자격증으로 로드맵을 바로 만들 수 있어요">
            <p>선수 관계(예: SQLD → SQLP)와 난이도를 고려해 취득 순서를 정해 드려요.</p>
            <Button className="mt-2 !h-9" onClick={buildRoadmap} loading={busy}>상위 {Math.min(4, recs.length)}개로 로드맵 만들기</Button>
          </Alert>
          <ol className="mt-5 space-y-3">
            {recs.map((r) => (
              <RecCard key={r.certification.id} r={r} added={inRoadmap.has(r.certification.id)} onAdd={() => addToRoadmap(r.certification.id)} roleName={roleName} certName={certName} />
            ))}
          </ol>
          {held.length > 0 && (
            <Card className="mt-5">
              <p className="text-sm font-semibold text-slate-800">이미 취득한 자격증 <span className="font-normal text-slate-500">(추천에서 제외, 연계 자격 점수에 반영)</span></p>
              <div className="mt-2 flex flex-wrap gap-1.5">{held.map((id) => <Badge key={id} tone="green">✓ 취득 · {certName.get(id)}</Badge>)}</div>
            </Card>
          )}
          <p className="mt-4 text-xs text-slate-500">★ = 대표 희망 직무(연관도 100% 반영, 다른 관심 직무는 85%). 점수 = 직무 연관성(최대 {SCORE_LIMITS.jobRelevance}) + 전공 적합도({SCORE_LIMITS.majorFit}) + 역량-난이도 적합도({SCORE_LIMITS.skillFit}) + 보유 자격 연계(±) + 선수 지식 보정(−). 예상 학습 시간은 서비스 추정치입니다.</p>
        </>
      )}
    </div>
  )
}

function RecCard({ r, added, onAdd, roleName, certName }: { r: Recommendation; added: boolean; onAdd: () => Promise<unknown>; roleName: Map<string, string>; certName: Map<string, string> }) {
  const [open, setOpen] = useState(r.rank <= 2)
  const [busy, setBusy] = useState(false)
  const c = r.certification
  return (
    <Card as="li">
      <div className="flex items-start gap-3">
        <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${r.rank <= 3 ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{r.rank}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="font-bold text-slate-900">{c.name}</h3>
            <Badge tone="brand">추천 점수 {r.score}</Badge>
            <Badge tone="slate">미취득</Badge>
            {r.missingPrerequisiteIds.length > 0 && <Badge tone="amber">선수: {r.missingPrerequisiteIds.map((i) => certName.get(i)).join(', ')}</Badge>}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">난이도 <DifficultyDots level={c.difficulty} /></span>
            <span className="inline-flex items-center gap-1"><Clock className="size-3.5" /> 약 {c.estimated_study_hours}시간 <span className="text-slate-400">(서비스 추정치)</span></span>
            <span>{c.provider}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {r.matchedJobRoleIds.map((id) => <Badge key={id} tone="sky">{roleName.get(id)}</Badge>)}
          </div>
        </div>
      </div>

      <button onClick={() => setOpen((o) => !o)} className="mt-3 flex items-center gap-1 text-xs font-semibold text-brand-600" aria-expanded={open}>
        추천 이유 {open ? '접기' : '보기'} <ChevronDown className={`size-3.5 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="mt-2 grid gap-3 sm:grid-cols-[1fr_200px]">
          <ul className="space-y-1 text-sm text-slate-600">
            {r.reasons.map((x) => <li key={x} className="flex gap-1.5"><Check className="mt-0.5 size-3.5 shrink-0 text-emerald-500" />{x}</li>)}
            <li className="flex gap-1.5 text-slate-500"><Sparkles className="mt-0.5 size-3.5 shrink-0 text-brand-400" />{c.recommend_reason}</li>
            <li className="text-xs text-slate-500">응시 자격: {c.eligibility ?? '확인 필요'} · 시험 일정: {c.exam_schedule_note ?? '확인 필요 (공식 홈페이지)'}</li>
          </ul>
          <div className="space-y-1.5 rounded-xl bg-slate-50 p-3">
            {(Object.keys(BREAKDOWN_LABEL) as Array<keyof Recommendation['breakdown']>).map((k) => {
              const v = r.breakdown[k]
              const max = k === 'prerequisite' ? 10 : k === 'heldRelation' ? 15 : SCORE_LIMITS[k]
              return (
                <div key={k}>
                  <div className="flex justify-between text-[11px] text-slate-500"><span>{BREAKDOWN_LABEL[k]}</span><span className={v < 0 ? 'text-rose-600' : 'text-slate-700'}>{v > 0 ? `+${v}` : v}</span></div>
                  <div className="h-1.5 rounded-full bg-slate-200"><div className={`h-full rounded-full ${v < 0 ? 'bg-rose-400' : 'bg-brand-400'}`} style={{ width: `${Math.min(100, (Math.abs(v) / max) * 100)}%` }} /></div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Link to={`/certs/${c.id}`} className="inline-flex h-9 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">상세보기 <ExternalLink className="size-3.5" /></Link>
        <Button size="sm" className="!h-9" variant={added ? 'secondary' : 'primary'} disabled={added} loading={busy} onClick={async () => { setBusy(true); await onAdd(); setBusy(false) }}>
          {added ? <><Check className="size-4" /> 로드맵에 있음</> : <><Plus className="size-4" /> 내 로드맵에 추가</>}
        </Button>
      </div>
    </Card>
  )
}
