// 규칙 기반 자격증 추천 엔진
// 총점(최대 100) = 직무 연관성(0~50) + 전공 적합도(0~15) + 역량-난이도 적합도(0~20)
//                + 보유 자격 연계(-30~+15) + 선수 지식 보정(-10~0)
import type { Catalog, Certification, SkillLevel } from './types'

export interface RecommendInput {
  jobRoleIds: string[]
  /** REQ-JOB-002: 대표 희망 직무 1개. 있으면 이 직무의 연관도를 그대로, 다른 관심 직무는 85%만 반영 */
  primaryJobRoleId?: string | null
  major: string
  skillLevel: SkillLevel
  heldCertIds: string[] // 취득 완료한 자격증
}

export interface ScoreBreakdown {
  jobRelevance: number
  majorFit: number
  skillFit: number
  heldRelation: number
  prerequisite: number
}

export interface Recommendation {
  certification: Certification
  score: number
  rank: number
  breakdown: ScoreBreakdown
  reasons: string[]
  matchedJobRoleIds: string[]
  missingPrerequisiteIds: string[]
}

const SKILL_IDEAL_DIFFICULTY: Record<SkillLevel, number> = { beginner: 2, intermediate: 3, advanced: 4 }
const SKILL_LABEL: Record<SkillLevel, string> = { beginner: '입문', intermediate: '중급', advanced: '고급' }
const GENERIC_ICT_KEYWORDS = ['컴퓨터', '소프트웨어', '정보', '전산', 'IT', '데이터', '전자', '통신', '보안', '인공지능']
const ICT_CORE_CERTS = new Set(['info_engineer', 'info_industrial', 'sqld', 'sqlp', 'linux2', 'network2', 'info_security', 'bigdata'])

export const SCORE_LIMITS = { jobRelevance: 50, majorFit: 15, skillFit: 20, heldRelation: 15, prerequisite: 0 } as const

function normalize(s: string): string {
  return s.replace(/\s+/g, '').toLowerCase()
}

