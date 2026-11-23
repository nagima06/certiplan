// src/data/catalog.ts → supabase/seed.sql 생성 (단일 원본 유지)
// 실행: npm run gen:seed
import { writeFileSync } from 'node:fs'
import { SEED_CATALOG } from '../src/data/catalog'

const q = (v: string | null | undefined) => (v === null || v === undefined ? 'null' : `'${v.replace(/'/g, "''")}'`)
const arr = (xs: string[]) => (xs.length === 0 ? "'{}'" : `array[${xs.map(q).join(', ')}]`)
const b = (v: boolean) => (v ? 'true' : 'false')

const lines: string[] = [
  '-- 자동 생성 파일: scripts/generate-seed.ts (원본 src/data/catalog.ts). 직접 수정하지 마세요.',
  '-- 학습 시간·단원은 서비스 추정치이며, 시험 일정·응시료 등 확인되지 않은 항목은 null(확인 필요)로 둡니다.',
  'begin;',
  '',
]
const c = SEED_CATALOG
lines.push('insert into public.job_roles (id, name, description, required_skills, sort_order) values')
lines.push(c.jobRoles.map((r) => `  (${q(r.id)}, ${q(r.name)}, ${q(r.description)}, ${arr(r.required_skills)}, ${r.sort_order})`).join(',\n'))
lines.push('on conflict (id) do update set name = excluded.name, description = excluded.description, required_skills = excluded.required_skills, sort_order = excluded.sort_order;', '')

lines.push('insert into public.certifications (id, name, short_name, provider, category, description, difficulty, estimated_study_hours, hours_is_estimate, eligibility, exam_subjects, exam_schedule_note, exam_fee_note, official_url, verified_at, major_keywords, recommend_reason, is_active) values')
lines.push(c.certifications.map((x) => `  (${q(x.id)}, ${q(x.name)}, ${q(x.short_name)}, ${q(x.provider)}, ${q(x.category)}, ${q(x.description)}, ${x.difficulty}, ${x.estimated_study_hours}, ${b(x.hours_is_estimate)}, ${q(x.eligibility)}, ${arr(x.exam_subjects)}, ${q(x.exam_schedule_note)}, ${q(x.exam_fee_note)}, ${q(x.official_url)}, ${q(x.verified_at)}, ${arr(x.major_keywords)}, ${q(x.recommend_reason)}, ${b(x.is_active)})`).join(',\n'))
lines.push('on conflict (id) do nothing;', '')

lines.push('insert into public.certification_job_roles (certification_id, job_role_id, relevance_score) values')
lines.push(c.certJobRoles.map((m) => `  (${q(m.certification_id)}, ${q(m.job_role_id)}, ${m.relevance_score})`).join(',\n'))
lines.push('on conflict do nothing;', '')

lines.push('insert into public.certification_relations (certification_id, related_id, relation) values')
lines.push(c.relations.map((r) => `  (${q(r.certification_id)}, ${q(r.related_id)}, ${q(r.relation)})`).join(',\n'))
lines.push('on conflict do nothing;', '')

lines.push('insert into public.certification_topics (id, certification_id, title, description, estimated_minutes, sequence_order) values')
lines.push(c.topics.map((t) => `  (${q(t.id)}, ${q(t.certification_id)}, ${q(t.title)}, ${q(t.description)}, ${t.estimated_minutes}, ${t.sequence_order})`).join(',\n'))
lines.push('on conflict (id) do nothing;', '')

lines.push('insert into public.job_postings (id, company, title, job_role_id, requirements, related_certification_ids, url, deadline, source, verified_at) values')
lines.push(c.jobPostings.map((p) => `  (${q(p.id)}, ${q(p.company)}, ${q(p.title)}, ${q(p.job_role_id)}, ${arr(p.requirements)}, ${arr(p.related_certification_ids)}, ${q(p.url)}, ${q(p.deadline)}, ${q(p.source)}, ${q(p.verified_at)})`).join(',\n'))
lines.push('on conflict (id) do nothing;', '')

lines.push("insert into public.external_data_sources (id, name, kind, endpoint, enabled) values")
lines.push("  ('job_api_example', '채용 공고 수집 API (미연동 예시)', 'job_postings', null, false),")
lines.push("  ('exam_schedule_example', '시험 일정 수집 (미연동 예시)', 'exam_schedule', null, false)")
lines.push('on conflict (id) do nothing;', '', 'commit;', '')

writeFileSync(new URL('../supabase/seed.sql', import.meta.url), lines.join('\n'))
console.log('supabase/seed.sql 생성 완료:', c.certifications.length, '개 자격증,', c.topics.length, '개 단원')
