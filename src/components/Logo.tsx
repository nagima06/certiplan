import { useId } from 'react'

export function LogoMark({ className = 'size-8' }: { className?: string }) {
  // 화면에 로고가 여러 개(숨겨진 사이드바 포함) 있어도 그라데이션 id 가 충돌하지 않도록 고유 id 사용
  const gid = `cp-g-${useId().replace(/:/g, '')}`
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${gid})`} />
      <path d="M18 40 L28 30 L36 36 L47 22" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="47" cy="22" r="4.5" fill="#fff" />
      <rect x="16" y="44" width="32" height="4" rx="2" fill="#fff" opacity="0.55" />
    </svg>
  )
}

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="text-lg font-extrabold tracking-tight text-slate-900">CertiPlan</span>
    </span>
  )
}
