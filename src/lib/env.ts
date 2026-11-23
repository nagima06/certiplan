// 프론트엔드에 노출되는 공개 설정만 사용한다. (service_role 키는 절대 VITE_ 변수로 두지 말 것)
export const env = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '',
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '',
  vapidPublicKey: (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim() || '',
}

export const isSupabaseConfigured = Boolean(env.supabaseUrl && env.supabaseAnonKey)
export const isPushConfigured = isSupabaseConfigured && Boolean(env.vapidPublicKey)
