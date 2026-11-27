import { Award, BarChart3, Bell, Briefcase, ChevronRight, ListTodo, LogOut, MessageSquareWarning, Settings, ShieldCheck, Sparkles, Wand2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Badge, Card } from '../components/ui'
import { GRADE_LABEL, SKILL_LABEL } from '../data/options'
import { formatMinutes } from '../lib/date'
import { useApp } from '../store/AppStore'

export default function MyPage() {
  const { data, session, catalog, signOut } = useApp()
  const navigate = useNavigate()
  const p = data.profile!
  const roleName = new Map(catalog.jobRoles.map((r) => [r.id, r.name]))
  const acquired = data.userCerts.filter((u) => u.status === 'acquired').length
  const unread = data.notifications.filter((n) => !n.is_read).length
  const items = [
    { to: '/stats', icon: BarChart3, label: '학습 통계·주간 리포트' },
    { to: '/tasks', icon: ListTodo, label: '미완료 학습·학습 이력' },
    { to: '/roadmap', icon: Award, label: '자격증 취득 현황', badge: `${acquired}개 취득` },
    { to: '/recommend', icon: Sparkles, label: '자격증 추천' },
    { to: '/reschedule', icon: Wand2, label: '일정 재조정·변경 이력' },
    { to: '/info?tab=jobs', icon: Briefcase, label: '채용 정보·직무 요구 역량' },
    { to: '/notifications', icon: Bell, label: '알림 센터', badge: unread ? `${unread}` : undefined },
    { to: '/support', icon: MessageSquareWarning, label: '문의·오류 제보', badge: data.inquiries.filter((q) => q.status === 'resolved' || q.status === 'rejected').length ? '답변 있음' : undefined },
    { to: '/settings', icon: Settings, label: '설정' },
    ...(p.role === 'admin' ? [{ to: '/admin', icon: ShieldCheck, label: '관리자: 자격증·채용 데이터 관리' }] : []),
  ]
  return (
    <div className="space-y-5">
      <Card>
        <div className="flex items-center gap-4">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-brand-600 text-xl font-bold text-white">{p.name.slice(0, 1) || '?'}</div>
          <div className="min-w-0">
            <p className="text-lg font-bold text-slate-900">{p.name}</p>
            <p className="truncate text-sm text-slate-500">{session?.mode === 'demo' ? '데모 계정' : session?.email} · {p.major}{p.grade ? ` · ${GRADE_LABEL[p.grade]}` : ''}</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              <Badge tone="brand">역량 {SKILL_LABEL[p.skill_level]}</Badge>
              <Badge tone="slate">하루 {formatMinutes(p.daily_study_minutes)}</Badge>
              {p.primary_job_role_id && <Badge tone="amber">★ {roleName.get(p.primary_job_role_id)}</Badge>}
              {data.jobRoleIds.filter((id) => id !== p.primary_job_role_id).map((id) => <Badge key={id} tone="sky">{roleName.get(id)}</Badge>)}
            </div>
          </div>
        </div>
      </Card>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
        {items.map(({ to, icon: Icon, label, badge }) => (
          <li key={to}>
            <Link to={to} className="flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50">
              <Icon className="size-5 text-slate-500" />
              <span className="flex-1 text-sm font-medium text-slate-800">{label}</span>
              {badge && <span className="text-xs text-slate-500">{badge}</span>}
              <ChevronRight className="size-4 text-slate-300" />
            </Link>
          </li>
        ))}
        <li>
          <button onClick={async () => { await signOut(); navigate('/') }} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50">
            <LogOut className="size-5 text-slate-500" /><span className="text-sm font-medium text-slate-800">{session?.mode === 'demo' ? '데모 종료' : '로그아웃'}</span>
          </button>
        </li>
      </ul>
    </div>
  )
}
