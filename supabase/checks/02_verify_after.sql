-- [4단계] v2 마이그레이션 + seed.sql 실행 후 검증 (읽기 전용)
-- 1) 새 seed.sql 이 쓰는 모든 컬럼이 실제 테이블에 있는지 — missing_columns 가 비어 있어야 함
with expected(table_name, column_name) as (values
  ('job_roles','id'),('job_roles','name'),('job_roles','description'),('job_roles','required_skills'),('job_roles','sort_order'),
  ('certifications','id'),('certifications','name'),('certifications','short_name'),('certifications','provider'),('certifications','category'),
  ('certifications','description'),('certifications','difficulty'),('certifications','estimated_study_hours'),('certifications','hours_is_estimate'),
  ('certifications','eligibility'),('certifications','exam_subjects'),('certifications','exam_schedule_note'),('certifications','exam_fee_note'),
  ('certifications','official_url'),('certifications','verified_at'),('certifications','major_keywords'),('certifications','recommend_reason'),
  ('certifications','is_active'),('certifications','source_name'),('certifications','collection_method'),('certifications','verification_status'),
  ('certification_job_roles','certification_id'),('certification_job_roles','job_role_id'),('certification_job_roles','relevance_score'),
  ('certification_relations','certification_id'),('certification_relations','related_id'),('certification_relations','relation'),
  ('certification_topics','id'),('certification_topics','certification_id'),('certification_topics','title'),('certification_topics','description'),
  ('certification_topics','estimated_minutes'),('certification_topics','sequence_order'),
  ('companies','id'),('companies','name'),('companies','industry'),('companies','description'),('companies','homepage_url'),('companies','source_name'),
  ('companies','source_url'),('companies','verification_status'),('companies','verified_at'),
  ('company_job_roles','company_id'),('company_job_roles','job_role_id'),('company_job_roles','required_skills'),
  ('job_postings','id'),('job_postings','company'),('job_postings','title'),('job_postings','job_role_id'),('job_postings','requirements'),
  ('job_postings','related_certification_ids'),('job_postings','url'),('job_postings','deadline'),('job_postings','source'),('job_postings','verified_at'),
  ('job_postings','company_id'),
  ('external_data_sources','id'),('external_data_sources','name'),('external_data_sources','kind'),('external_data_sources','endpoint'),('external_data_sources','enabled')
)
select 'missing_columns' as check_name, coalesce(string_agg(e.table_name || '.' || e.column_name, ', '), '(없음 — 정상)') as result
from expected e
left join information_schema.columns c on c.table_schema = 'public' and c.table_name = e.table_name and c.column_name = e.column_name
where c.column_name is null
union all
-- 2) 초기 데이터 개수 (기대값: 직무 10, 자격증 12, 단원 82, 연관도 59, 관계 7, 기업 6, 기업-직무 11, 채용 6, 기업 연결된 채용 6, 출처 있는 자격증 12)
select 'seed_counts', format('job_roles=%s, certifications=%s, topics=%s, cert_job_roles=%s, relations=%s, companies=%s, company_job_roles=%s, job_postings=%s, postings_with_company=%s, certs_with_source=%s',
  (select count(*) from public.job_roles), (select count(*) from public.certifications), (select count(*) from public.certification_topics),
  (select count(*) from public.certification_job_roles), (select count(*) from public.certification_relations), (select count(*) from public.companies),
  (select count(*) from public.company_job_roles), (select count(*) from public.job_postings),
  (select count(*) from public.job_postings where company_id is not null), (select count(*) from public.certifications where source_name is not null))
union all
-- 3) 기존 사용자·학습 데이터 (1단계 점검 결과와 같아야 함)
select 'user_data', format('auth_users=%s, profiles=%s, user_certifications=%s, study_plans=%s, study_tasks=%s, done_tasks=%s, notifications=%s',
  (select count(*) from auth.users), (select count(*) from public.profiles), (select count(*) from public.user_certifications),
  (select count(*) from public.study_plans), (select count(*) from public.study_tasks),
  (select count(*) from public.study_tasks where status = 'done'), (select count(*) from public.notifications))
union all
-- 4) v2 신규 객체와 RLS (rls_off 가 비어 있어야 함)
select 'v2_objects', format('ensure_my_profile=%s, apply_plan_transition=%s, rls_off=%s',
  exists (select 1 from pg_proc where proname = 'ensure_my_profile'), exists (select 1 from pg_proc where proname = 'apply_plan_transition'),
  coalesce((select string_agg(relname, ', ') from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity), '(없음 — 정상)'));
