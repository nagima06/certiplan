import { describe, expect, it } from 'vitest'
import { orderRoadmap, recommendCertifications } from '../src/domain/recommend'
import { catalog } from './helpers'

describe('자격증 추천 (시나리오 A)', () => {
  const recs = recommendCertifications({ jobRoleIds: ['data_analyst'], major: '통계학과', skillLevel: 'beginner', heldCertIds: [] }, catalog)

  it('데이터 분석가를 선택하면 데이터 관련 자격증이 상위에 온다', () => {
    const top3 = recs.slice(0, 3).map((r) => r.certification.id)
    expect(top3).toContain('adsp')
    expect(top3).toContain('sqld')
    expect(recs.map((r) => r.certification.id)).not.toContain('network2') // 무관 직무 제외
  })
  it('순위는 점수 내림차순이고 추천 이유가 있다', () => {
    for (let i = 1; i < recs.length; i++) expect(recs[i - 1].score).toBeGreaterThanOrEqual(recs[i].score)
    recs.forEach((r, i) => {
      expect(r.rank).toBe(i + 1)
      expect(r.reasons.length).toBeGreaterThan(0)
    })
  })
  it('선수 자격이 없는 입문자에게는 ADP가 ADsP보다 낮다', () => {
    const adp = recs.find((r) => r.certification.id === 'adp')!
    const adsp = recs.find((r) => r.certification.id === 'adsp')!
    expect(adp.score).toBeLessThan(adsp.score)
    expect(adp.missingPrerequisiteIds).toEqual(['adsp'])
  })
  it('보유 자격은 제외되고, 상위 자격 보유 시 하위 등급은 제외된다', () => {
    const r = recommendCertifications({ jobRoleIds: ['public_it'], major: '컴퓨터공학', skillLevel: 'intermediate', heldCertIds: ['computer1', 'info_engineer'] }, catalog)
    const ids = r.map((x) => x.certification.id)
    expect(ids).not.toContain('computer1')
    expect(ids).not.toContain('computer2')
    expect(ids).not.toContain('info_industrial')
  })
  it('선수 자격 보유 시 다음 단계 자격 점수가 오른다', () => {
    const base = recommendCertifications({ jobRoleIds: ['data_engineer'], major: '', skillLevel: 'intermediate', heldCertIds: [] }, catalog)
    const withSqld = recommendCertifications({ jobRoleIds: ['data_engineer'], major: '', skillLevel: 'intermediate', heldCertIds: ['sqld'] }, catalog)
    const s1 = base.find((r) => r.certification.id === 'sqlp')!.score
    const s2 = withSqld.find((r) => r.certification.id === 'sqlp')!.score
    expect(s2).toBeGreaterThan(s1)
  })
  it('로드맵 순서는 선수 관계를 지킨다', () => {
    const order = orderRoadmap(['adp', 'sqlp', 'adsp', 'sqld', 'info_engineer'], catalog)
    expect(order.indexOf('adsp')).toBeLessThan(order.indexOf('adp'))
    expect(order.indexOf('sqld')).toBeLessThan(order.indexOf('sqlp'))
  })
})
