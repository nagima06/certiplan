import type { Grade, InquiryCategory, InquiryStatus, SkillLevel } from '../domain/types'

export const SKILL_OPTIONS: Array<{ value: SkillLevel; label: string; desc: string }> = [
  { value: 'beginner', label: '입문', desc: 'IT 기초 지식을 이제 막 공부하기 시작했어요' },
  { value: 'intermediate', label: '중급', desc: '전공 수업·프로젝트로 기본기는 갖추었어요' },
  { value: 'advanced', label: '고급', desc: '실무·심화 경험이 있고 빠르게 학습할 수 있어요' },
]
export const DAILY_OPTIONS = [30, 60, 90, 120, 180, 240]
export const SKILL_LABEL: Record<SkillLevel, string> = { beginner: '입문', intermediate: '중급', advanced: '고급' }



/** REQ-USR-004 */
export const GRADE_OPTIONS: Array<{ value: Grade; label: string }> = [
  { value: '1', label: '1학년' },
  { value: '2', label: '2학년' },
  { value: '3', label: '3학년' },
  { value: '4', label: '4학년' },
  { value: 'graduated', label: '졸업' },
]
export const GRADE_LABEL: Record<Grade, string> = { '1': '1학년', '2': '2학년', '3': '3학년', '4': '4학년', graduated: '졸업' }

/** REQ-QLT-008 */
export const INQUIRY_CATEGORY_LABEL: Record<InquiryCategory, string> = {
  cert_info_error: '자격증 정보 오류',
  app_bug: '앱 오류 제보',
  feature: '기능 제안',
  account: '계정·개인정보',
  other: '기타 문의',
}
export const INQUIRY_STATUS_LABEL: Record<InquiryStatus, { label: string; tone: 'slate' | 'brand' | 'green' | 'rose' }> = {
  received: { label: '접수됨', tone: 'slate' },
  in_progress: { label: '처리 중', tone: 'brand' },
  resolved: { label: '처리 완료', tone: 'green' },
  rejected: { label: '반려', tone: 'rose' },
}
