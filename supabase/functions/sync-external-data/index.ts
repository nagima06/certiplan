// 외부 데이터 자동 수집 함수 (확장 구조) — 채용 공고·시험 일정 등을 소스별 어댑터로 가져와 upsert 한다.
// 현재 실제 외부 API 어댑터는 연결되어 있지 않다. 활성화된 소스가 없으면 'skipped' 로 기록하고 아무 데이터도 만들지 않는다.
// 호출: 관리자(로그인 JWT, profiles.role='admin' 확인) 또는 스케줄러(Bearer CRON_SECRET)
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

type JobPostingRow = { company: string; title: string; job_role_id: string | null; requirements: string[]; related_certification_ids: string[]; url: string | null; deadline: string | null; source: 'api'; external_id: string }

interface SourceAdapter {
  kind: 'job_postings' | 'exam_schedule' | 'certification_info'
  fetchItems(endpoint: string): Promise<JobPostingRow[]>
}

// 어댑터 등록부: 새 외부 API 를 연결할 때 여기에 구현을 추가하고 external_data_sources 에 소스를 등록·활성화한다.
const ADAPTERS: Record<string, SourceAdapter> = {
  // 예시) job_api_example: { kind: 'job_postings', async fetchItems(endpoint) { const r = await fetch(endpoint, { headers: { Authorization: `Bearer ${Deno.env.get('JOB_API_KEY')}` } }); ...; return rows } },
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json({})
  const url = Deno.env.get('SUPABASE_URL')!
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  // 권한 확인
  const auth = req.headers.get('Authorization') ?? ''
  const cron = Deno.env.get('CRON_SECRET')
  let allowed = !!cron && auth === `Bearer ${cron}`
  if (!allowed && auth.startsWith('Bearer ')) {
    const { data } = await service.auth.getUser(auth.slice(7))
    if (data.user) {
      const { data: p } = await service.from('profiles').select('role').eq('id', data.user.id).maybeSingle()
      allowed = p?.role === 'admin'
    }
  }
  if (!allowed) return json({ error: '관리자만 실행할 수 있습니다.' }, 403)

  const { data: sources } = await service.from('external_data_sources').select('*').eq('enabled', true)
  if (!sources?.length) return json({ message: '활성화된 외부 데이터 소스가 없어 수집을 건너뛰었습니다. (실제 API 미연동)' })

  const report: Array<{ source: string; status: string; items: number; message?: string }> = []
  for (const src of sources) {
    const { data: run } = await service.from('data_sync_runs').insert({ source_id: src.id }).select('id').single()
    const adapter = ADAPTERS[src.id]
    try {
      if (!adapter || !src.endpoint) throw new Error('어댑터 또는 endpoint 가 없습니다.')
      const rows = await adapter.fetchItems(src.endpoint)
      if (rows.length) {
        const { error } = await service.from('job_postings').upsert(rows.map((r) => ({ ...r, verified_at: new Date().toISOString().slice(0, 10) })), { onConflict: 'source,external_id' })
        if (error) throw error
      }
      await service.from('data_sync_runs').update({ status: 'success', items_upserted: rows.length, finished_at: new Date().toISOString() }).eq('id', run!.id)
      await service.from('external_data_sources').update({ last_synced_at: new Date().toISOString() }).eq('id', src.id)
      report.push({ source: src.id, status: 'success', items: rows.length })
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      await service.from('data_sync_runs').update({ status: adapter ? 'failed' : 'skipped', message, finished_at: new Date().toISOString() }).eq('id', run!.id)
      report.push({ source: src.id, status: adapter ? 'failed' : 'skipped', items: 0, message })
    }
  }
  return json({ message: report.map((r) => `${r.source}: ${r.status} (${r.items}건)`).join(', '), report })
})
