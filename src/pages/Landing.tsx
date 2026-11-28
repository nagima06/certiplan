import { ArrowRight, CalendarCheck2, Sparkles, Target, Wand2 } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Logo, LogoMark } from '../components/Logo'
import { Alert, Button } from '../components/ui'
import { isSupabaseConfigured } from '../lib/env'

// 미리보기(Artifact) 빌드: 외부 서버 연결과 로그인 리디렉션이 막힌 iframe 이라 Google 로그인을 쓸 수 없다
const IS_PREVIEW = import.meta.env.VITE_PREVIEW === '1'
import { useApp } from '../store/AppStore'

const FEATURES = [
  { icon: Sparkles, title: '직무 맞춤 추천', desc: '관심 직무·전공·보유 자격을 점수화해 우선순위를 설명과 함께 추천' },
  { icon: Target, title: '나만의 로드맵', desc: '선수 관계를 고려한 취득 순서와 목표 시험일 관리' },
  { icon: CalendarCheck2, title: '학습 계획 자동 생성', desc: '시험일과 하루 공부 시간에 맞춰 날짜별 학습량을 자동 배정' },
  { icon: Wand2, title: '밀린 공부 자동 재조정', desc: '못 한 공부는 남은 여유 시간에 다시 나누어 배정' },
]

export default function Landing() {
  const { status, session, data, startDemo, signInWithGoogle } = useApp()
  const navigate = useNavigate()
  const [busy, setBusy] = useState<'demo' | 'google' | null>(null)

  if (session && status === 'ready') return <Navigate to={data.profile?.onboarded ? '/home' : '/onboarding'} replace />

  return (
    <div className="min-h-dvh bg-gradient-to-b from-brand-50 via-white to-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <Logo />
      </div>
      <main className="mx-auto grid max-w-5xl items-center gap-10 px-5 pt-6 pb-16 lg:grid-cols-[1.1fr_1fr] lg:pt-16">
        <section>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-200">
            <Sparkles className="size-3.5" /> ICT 자격증 로드맵 & 학습 관리
          </span>
          <h1 className="mt-4 text-3xl leading-tight font-extrabold tracking-tight text-slate-900 sm:text-[42px] sm:leading-[1.2]">
            나에게 필요한 자격증부터,<br />
            <span className="text-brand-600">합격까지의 공부 계획까지.</span>
          </h1>
          <p className="mt-4 max-w-lg text-base text-slate-600 sm:text-lg">희망 직무에 맞는 자격증을 추천받고, 나만의 학습 로드맵을 완성하세요.</p>

          <div className="mt-8 flex max-w-sm flex-col gap-3">
            <Button
              size="lg"
              variant="outline"
              className="!h-13 !rounded-2xl text-slate-800"
              loading={busy === 'google'}
              disabled={!isSupabaseConfigured}
              onClick={async () => {
                setBusy('google')
                await signInWithGoogle()
                setBusy(null)
              }}
            >
              <GoogleIcon /> Google로 시작하기
            </Button>
            <Button
              size="lg"
              className="!h-13 !rounded-2xl"
              loading={busy === 'demo' || (busy === null && status === 'loading')}
              onClick={async () => {
                setBusy('demo')
                await startDemo()
                setBusy(null)
                navigate('/home')
              }}
            >
              데모 체험하기 <ArrowRight className="size-4" />
            </Button>
            {IS_PREVIEW ? (
              <Alert tone="brand">이 화면은 <b>미리보기</b>라서 Google 로그인을 쓸 수 없어요 (외부 서버 연결·로그인 이동이 차단된 환경). <b>데모 체험</b>으로 모든 핵심 기능을 확인할 수 있고, Google 로그인은 배포된 주소나 내 PC에서 실행할 때 동작합니다.</Alert>
            ) : !isSupabaseConfigured && (
              <Alert tone="brand">Google 로그인은 서버 설정(Supabase) 후 사용할 수 있어요. 지금은 로그인 없이 <b>데모 체험</b>으로 모든 핵심 기능을 사용할 수 있습니다.</Alert>
            )}
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-2">
          {FEATURES.map(({ icon: Icon, title, desc }) => (
            <div key={title} className="rounded-2xl bg-white p-5 shadow-card ring-1 ring-slate-200/70">
              <div className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Icon className="size-5" /></div>
              <h3 className="mt-3 font-bold text-slate-900">{title}</h3>
              <p className="mt-1 text-sm text-slate-500">{desc}</p>
            </div>
          ))}
        </section>
      </main>
      <footer className="flex items-center justify-center gap-2 pb-8 text-xs text-slate-400">
        <LogoMark className="size-4" /> CertiPlan · 정보시스템설계 팀 프로젝트 ·
        <Link to="/terms" className="underline">이용약관</Link> · <Link to="/privacy" className="underline">개인정보처리방침</Link>
      </footer>
    </div>
  )
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}
