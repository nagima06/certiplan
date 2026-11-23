import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ErrorState, Spinner } from '../components/ui'
import { getSupabase } from '../lib/supabase'
import { useApp } from '../store/AppStore'

// OAuth 리다이렉트 처리 — supabase-js 가 URL 의 code 를 세션으로 교환한다(detectSessionInUrl).
export default function AuthCallback() {
  const { status, data } = useApp()
  const navigate = useNavigate()
  const params = new URLSearchParams(window.location.search + window.location.hash.replace('#', '&'))
  const urlError = params.get('error_description') || params.get('error')
  const [timeout, setTimedOut] = useState(false)

  useEffect(() => {
    if (status === 'ready') navigate(data.profile?.onboarded ? '/home' : '/onboarding', { replace: true })
  }, [status, data.profile?.onboarded, navigate])

  useEffect(() => {
    const id = window.setTimeout(() => setTimedOut(true), 12000)
    return () => window.clearTimeout(id)
  }, [])

  const failed = urlError || !getSupabase() || (timeout && status !== 'ready') || status === 'signed_out'
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-md">
        {failed && status !== 'loading' ? (
          <>
            <ErrorState message={urlError ? `로그인에 실패했어요: ${urlError}` : 'Google 로그인을 완료하지 못했어요. 다시 시도해 주세요.'} />
            <Link to="/" className="mt-4 block text-center text-sm font-semibold text-brand-600">처음 화면으로 돌아가기</Link>
          </>
        ) : (
          <Spinner label="로그인 처리 중…" />
        )}
      </div>
    </div>
  )
}
