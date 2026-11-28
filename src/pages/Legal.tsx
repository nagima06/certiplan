// 공개 약관·개인정보처리방침 페이지 (로그인 없이 열람) — Google OAuth 동의 화면 브랜딩 링크용, REQ-USR-003
import { Link } from 'react-router-dom'
import { Logo } from '../components/Logo'
import { PRIVACY_TERMS, SERVICE_TERMS, TERMS_VERSION } from '../components/Terms'

const PRIVACY_DETAIL = [
  '처리 위탁·보관: 데이터는 Supabase(PostgreSQL)에 저장되며, 행 단위 접근 제어(RLS)로 본인 데이터만 조회·수정할 수 있습니다.',
  '제3자 제공: 법령에 따른 경우를 제외하고 개인정보를 제3자에게 제공하지 않습니다.',
  '이용자 권리: 앱의 설정 화면에서 언제든지 학습 데이터 삭제 또는 회원 탈퇴(계정·기록 즉시 삭제)를 할 수 있습니다.',
  '문의: 앱의 “문의·오류 제보” 메뉴로 요청할 수 있습니다.',
]

export default function Legal({ kind }: { kind: 'terms' | 'privacy' }) {
  const title = kind === 'terms' ? '서비스 이용약관' : '개인정보처리방침'
  const items = kind === 'terms' ? SERVICE_TERMS : [...PRIVACY_TERMS, ...PRIVACY_DETAIL]
  return (
    <div className="min-h-dvh bg-slate-50">
      <div className="mx-auto max-w-2xl px-5 py-8">
        <Link to="/"><Logo /></Link>
        <article className="mt-6 rounded-3xl bg-white p-6 shadow-card ring-1 ring-slate-200/70 sm:p-8">
          <h1 className="text-2xl font-bold text-slate-900">CertiPlan {title}</h1>
          <p className="mt-1 text-sm text-slate-500">버전 {TERMS_VERSION} · 정보시스템설계 팀 프로젝트(학습용 서비스)</p>
          <ol className="mt-6 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-slate-700">
            {items.map((t) => <li key={t}>{t}</li>)}
          </ol>
          <div className="mt-8 flex gap-4 text-sm">
            <Link to={kind === 'terms' ? '/privacy' : '/terms'} className="font-semibold text-brand-600">{kind === 'terms' ? '개인정보처리방침' : '서비스 이용약관'} 보기</Link>
            <Link to="/" className="text-slate-500">홈으로</Link>
          </div>
        </article>
      </div>
    </div>
  )
}
