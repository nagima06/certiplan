// Web Push 발송 함수 (Deno, Supabase Edge Functions)
// 호출: 스케줄러(pg_cron + pg_net) 또는 관리자. 인증: Authorization: Bearer <CRON_SECRET>
// 동작: 오늘(KST) 미완료 학습이 있는 사용자에게 '학습 시작' 푸시, 지난 미완료 학습이 있으면 '미완료' 푸시.
// 필요 Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET
// (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 는 런타임에 자동 주입 — 브라우저에 절대 노출하지 않음)
// ⚠ 이 함수는 저장소 개발 환경에서 실제 발송까지 검증하지 못했습니다. 배포 후 README 의 절차로 테스트하세요.
// 일시 중지·완료·보관된 계획의 작업은 study_plans.status = 'active' 필터로 제외된다 (REQ-PLN-010, REQ-PRG-004).
// 발송 결과는 push_delivery_log 에 sent / failed / expired 로 기록된다 (REQ-QLT-007, 마이그레이션 20261127000000 필요).
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import webpush from 'npm:web-push@3.6.7'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET')
  if (!secret || req.headers.get('Authorization') !== `Bearer ${secret}`) return json({ error: 'unauthorized' }, 401)

  const pub = Deno.env.get('VAPID_PUBLIC_KEY')
  const priv = Deno.env.get('VAPID_PRIVATE_KEY')
  const subject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com'
  if (!pub || !priv) return json({ sent: 0, message: 'VAPID 키가 설정되지 않아 발송하지 않았습니다.' }, 503)
  webpush.setVapidDetails(subject, pub, priv)

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date())

  const { data: subs, error } = await sb.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth')
  if (error) return json({ error: error.message }, 500)

  let sent = 0
  let removed = 0
  let failed = 0
  const byUser = new Map<string, typeof subs>()
  for (const s of subs ?? []) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s])

  for (const [userId, list] of byUser) {
    const { data: prof } = await sb.from('profiles').select('notification_settings').eq('id', userId).maybeSingle()
    if (prof?.notification_settings?.inApp === false) continue
    const { data: tasks } = await sb.from('study_tasks').select('scheduled_date, estimated_minutes, plan_id, study_plans!inner(status)').eq('user_id', userId).eq('status', 'pending').lte('scheduled_date', today).eq('study_plans.status', 'active')
    const todayTasks = (tasks ?? []).filter((t) => t.scheduled_date === today)
    const overdue = (tasks ?? []).filter((t) => t.scheduled_date < today)
    const messages: Array<{ title: string; body: string; link: string; key: string }> = []
    if (todayTasks.length) messages.push({ title: '오늘의 학습을 시작해 볼까요?', body: `오늘 예정된 학습 ${todayTasks.length}건이 있어요.`, link: '/study', key: `push:study_start:${today}` })
    if (overdue.length && prof?.notification_settings?.overdue !== false) messages.push({ title: '미완료 학습이 있어요', body: `지난 학습 ${overdue.length}건을 남은 일정에 재배분할 수 있어요.`, link: '/reschedule', key: `push:overdue:${today}` })

    for (const msg of messages) {
      // 같은 날 같은 알림은 한 번만 (notifications.dedupe_key 유니크 제약 활용)
      const { data: inserted } = await sb.from('notifications').upsert({ user_id: userId, title: msg.title, message: msg.body, type: msg.key.includes('overdue') ? 'overdue' : 'study_start', dedupe_key: msg.key, link: msg.link }, { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true }).select('id')
      if (!inserted?.length) continue
      for (const s of list) {
        // REQ-QLT-007: 같은 구독에 같은 알림이 이미 '발송 성공'이면 다시 보내지 않음 (재시도·중복 실행 대비)
        const { data: already } = await sb.from('push_delivery_log').select('id').eq('subscription_id', s.id).eq('dedupe_key', msg.key).eq('status', 'sent').limit(1)
        if (already?.length) continue
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: msg.title, body: msg.body, link: msg.link }))
          await sb.from('push_delivery_log').insert({ user_id: userId, subscription_id: s.id, dedupe_key: msg.key, status: 'sent' })
          sent++
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode
          const expired = code === 404 || code === 410
          // 실패도 기록해 관리·재시도 판단에 사용
          await sb.from('push_delivery_log').insert({ user_id: userId, subscription_id: s.id, dedupe_key: msg.key, status: expired ? 'expired' : 'failed', error: `${code ?? ''} ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) })
          if (expired) {
            await sb.from('push_subscriptions').delete().eq('id', s.id) // 만료된 구독 정리
            removed++
          } else failed++
        }
      }
    }
  }
  return json({ sent, failed, removed, users: byUser.size, date: today })
})
