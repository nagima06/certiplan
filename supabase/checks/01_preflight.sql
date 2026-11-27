-- [1단계] v2 마이그레이션 적용 전 상태 점검 (읽기 전용 — 아무것도 바꾸지 않음)
-- SQL Editor 에서 실행하면 한 개의 결과 표가 나온다.
select
  -- v2 적용 여부 (모두 false 면 미적용, 모두 true 면 적용 완료)
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'certifications' and column_name = 'source_name') as v2_cert_source_name,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'terms_agreed_at') as v2_profiles_terms,
  exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'companies') as v2_companies,
  exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'inquiries') as v2_inquiries,
  exists (select 1 from pg_proc where proname = 'ensure_my_profile') as v2_ensure_my_profile,
  -- init.sql 이 적용되어 있는지 (v2 의 전제 조건, 모두 true 여야 함)
  exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'study_tasks') as init_study_tasks,
  exists (select 1 from pg_proc where proname = 'apply_task_changes') as init_apply_task_changes,
  -- 보존해야 할 기존 데이터 현황 (v2·seed 실행 후 같은 값이어야 함)
  (select count(*) from auth.users) as auth_users,
  (select count(*) from public.profiles) as profiles,
  (select count(*) from public.user_certifications) as user_certifications,
  (select count(*) from public.study_plans) as study_plans,
  (select count(*) from public.study_tasks) as study_tasks,
  (select count(*) from public.study_tasks where status = 'done') as done_tasks,
  (select count(*) from public.notifications) as notifications,
  -- v2 의 새 제약과 충돌할 수 있는 기존 행 (모두 0 이어야 안전)
  (select count(*) from public.study_plans where status not in ('active', 'completed', 'archived')) as plans_unknown_status,
  (select count(*) from (select user_certification_id from public.study_plans where status = 'active' group by 1 having count(*) > 1) x) as certs_with_2_active_plans;
