// CertiPlan 서비스 워커 — 앱 셸 캐시(오프라인 실행), 브라우저/푸시 알림 처리
const VERSION = 'certiplan-v1'
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return // Supabase API 등 외부 요청은 캐시하지 않음 (항상 최신 데이터)
  if (req.mode === 'navigate') {
    // SPA 라우팅: 네트워크 우선, 오프라인이면 캐시된 index.html
    event.respondWith(fetch(req).catch(() => caches.match('/index.html')))
    return
  }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    // 해시가 붙은 정적 자산: 캐시 우선
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)) }
        return res
      })),
    )
  }
})

// Web Push 수신 (supabase/functions/send-push 가 발송)
self.addEventListener('push', (event) => {
  let data = { title: 'CertiPlan', body: '새 알림이 있어요.', link: '/notifications' }
  try { if (event.data) data = { ...data, ...event.data.json() } } catch { if (event.data) data.body = event.data.text() }
  event.waitUntil(
    self.registration.showNotification(data.title, { body: data.body, icon: '/icons/icon-192.png', badge: '/icons/badge-72.png', data: { link: data.link }, tag: data.link }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const link = (event.notification.data && event.notification.data.link) || '/home'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) if ('focus' in c) { c.navigate(link); return c.focus() }
      return self.clients.openWindow(link)
    }),
  )
})
