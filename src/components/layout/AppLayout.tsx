import { BarChart3, Bell, BookOpenCheck, Briefcase, CalendarDays, Home, ListTodo, LogOut, Map, MessageSquareWarning, Settings, ShieldCheck, Sparkles, User, Wand2 } from 'lucide-react'
import { Suspense } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { cn } from '../../lib/cn'
import { useApp } from '../../store/AppStore'
import { Logo } from '../Logo'
import { Spinner } from '../ui'

const TABS = [
  { to: '/home', label: '홈', icon: Home },
  { to: '/roadmap', label: '로드맵', icon: Map },
  { to: '/study', label: '학습', icon: BookOpenCheck },
  { to: '/calendar', label: '캘린더', icon: CalendarDays },
  { to: '/me', label: '마이', icon: User },
]

const SIDE = [
  { to: '/home', label: '대시보드', icon: Home },
  { to: '/recommend', label: '자격증 추천', icon: Sparkles },
  { to: '/roadmap', label: '내 로드맵', icon: Map },
  { to: '/study', label: '오늘의 학습', icon: BookOpenCheck },
  { to: '/tasks', label: '미완료·학습 이력', icon: ListTodo },
  { to: '/reschedule', label: '일정 재조정', icon: Wand2 },
  { to: '/calendar', label: '학습 캘린더', icon: CalendarDays },
  { to: '/stats', label: '학습 통계', icon: BarChart3 },
  { to: '/info', label: '자격증·채용 정보', icon: Briefcase },
  { to: '/notifications', label: '알림', icon: Bell },
  { to: '/support', label: '문의·오류 제보', icon: MessageSquareWarning },
  { to: '/settings', label: '설정', icon: Settings },
]

export function AppLayout() {
  const { data, session, signOut } = useApp()
  const navigate = useNavigate()
  const unread = data.notifications.filter((n) => !n.is_read).length
  const isAdmin = data.profile?.role === 'admin'

  return (
    <div className="min-h-dvh lg:flex">
      {/* 데스크톱 사이드바 */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-slate-200 bg-white px-3 py-5 lg:flex">
        <div className="px-3"><Logo /></div>
        {session?.mode === 'demo' && <p className="mx-3 mt-3 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800">데모 모드 · 데이터는 이 브라우저에만 저장</p>}
        <nav className="mt-5 flex-1 space-y-0.5 overflow-y-auto" aria-label="주 메뉴">
          {SIDE.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => cn('flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors', isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50')}>
              <Icon className="size-[18px]" />
              <span className="flex-1">{label}</span>
              {to === '/notifications' && unread > 0 && <span className="rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white">{unread}</span>}
            </NavLink>
          ))}
          {isAdmin && (
            <NavLink to="/admin" className={({ isActive }) => cn('flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium', isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50')}>
              <ShieldCheck className="size-[18px]" /> 관리자
            </NavLink>
          )}
        </nav>
        <div className="mt-3 border-t border-slate-100 pt-3">
          <div className="px-3 text-sm font-semibold text-slate-800">{data.profile?.name || '사용자'}</div>
          <div className="truncate px-3 text-xs text-slate-500">{session?.mode === 'demo' ? '데모 계정' : session?.email}</div>
          <button onClick={async () => { await signOut(); navigate('/') }} className="mt-2 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-500 hover:bg-slate-50">
            <LogOut className="size-4" /> {session?.mode === 'demo' ? '데모 종료' : '로그아웃'}
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* 모바일 상단바 */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/70 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <Logo />
          <div className="flex items-center gap-1">
            {session?.mode === 'demo' && <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">데모</span>}
            <NavLink to="/notifications" className="relative rounded-xl p-2 text-slate-600 hover:bg-slate-100" aria-label={`알림 ${unread}개`}>
              <Bell className="size-5" />
              {unread > 0 && <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}
            </NavLink>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">
          <Suspense fallback={<Spinner />}>
            <Outlet />
          </Suspense>
        </main>

        {/* 모바일 하단 탭 */}
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden" aria-label="하단 탭">
          <div className="mx-auto grid max-w-lg grid-cols-5">
            {TABS.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium', isActive ? 'text-brand-600' : 'text-slate-500')}>
                <Icon className="size-[22px]" />
                {label}
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    </div>
  )
}
