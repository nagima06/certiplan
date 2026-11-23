/* eslint-disable react-refresh/only-export-components */
import type { CertCategory, UserCertStatus } from '../domain/types'

export const CATEGORY_LABEL: Record<CertCategory, string> = { national: '국가기술자격', national_private: '국가공인 민간자격', private: '민간자격' }

export const STATUS_LABEL: Record<UserCertStatus, { label: string; tone: 'slate' | 'brand' | 'green' }> = {
  planned: { label: '준비 예정', tone: 'slate' },
  studying: { label: '학습 중', tone: 'brand' },
  acquired: { label: '취득 완료', tone: 'green' },
}

/** 검증되지 않은 정보는 임의로 만들지 않고 '확인 필요'로 표시 */
export function NeedsCheck({ value }: { value: string | null | undefined }) {
  return value ? <>{value}</> : <span className="font-medium text-amber-700">확인 필요</span>
}
