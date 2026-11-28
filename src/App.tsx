import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
import { ErrorState, Spinner } from './components/ui'
import { TermsGate } from './components/Terms'
import { useApp } from './store/AppStore'
import Landing from './pages/Landing'
import AuthCallback from './pages/AuthCallback'
import Onboarding from './pages/Onboarding'
import Dashboard from './pages/Dashboard'
import Study from './pages/Study'

// 무거운 화면(차트 등)은 지연 로딩
const Recommend = lazy(() => import('./pages/Recommend'))
const Roadmap = lazy(() => import('./pages/Roadmap'))
const CertDetail = lazy(() => import('./pages/CertDetail'))
const PlanCreate = lazy(() => import('./pages/PlanCreate'))
const PlanDetail = lazy(() => import('./pages/PlanDetail'))
const Reschedule = lazy(() => import('./pages/Reschedule'))
const CalendarPage = lazy(() => import('./pages/Calendar'))
const Stats = lazy(() => import('./pages/Stats'))
const Info = lazy(() => import('./pages/Info'))
const Notifications = lazy(() => import('./pages/Notifications'))
const Settings = lazy(() => import('./pages/Settings'))
const MyPage = lazy(() => import('./pages/MyPage'))
const Admin = lazy(() => import('./pages/Admin'))
const NotFound = lazy(() => import('./pages/NotFound'))
const Tasks = lazy(() => import('./pages/Tasks'))
const Support = lazy(() => import('./pages/Support'))
const Legal = lazy(() => import('./pages/Legal'))

function FullScreen({ children }: { children: ReactNode }) {
  return <div className="flex min-h-dvh items-center justify-center p-6"><div className="w-full max-w-md">{children}</div></div>
}

/** 로그인 + 온보딩 완료 사용자만 접근 */
function RequireUser({ children, allowNotOnboarded }: { children: ReactNode; allowNotOnboarded?: boolean }) {
  const { status, session, data, error, reload, signOut } = useApp()
  const loc = useLocation()
  if (status === 'booting' || status === 'loading') return <FullScreen><Spinner label="학습 데이터를 불러오는 중…" /></FullScreen>
  if (status === 'error')
    return (
      <FullScreen>
        <ErrorState message={error ?? '데이터를 불러오지 못했습니다.'} network={/네트워크/.test(error ?? '')} onRetry={reload} />
        <button className="mt-4 w-full text-sm text-slate-500 underline" onClick={() => void signOut()}>처음 화면으로</button>
      </FullScreen>
    )
  if (!session) return <Navigate to="/" replace state={{ from: loc.pathname }} />
  if (!allowNotOnboarded && !data.profile?.onboarded) return <Navigate to="/onboarding" replace />
  // REQ-USR-003: 약관 도입 이전 가입자는 1회 재동의 후 이용
  if (!allowNotOnboarded && data.profile?.onboarded && !data.profile.terms_agreed_at) return <TermsGate />
  return <>{children}</>
}

export default function App() {
  return (
    <Suspense fallback={<FullScreen><Spinner /></FullScreen>}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/terms" element={<Legal kind="terms" />} />
        <Route path="/privacy" element={<Legal kind="privacy" />} />
        <Route path="/onboarding" element={<RequireUser allowNotOnboarded><Onboarding /></RequireUser>} />
        <Route element={<RequireUser><AppLayout /></RequireUser>}>
          <Route path="/home" element={<Dashboard />} />
          <Route path="/recommend" element={<Recommend />} />
          <Route path="/roadmap" element={<Roadmap />} />
          <Route path="/certs/:id" element={<CertDetail />} />
          <Route path="/plan/new" element={<PlanCreate />} />
          <Route path="/plan/:planId" element={<PlanDetail />} />
          <Route path="/study" element={<Study />} />
          <Route path="/reschedule" element={<Reschedule />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/stats" element={<Stats />} />
          <Route path="/info" element={<Info />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/me" element={<MyPage />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/support" element={<Support />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}
