import { Bell, CalendarClock, CheckCheck, ClipboardList, Info, MessageSquare, PartyPopper, Trash2, TriangleAlert, Wand2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button, ButtonLink, EmptyState, PageHeader } from '../components/ui'
import type { NotificationType } from '../domain/types'
import { formatShortDate, toKstDate } from '../lib/date'
import { cn } from '../lib/cn'
import { useApp } from '../store/AppStore'

const ICON: Record<NotificationType, typeof Bell> = { study_start: Bell, overdue: TriangleAlert, exam_d7: CalendarClock, exam_d3: CalendarClock, exam_d1: CalendarClock, schedule_change: Wand2, system: Info, registration: ClipboardList, goal_complete: PartyPopper, inquiry: MessageSquare }

export default function Notifications() {
  const { data, markRead, deleteNotifications } = useApp()
  const navigate = useNavigate()
  const list = data.notifications
  const unread = list.filter((n) => !n.is_read)

  return (
    <div>
      <PageHeader
        title="알림 센터"
        sub={`읽지 않은 알림 ${unread.length}개`}
        action={<>
          <Button variant="outline" size="sm" disabled={unread.length === 0} onClick={() => void markRead(unread.map((n) => n.id))}><CheckCheck className="size-4" /> 모두 읽음</Button>
          <ButtonLink to="/settings#notifications" variant="ghost" className="!h-8 text-xs">알림 설정</ButtonLink>
        </>}
      />
      {list.length === 0 ? (
        <EmptyState icon={<Bell className="size-6" />} title="알림이 없어요" description="학습 시작, 미완료 학습, 시험 D-7·D-1, 일정 변경 알림이 여기에 표시돼요." />
      ) : (
        <ul className="space-y-2">
          {list.map((n) => {
            const Icon = ICON[n.type]
            return (
              <li key={n.id} className={cn('flex items-start gap-3 rounded-xl p-3.5 ring-1', n.is_read ? 'bg-white ring-slate-200' : 'bg-brand-50/60 ring-brand-200')}>
                <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', n.type === 'overdue' ? 'bg-rose-100 text-rose-600' : n.type.startsWith('exam') ? 'bg-amber-100 text-amber-700' : 'bg-brand-100 text-brand-600')}><Icon className="size-4" /></span>
                <button className="min-w-0 flex-1 text-left" onClick={() => { if (!n.is_read) void markRead([n.id]); if (n.link) { if (/^https?:\/\//.test(n.link)) window.open(n.link, '_blank', 'noopener'); else navigate(n.link) } }}>
                  <p className="text-sm font-semibold text-slate-800">{n.title}</p>
                  <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>
                  <p className="mt-1 text-xs text-slate-400">{formatShortDate(toKstDate(n.created_at))}</p>
                </button>
                <button onClick={() => void deleteNotifications([n.id])} className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-100 hover:text-slate-500" aria-label="알림 삭제"><Trash2 className="size-4" /></button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
