import { ArrowDown, ArrowUp, Award, CalendarPlus, ChevronRight, Flag, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Badge, Button, ButtonLink, Card, DifficultyDots, EmptyState, Field, Input, Modal, PageHeader, ProgressBar, SectionTitle } from '../components/ui'
import { planProgress } from '../domain/stats'
import { STATUS_LABEL } from '../components/certInfo'
import type { UserCertification } from '../domain/types'
import { dDayLabel, formatKoreanDate, isValidDate } from '../lib/date'
import { cn } from '../lib/cn'
import { useApp, useDerived } from '../store/AppStore'

export default function Roadmap() {
  const { data, today, updateUserCerts, removeUserCert, archivePlan } = useApp()
  const { certById, planByUc } = useDerived()
  const [acquireTarget, setAcquireTarget] = useState<UserCertification | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<UserCertification | null>(null)
  const [dateTarget, setDateTarget] = useState<UserCertification | null>(null)

  const active = data.userCerts.filter((u) => u.status !== 'acquired').sort((a, b) => a.priority - b.priority)
  const acquired = data.userCerts.filter((u) => u.status === 'acquired').sort((a, b) => (b.acquired_at ?? '').localeCompare(a.acquired_at ?? ''))
  const total = data.userCerts.length
  const roadmapPct = total ? (acquired.length / total) * 100 : 0

  async function move(i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= active.length) return
    const next = [...active]
    ;[next[i], next[j]] = [next[j], next[i]]
    await updateUserCerts(next.map((u, k) => ({ ...u, priority: k + 1 })))
  }

  return (
    <div>
      <PageHeader title="자격증 로드맵" sub="우선순위에 따라 취득 순서를 관리하세요." action={<ButtonLink to="/recommend" variant="secondary"><Plus className="size-4" /> 자격증 추가</ButtonLink>} />

      {total === 0 ? (
        <EmptyState icon={<Flag className="size-6" />} title="로드맵이 비어 있어요" description="추천 화면에서 자격증을 추가해 나만의 로드맵을 만들어 보세요." action={<ButtonLink to="/recommend">추천 받기</ButtonLink>} />
      ) : (
        <>
          <Card className="mb-6">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-800">로드맵 진행률</span>
              <span className="text-slate-500">{acquired.length} / {total} 취득</span>
            </div>
            <ProgressBar value={roadmapPct} className="mt-2" tone="green" />
            <div className="scrollbar-none mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
              {[...acquired].reverse().concat(active).map((u, i, arr) => (
                <span key={u.id} className="flex shrink-0 items-center gap-1.5">
                  <span className={cn('rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1', u.status === 'acquired' ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : u.status === 'studying' ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-600 ring-slate-200')}>
                    {u.status === 'acquired' && '✓ '}{certById.get(u.certification_id)?.short_name}
                  </span>
                  {i < arr.length - 1 && <ChevronRight className="size-4 text-slate-300" />}
                </span>
              ))}
            </div>
          </Card>

          <SectionTitle title="준비 순서" sub="화살표로 우선순위를 바꿀 수 있어요" />
          {active.length === 0 ? (
            <p className="rounded-xl bg-white p-4 text-sm text-slate-500 ring-1 ring-slate-200">준비 중인 자격증이 없어요. 모두 취득했어요! 🎉</p>
          ) : (
            <ol className="relative space-y-3 border-l-2 border-dashed border-brand-200 pl-5">
              {active.map((u, i) => {
                const c = certById.get(u.certification_id)
                const plan = planByUc.get(u.id)
                const pr = plan ? planProgress(plan, data.tasks) : null
                return (
                  <li key={u.id} className="relative">
                    <span className="absolute top-5 -left-[31px] flex size-5 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white ring-4 ring-slate-50">{i + 1}</span>
                    <Card>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link to={`/certs/${u.certification_id}`} className="font-bold text-slate-900 hover:text-brand-700">{c?.name ?? u.certification_id}</Link>
                            <Badge tone={STATUS_LABEL[u.status].tone}>{STATUS_LABEL[u.status].label}</Badge>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                            {c && <span className="inline-flex items-center gap-1">난이도 <DifficultyDots level={c.difficulty} /></span>}
                            {u.target_exam_date ? <span>목표 시험일 {formatKoreanDate(u.target_exam_date, false)} <b className="text-rose-600">{dDayLabel(today, u.target_exam_date)}</b></span> : <span>목표 시험일 미설정</span>}
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col">
                          <button onClick={() => move(i, -1)} disabled={i === 0} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30" aria-label="우선순위 올리기"><ArrowUp className="size-4" /></button>
                          <button onClick={() => move(i, 1)} disabled={i === active.length - 1} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30" aria-label="우선순위 내리기"><ArrowDown className="size-4" /></button>
                        </div>
                      </div>
                      {pr && (
                        <div className="mt-3">
                          <div className="flex justify-between text-xs text-slate-500"><span>학습 진도</span><span>{pr.percent}%</span></div>
                          <ProgressBar value={pr.percent} className="mt-1" />
                        </div>
                      )}
                      <div className="mt-4 flex flex-wrap gap-2">
                        {plan ? (
                          <ButtonLink to={`/plan/${plan.id}`} variant="secondary" className="!h-9">학습 계획 보기{plan.status === 'paused' ? ' (일시 중지)' : plan.status === 'completed' ? ' (목표 완료)' : ''}</ButtonLink>
                        ) : (
                          <ButtonLink to={`/plan/new?uc=${u.id}`} className="!h-9"><CalendarPlus className="size-4" /> 학습 계획 만들기</ButtonLink>
                        )}
                        <Button size="sm" variant="outline" className="!h-9" onClick={() => setDateTarget(u)}>시험일 설정</Button>
                        <Button size="sm" variant="outline" className="!h-9" onClick={() => setAcquireTarget(u)}><Award className="size-4" /> 취득 완료</Button>
                        <Button size="sm" variant="ghost" className="!h-9 text-rose-600" onClick={() => setDeleteTarget(u)} aria-label="삭제"><Trash2 className="size-4" /></Button>
                      </div>
                    </Card>
                  </li>
                )
              })}
            </ol>
          )}

          <section className="mt-8">
            <SectionTitle title="자격증 취득 현황" sub={`취득 ${acquired.length}개`} />
            {acquired.length === 0 ? (
              <p className="rounded-xl bg-white p-4 text-sm text-slate-500 ring-1 ring-slate-200">아직 취득 완료로 표시한 자격증이 없어요.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {acquired.map((u) => (
                  <li key={u.id} className="flex items-center justify-between gap-2 rounded-xl bg-white p-3.5 ring-1 ring-emerald-200">
                    <span className="flex items-center gap-2"><Award className="size-5 text-emerald-500" /><span><span className="block text-sm font-semibold text-slate-800">{certById.get(u.certification_id)?.name}</span><span className="text-xs text-slate-500">{u.acquired_at ? `${formatKoreanDate(u.acquired_at, false)} 취득` : ''}</span></span></span>
                    <Button size="sm" variant="ghost" onClick={() => void updateUserCerts([{ ...u, status: 'planned', acquired_at: null, priority: active.length + 1 }])}>취득 취소</Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <AcquireModal target={acquireTarget} onClose={() => setAcquireTarget(null)} onSave={async (date) => {
        if (!acquireTarget) return
        if (await updateUserCerts([{ ...acquireTarget, status: 'acquired', acquired_at: date }])) {
          // 자격증 취득은 '목표 완료'와 다른 상태 — 진행 중·일시 중지 계획은 '보관'으로 바꿔 학습 대상에서 제외 (기록 유지)
          const plan = data.plans.find((x) => x.user_certification_id === acquireTarget.id && (x.status === 'active' || x.status === 'paused'))
          if (plan) await archivePlan(plan, '자격증 취득으로 학습 계획을 보관했습니다.')
          setAcquireTarget(null)
        }
      }} today={today} />
      <ExamDateModal target={dateTarget} onClose={() => setDateTarget(null)} hasPlan={!!(dateTarget && planByUc.get(dateTarget.id))} planId={dateTarget ? planByUc.get(dateTarget.id)?.id : undefined} today={today} onSave={async (date) => {
        if (!dateTarget) return
        if (await updateUserCerts([{ ...dateTarget, target_exam_date: date }])) setDateTarget(null)
      }} />
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="로드맵에서 삭제" footer={<><Button variant="ghost" onClick={() => setDeleteTarget(null)}>취소</Button><Button variant="danger" onClick={async () => { if (deleteTarget && (await removeUserCert(deleteTarget.id))) setDeleteTarget(null) }}>삭제</Button></>}>
        <p className="text-sm text-slate-600"><b>{deleteTarget && certById.get(deleteTarget.certification_id)?.name}</b>을(를) 로드맵에서 삭제합니다. 연결된 학습 계획과 학습 기록도 함께 삭제되며 되돌릴 수 없어요.</p>
      </Modal>
    </div>
  )
}

function AcquireModal({ target, onClose, onSave, today }: { target: UserCertification | null; onClose: () => void; onSave: (d: string) => Promise<void>; today: string }) {
  const [date, setDate] = useState(today)
  const [busy, setBusy] = useState(false)
  const valid = isValidDate(date) && date <= today
  return (
    <Modal open={!!target} onClose={onClose} title="취득 완료로 표시" footer={<><Button variant="ghost" onClick={onClose}>취소</Button><Button disabled={!valid} loading={busy} onClick={async () => { setBusy(true); await onSave(date); setBusy(false) }}>저장</Button></>}>
      <Field label="취득일" htmlFor="acq" error={valid ? undefined : '오늘 이전 날짜를 입력하세요'}>
        <Input id="acq" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <p className="mt-3 text-xs text-slate-500">취득 완료한 자격증은 추천에서 제외되고, 다음 단계 자격증 추천 점수가 올라가요. 진행 중인 학습 계획은 기록으로 남아요.</p>
    </Modal>
  )
}

function ExamDateModal({ target, onClose, onSave, today, hasPlan, planId }: { target: UserCertification | null; onClose: () => void; onSave: (d: string | null) => Promise<void>; today: string; hasPlan: boolean; planId?: string }) {
  const [date, setDate] = useState('')
  const [busy, setBusy] = useState(false)
  const valid = date === '' || (isValidDate(date) && date > today)
  return (
    <Modal open={!!target} onClose={onClose} title="목표 시험일 설정" footer={<><Button variant="ghost" onClick={onClose}>취소</Button><Button disabled={!valid || hasPlan} loading={busy} onClick={async () => { setBusy(true); await onSave(date || null); setBusy(false) }}>저장</Button></>}>
      {hasPlan ? (
        <Alert tone="brand" title="학습 계획이 있는 자격증이에요">
          시험일을 바꾸면 학습 계획도 다시 계산해야 해요.
          <ButtonLink to={`/plan/${planId}?replan=1`} className="mt-2 !h-9">시험일 변경 및 재계산</ButtonLink>
        </Alert>
      ) : (
        <>
          <Field label="목표 시험일" htmlFor="exam" error={valid ? undefined : '오늘 이후 날짜를 입력하세요'} hint={`현재: ${target?.target_exam_date ?? '미설정'}`}>
            <Input id="exam" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <p className="mt-3 text-xs text-slate-500">실제 시험 시행일은 공식 홈페이지에서 확인 후 입력하세요. 비워 두고 저장하면 시험일이 해제돼요.</p>
        </>
      )}
    </Modal>
  )
}
