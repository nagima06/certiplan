import type { SkillLevel } from '../domain/types'

export const SKILL_OPTIONS: Array<{ value: SkillLevel; label: string; desc: string }> = [
  { value: 'beginner', label: '입문', desc: 'IT 기초 지식을 이제 막 공부하기 시작했어요' },
  { value: 'intermediate', label: '중급', desc: '전공 수업·프로젝트로 기본기는 갖추었어요' },
  { value: 'advanced', label: '고급', desc: '실무·심화 경험이 있고 빠르게 학습할 수 있어요' },
]
export const DAILY_OPTIONS = [30, 60, 90, 120, 180, 240]
export const SKILL_LABEL: Record<SkillLevel, string> = { beginner: '입문', intermediate: '중급', advanced: '고급' }
