// 서비스 워커·브라우저 알림·Web Push 구독
// - 브라우저 알림(Notification API): 앱이 열려 있을 때 알림 센터와 함께 시스템 알림을 띄운다.
// - Web Push: VAPID 공개키 + Supabase 설정 + 서버 발송 함수(supabase/functions/send-push)가 모두 있어야 실제 발송된다.
import { env, isPushConfigured } from './env'

export type PushSupport = { notifications: boolean; serviceWorker: boolean; push: boolean; secure: boolean; standaloneNeeded: boolean }

export function pushSupport(): PushSupport {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  const isIOS = /iPhone|iPad|iPod/.test(ua)
  const standalone = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches ?? false)
  return {
    notifications: typeof window !== 'undefined' && 'Notification' in window,
    serviceWorker: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
    push: typeof window !== 'undefined' && 'PushManager' in window,
    secure: typeof window !== 'undefined' && window.isSecureContext,
    // iOS Safari 는 홈 화면에 추가한(설치된) 웹앱에서만 Web Push 를 지원한다 (iOS 16.4+)
    standaloneNeeded: isIOS && !standalone,
  }
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!('Notification' in window)) return 'unsupported'
  return Notification.requestPermission()
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return null
  if (import.meta.env.DEV) return null // 개발 서버에서는 캐시 혼선을 막기 위해 등록하지 않음 (preview/배포에서 동작)
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  } catch {
    return null
  }
}

export async function showBrowserNotification(title: string, body: string, link: string): Promise<boolean> {
  if (notificationPermission() !== 'granted') return false
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
    if (reg) {
      await reg.showNotification(title, { body, icon: '/icons/icon-192.png', badge: '/icons/badge-72.png', data: { link }, tag: link })
    } else {
      new Notification(title, { body, icon: '/icons/icon-192.png' })
    }
    return true
  } catch {
    return false
  }
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

export interface PushSubscribeResult {
  ok: boolean
  reason?: string
  subscription?: { endpoint: string; p256dh: string; auth: string }
}

/** Web Push 구독 생성 — 서버 저장은 호출 측(Repository)이 담당 */
export async function subscribePush(): Promise<PushSubscribeResult> {
  if (!isPushConfigured) return { ok: false, reason: 'VAPID 공개키(VITE_VAPID_PUBLIC_KEY)와 Supabase 설정이 없어 푸시를 사용할 수 없습니다.' }
  const s = pushSupport()
  if (!s.secure) return { ok: false, reason: 'HTTPS 환경에서만 푸시 알림을 사용할 수 있습니다.' }
  if (s.standaloneNeeded) return { ok: false, reason: 'iPhone/iPad 에서는 Safari 공유 → "홈 화면에 추가" 후 설치된 앱에서 푸시를 켤 수 있습니다.' }
  if (!s.serviceWorker || !s.push) return { ok: false, reason: '이 브라우저는 Web Push 를 지원하지 않습니다.' }
  const perm = await requestNotificationPermission()
  if (perm !== 'granted') return { ok: false, reason: '브라우저 알림 권한이 허용되지 않았습니다.' }
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await registerServiceWorker())
  if (!reg) return { ok: false, reason: '서비스 워커를 등록하지 못했습니다. (개발 서버에서는 비활성화됨)' }
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(env.vapidPublicKey) }))
  const json = sub.toJSON()
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return { ok: false, reason: '구독 정보를 만들지 못했습니다.' }
  return { ok: true, subscription: { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth } }
}

export async function unsubscribePush(): Promise<void> {
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
  const sub = await reg?.pushManager.getSubscription()
  await sub?.unsubscribe()
}
