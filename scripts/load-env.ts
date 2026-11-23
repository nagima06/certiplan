// .env.local / .env 에서 환경변수 읽기 (스크립트 전용, 의존성 없음)
import { existsSync, readFileSync } from 'node:fs'

export function loadEnv(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of ['.env', '.env.local']) {
    if (!existsSync(f)) continue
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  }
  return { ...out, ...Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined)) as Record<string, string> }
}