export function recommendCertifications(input: RecommendInput, catalog: Catalog): Recommendation[] {
  const roleNames = new Map(catalog.jobRoles.map((r) => [r.id, r.name]))
  const certNames = new Map(catalog.certifications.map((c) => [c.id, c.short_name || c.name]))
  const held = new Set(input.heldCertIds)
  const major = normalize(input.major)
  const results: Omit<Recommendation, 'rank'>[] = []

  for (const cert of catalog.certifications) {
    if (!cert.is_active || held.has(cert.id)) continue

    // 상위 등급 자격을 이미 보유했다면 하위 등급은 추천하지 않는다.
    const supersededBy = catalog.relations.find(
      (r) => r.relation === 'supersedes' && r.related_id === cert.id && held.has(r.certification_id),
    )
    if (supersededBy) continue

    const reasons: string[] = []

    // 1) 직무 연관성
    const roleIds = input.primaryJobRoleId && !input.jobRoleIds.includes(input.primaryJobRoleId) ? [input.primaryJobRoleId, ...input.jobRoleIds] : input.jobRoleIds
    const relevances = catalog.certJobRoles.filter(
      (m) => m.certification_id === cert.id && roleIds.includes(m.job_role_id),
    )
    if (roleIds.length > 0 && relevances.length === 0) continue // 선택 직무와 무관하면 제외
    const weight = (r: { job_role_id: string; relevance_score: number }) =>
      input.primaryJobRoleId && r.job_role_id !== input.primaryJobRoleId ? Math.round(r.relevance_score * 0.85) : r.relevance_score
    const sortedRel = [...relevances].sort((a, b) => weight(b) - weight(a))
    const maxRel = sortedRel[0] ? weight(sortedRel[0]) : 40
    let jobRelevance = Math.round(maxRel * 0.45)
    if (sortedRel.length >= 2) jobRelevance += Math.min(5, (sortedRel.length - 1) * 3)
    jobRelevance = Math.min(SCORE_LIMITS.jobRelevance, jobRelevance)
    if (sortedRel.length > 0) {
      const names = sortedRel.map((r) => roleNames.get(r.job_role_id) ?? r.job_role_id)
      const isPrimary = input.primaryJobRoleId === sortedRel[0].job_role_id
      reasons.push(
        `${isPrimary ? '대표 희망 직무' : '관심 직무'} '${names[0]}'와 연관성이 ${maxRel >= 85 ? '매우 높습니다' : maxRel >= 65 ? '높습니다' : '있습니다'} (연관도 ${sortedRel[0].relevance_score}/100)` +
          (names.length > 1 ? `. ${names.slice(1).join(', ')} 직무에도 활용됩니다.` : '.'),
      )
    }

    // 2) 전공 적합도
    let majorFit = 3
    if (major) {
      const hit = cert.major_keywords.find((k) => major.includes(normalize(k)))
      if (hit) {
        majorFit = SCORE_LIMITS.majorFit
        reasons.push(`전공(${input.major})과 관련된 '${hit}' 분야 자격증입니다.`)
      } else if (GENERIC_ICT_KEYWORDS.some((k) => major.includes(normalize(k))) && ICT_CORE_CERTS.has(cert.id)) {
        majorFit = 8
        reasons.push('ICT 계열 전공 지식을 활용할 수 있습니다.')
      }
    }

    // 3) 역량-난이도 적합도
    const ideal = SKILL_IDEAL_DIFFICULTY[input.skillLevel]
    const gap = cert.difficulty - ideal
    const skillFit = Math.max(0, SCORE_LIMITS.skillFit - Math.abs(gap) * 6)
    if (gap === 0) reasons.push(`현재 역량 수준(${SKILL_LABEL[input.skillLevel]})에 알맞은 난이도입니다.`)
    else if (gap > 0) reasons.push(`현재 역량 대비 난이도가 높아 충분한 학습 기간이 필요합니다 (난이도 ${cert.difficulty}/5).`)
    else reasons.push(`난이도가 낮아 단기간에 취득할 수 있습니다 (난이도 ${cert.difficulty}/5).`)

    // 4) 보유 자격 연계
    let heldRelation = 0
    const prereqs = catalog.relations.filter((r) => r.relation === 'prerequisite' && r.certification_id === cert.id)
    const heldPrereqs = prereqs.filter((p) => held.has(p.related_id))
    if (heldPrereqs.length > 0) {
      heldRelation += SCORE_LIMITS.heldRelation
      reasons.push(`보유한 ${heldPrereqs.map((p) => certNames.get(p.related_id)).join(', ')}의 다음 단계 자격증입니다.`)
    }
    // 이 자격증이 다른 보유 자격의 선수 과정이면 이미 학습한 내용이 많다 → 감점
    const isPrereqOfHeld = catalog.relations.some(
      (r) => r.relation === 'prerequisite' && r.related_id === cert.id && held.has(r.certification_id),
    )
    if (isPrereqOfHeld) {
      heldRelation -= 30
      reasons.push('이미 보유한 상위 자격과 학습 범위가 겹칩니다.')
    }

    // 5) 선수 지식 보정
    const missingPrereqs = prereqs.filter((p) => !held.has(p.related_id)).map((p) => p.related_id)
    let prerequisite = 0
    if (missingPrereqs.length > 0) {
      prerequisite = input.skillLevel === 'beginner' ? -10 : input.skillLevel === 'intermediate' ? -5 : 0
      reasons.push(`${missingPrereqs.map((id) => certNames.get(id)).join(', ')}를 먼저 학습하면 효율적입니다.`)
    }

    const breakdown: ScoreBreakdown = { jobRelevance, majorFit, skillFit, heldRelation, prerequisite }
    const score = Math.max(0, Math.min(100, jobRelevance + majorFit + skillFit + heldRelation + prerequisite))
    results.push({
      certification: cert,
      score,
      breakdown,
      reasons,
      matchedJobRoleIds: sortedRel.map((r) => r.job_role_id),
      missingPrerequisiteIds: missingPrereqs,
    })
  }

  results.sort(
    (a, b) =>
      b.score - a.score ||
      a.certification.difficulty - b.certification.difficulty ||
      a.certification.estimated_study_hours - b.certification.estimated_study_hours,
  )
  return results.map((r, i) => ({ ...r, rank: i + 1 }))
}

/**
 * 로드맵 순서 계산: 선수 관계를 지키는 위상 정렬.
 * 선수 조건이 충족된 후보 중 '난이도 낮음 → 점수 높음' 순으로 꺼내 쉬운 자격부터 단계적으로 쌓는다.
 */
export function orderRoadmap(certIds: string[], catalog: Catalog, scores: Record<string, number> = {}): string[] {
  const set = new Set(certIds)
  const certById = new Map(catalog.certifications.map((c) => [c.id, c]))
  const prereqOf = new Map<string, string[]>()
  for (const id of certIds) {
    prereqOf.set(
      id,
      catalog.relations
        .filter((r) => r.relation === 'prerequisite' && r.certification_id === id && set.has(r.related_id))
        .map((r) => r.related_id),
    )
  }
  const done = new Set<string>()
  const order: string[] = []
  while (order.length < certIds.length) {
    const ready = certIds.filter((id) => !done.has(id) && (prereqOf.get(id) ?? []).every((p) => done.has(p)))
    const pool = ready.length > 0 ? ready : certIds.filter((id) => !done.has(id)) // 순환 방어
    pool.sort((a, b) => {
      const ca = certById.get(a)
      const cb = certById.get(b)
      return (ca?.difficulty ?? 3) - (cb?.difficulty ?? 3) || (scores[b] ?? 0) - (scores[a] ?? 0)
    })
    const next = pool[0]
    done.add(next)
    order.push(next)
  }
  return order
}
