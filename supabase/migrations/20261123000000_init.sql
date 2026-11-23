-- ============================================================================
-- CertiPlan 초기 스키마
-- - 모든 사용자 데이터 테이블은 RLS 로 본인 행만 접근 가능
-- - 카탈로그(자격증·직무·단원·채용정보)는 누구나 읽기, 관리자(profiles.role='admin')만 쓰기
-- - 계정 삭제 시 auth.users → profiles → 사용자 데이터가 ON DELETE CASCADE 로 함께 삭제
-- ============================================================================

create extension if not exists pgcrypto;

-- ───────────────────────── 공통: updated_at 트리거 ─────────────────────────
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ───────────────────────── profiles ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 40),
  major text not null default '' check (char_length(major) <= 60),
  skill_level text not null default 'beginner' check (skill_level in ('beginner', 'intermediate', 'advanced')),
  daily_study_minutes integer not null default 120 check (daily_study_minutes between 15 and 960),
  study_weekdays smallint[] not null default '{1,2,3,4,5}'
    check (study_weekdays <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(study_weekdays) between 1 and 7),
  rest_dates date[] not null default '{}' check (cardinality(rest_dates) <= 366),
  role text not null default 'user' check (role in ('user', 'admin')),
  onboarded boolean not null default false,
  auto_reschedule boolean not null default false,
  notification_settings jsonb not null default
    '{"inApp":true,"browser":false,"studyStartTime":"19:00","overdue":true,"examReminders":true,"scheduleChange":true}'::jsonb
    check (jsonb_typeof(notification_settings) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- 관리자 판별 (RLS 재귀를 피하기 위해 security definer)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- 일반 사용자가 스스로 role 을 바꾸는 것(권한 상승)을 차단
-- SECURITY INVOKER 로 두어 current_user 가 실제 호출 역할(anon/authenticated)을 가리키게 한다.
-- SQL Editor(postgres)·service_role 에서는 관리자 지정이 가능하다.
create or replace function public.prevent_role_escalation() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated') and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.role := 'user';
    elsif new.role is distinct from old.role then
      raise exception 'role 은 관리자만 변경할 수 있습니다' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_role_guard before insert or update on public.profiles
  for each row execute function public.prevent_role_escalation();

-- 가입 시 프로필 자동 생성
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 40))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────── 카탈로그 ─────────────────────────
create table public.job_roles (
  id text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
  name text not null unique,
  description text not null default '',
  required_skills text[] not null default '{}',
  sort_order integer not null default 0
);

create table public.certifications (
  id text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
  name text not null unique,
  short_name text not null default '',
  provider text not null,
  category text not null check (category in ('national', 'national_private', 'private')),
  description text not null default '',
  difficulty smallint not null check (difficulty between 1 and 5),
  estimated_study_hours numeric(6, 1) not null check (estimated_study_hours > 0),
  hours_is_estimate boolean not null default true,
  eligibility text,              -- null = 확인 필요
  exam_subjects text[] not null default '{}',
  exam_schedule_note text,       -- null = 확인 필요
  exam_fee_note text,            -- null = 확인 필요
  official_url text check (official_url is null or official_url ~ '^https?://'),
  verified_at date,              -- 관리자가 공식 정보를 확인한 날짜
  major_keywords text[] not null default '{}',
  recommend_reason text not null default '',
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);
create trigger certifications_updated_at before update on public.certifications
  for each row execute function public.set_updated_at();

create table public.certification_job_roles (
  certification_id text not null references public.certifications (id) on delete cascade,
  job_role_id text not null references public.job_roles (id) on delete cascade,
  relevance_score smallint not null check (relevance_score between 1 and 100),
  primary key (certification_id, job_role_id)
);
create index certification_job_roles_role_idx on public.certification_job_roles (job_role_id);

create table public.certification_relations (
  certification_id text not null references public.certifications (id) on delete cascade,
  related_id text not null references public.certifications (id) on delete cascade,
  relation text not null check (relation in ('prerequisite', 'supersedes')),
  primary key (certification_id, related_id, relation),
  check (certification_id <> related_id)
);

create table public.certification_topics (
  id text primary key check (id ~ '^[a-z0-9_-]{2,60}$'),
  certification_id text not null references public.certifications (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '',
  estimated_minutes integer not null check (estimated_minutes between 5 and 6000),
  sequence_order integer not null check (sequence_order > 0),
  unique (certification_id, sequence_order)
);

create table public.job_postings (
  id uuid primary key default gen_random_uuid(),
  company text not null,
  title text not null,
  job_role_id text references public.job_roles (id) on delete set null,
  requirements text[] not null default '{}',
  related_certification_ids text[] not null default '{}',
  url text check (url is null or url ~ '^https?://'),
  deadline date,
  source text not null default 'manual' check (source in ('manual', 'sample', 'api')),
  external_id text,              -- 외부 수집 API 의 원본 ID (중복 수집 방지)
  verified_at date,
  created_at timestamptz not null default now(),
  unique (source, external_id)
);
create index job_postings_role_idx on public.job_postings (job_role_id);
create index job_postings_deadline_idx on public.job_postings (deadline);

-- 외부 데이터 자동 수집 확장 구조 (Edge Function sync-external-data 가 사용)
create table public.external_data_sources (
  id text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
  name text not null,
  kind text not null check (kind in ('job_postings', 'exam_schedule', 'certification_info')),
  endpoint text,
  enabled boolean not null default false,
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.data_sync_runs (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references public.external_data_sources (id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'success', 'failed', 'skipped')),
  items_upserted integer not null default 0 check (items_upserted >= 0),
  message text
);

-- ───────────────────────── 사용자 데이터 ─────────────────────────
create table public.user_job_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  job_role_id text not null references public.job_roles (id) on delete cascade,
  primary key (user_id, job_role_id)
);

create table public.user_certifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  certification_id text not null references public.certifications (id) on delete restrict,
  status text not null default 'planned' check (status in ('planned', 'studying', 'acquired')),
  priority integer not null default 1 check (priority between 1 and 100),
  target_exam_date date,
  acquired_at date,
  created_at timestamptz not null default now(),
  unique (user_id, certification_id),
  check (status <> 'acquired' or acquired_at is not null)
);
create index user_certifications_user_idx on public.user_certifications (user_id, priority);

create table public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  user_certification_id uuid not null references public.user_certifications (id) on delete cascade,
  start_date date not null,
  target_date date not null,
  daily_minutes integer not null check (daily_minutes between 15 and 960),
  study_weekdays smallint[] not null
    check (study_weekdays <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(study_weekdays) between 1 and 7),
  level text not null check (level in ('beginner', 'intermediate', 'advanced')),
  status text not null default 'active' check (status in ('active', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  check (target_date > start_date)
);
-- 하나의 자격증에는 활성 계획이 하나만 존재
create unique index study_plans_one_active_idx on public.study_plans (user_certification_id) where status = 'active';
create index study_plans_user_idx on public.study_plans (user_id, status);

create table public.study_tasks (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.study_plans (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  topic_id text references public.certification_topics (id) on delete set null,
  kind text not null default 'study' check (kind in ('study', 'review', 'mock', 'final_review')),
  title text not null check (char_length(title) between 1 and 200),
  scheduled_date date not null,
  estimated_minutes integer not null check (estimated_minutes between 1 and 960),
  actual_minutes integer check (actual_minutes between 0 and 1440),
  status text not null default 'pending' check (status in ('pending', 'done', 'rescheduled', 'skipped')),
  completed_at timestamptz,
  origin_task_id uuid references public.study_tasks (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'done') = (completed_at is not null))
);
create trigger study_tasks_updated_at before update on public.study_tasks
  for each row execute function public.set_updated_at();
create index study_tasks_user_date_idx on public.study_tasks (user_id, scheduled_date);
create index study_tasks_plan_idx on public.study_tasks (plan_id, scheduled_date);
-- 같은 계획에서 같은 날 같은 단원을 중복 배정하지 않음 (대기 중인 작업 기준)
create unique index study_tasks_no_dup_topic_idx on public.study_tasks (plan_id, scheduled_date, topic_id, kind)
  where status = 'pending' and topic_id is not null;

-- 작업의 user_id 는 반드시 계획 소유자와 같아야 한다
create or replace function public.check_task_owner() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from public.study_plans p where p.id = new.plan_id and p.user_id = new.user_id) then
    raise exception 'study_task.user_id 가 계획 소유자와 다릅니다' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger study_tasks_owner_check before insert or update of plan_id, user_id on public.study_tasks
  for each row execute function public.check_task_owner();

create table public.study_schedule_changes (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid references public.study_plans (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  changed_at timestamptz not null default now(),
  change_type text not null check (change_type in ('reschedule', 'replan', 'manual')),
  change_reason text not null default '',
  before_data jsonb not null default '[]' check (jsonb_typeof(before_data) = 'array'),
  after_data jsonb not null default '[]' check (jsonb_typeof(after_data) = 'array')
);
create index study_schedule_changes_user_idx on public.study_schedule_changes (user_id, changed_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  message text not null default '',
  type text not null check (type in ('study_start', 'overdue', 'exam_d7', 'exam_d1', 'schedule_change', 'system')),
  is_read boolean not null default false,
  dedupe_key text,
  link text,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ───────────────────────── 외래키 인덱스 (Supabase 성능 진단 권장) ─────────────────────────
create index certification_relations_related_idx on public.certification_relations (related_id);
create index certification_topics_cert_idx on public.certification_topics (certification_id, sequence_order);
create index user_certifications_cert_idx on public.user_certifications (certification_id);
create index study_plans_uc_idx on public.study_plans (user_certification_id);
create index study_tasks_topic_idx on public.study_tasks (topic_id);
create index study_tasks_origin_idx on public.study_tasks (origin_task_id);
create index study_schedule_changes_plan_idx on public.study_schedule_changes (plan_id);
create index data_sync_runs_source_idx on public.data_sync_runs (source_id, started_at desc);

-- ───────────────────────── 권한(GRANT) ─────────────────────────
-- 최신 Supabase 프로젝트는 새 테이블을 Data API 에 자동 노출하지 않을 수 있으므로 명시적으로 부여한다.
-- 실제 접근 범위는 위의 RLS 정책이 결정한다 (GRANT 는 '테이블에 접근 시도 가능' 수준).
grant usage on schema public to anon, authenticated;
grant select on public.job_roles, public.certifications, public.certification_job_roles,
  public.certification_relations, public.certification_topics, public.job_postings to anon;
grant select, insert, update, delete on public.job_roles, public.certifications, public.certification_job_roles,
  public.certification_relations, public.certification_topics, public.job_postings,
  public.external_data_sources, public.data_sync_runs to authenticated;
grant select, insert, update, delete on public.profiles, public.user_job_roles, public.user_certifications,
  public.study_plans, public.study_tasks, public.study_schedule_changes, public.notifications,
  public.push_subscriptions to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- ───────────────────────── RLS ─────────────────────────
alter table public.profiles enable row level security;
alter table public.job_roles enable row level security;
alter table public.certifications enable row level security;
alter table public.certification_job_roles enable row level security;
alter table public.certification_relations enable row level security;
alter table public.certification_topics enable row level security;
alter table public.job_postings enable row level security;
alter table public.external_data_sources enable row level security;
alter table public.data_sync_runs enable row level security;
alter table public.user_job_roles enable row level security;
alter table public.user_certifications enable row level security;
alter table public.study_plans enable row level security;
alter table public.study_tasks enable row level security;
alter table public.study_schedule_changes enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;

-- profiles: 본인만 (관리자는 조회 가능)
create policy profiles_select on public.profiles for select to authenticated using (id = (select auth.uid()) or public.is_admin());
create policy profiles_insert on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated using (id = (select auth.uid()) or public.is_admin()) with check (id = (select auth.uid()) or public.is_admin());
create policy profiles_delete on public.profiles for delete to authenticated using (id = (select auth.uid()));

-- 카탈로그: 누구나 읽기, 관리자만 쓰기
do $$
declare t text;
begin
  foreach t in array array['job_roles', 'certifications', 'certification_job_roles', 'certification_relations', 'certification_topics', 'job_postings']
  loop
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_write', t);
  end loop;
end $$;

-- 외부 수집 설정: 관리자만
create policy external_data_sources_admin on public.external_data_sources for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy data_sync_runs_admin on public.data_sync_runs for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- 사용자 소유 테이블: user_id = auth.uid()  ((select ...) 형태는 행마다 재평가하지 않도록 하는 Supabase 권장 방식)
do $$
declare t text;
begin
  foreach t in array array['user_job_roles', 'user_certifications', 'study_schedule_changes', 'notifications', 'push_subscriptions']
  loop
    execute format('create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_owner', t);
  end loop;
end $$;

-- 계획: 본인 소유 + 연결된 user_certification 도 본인 소유여야 함
create policy study_plans_owner on public.study_plans for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.user_certifications uc where uc.id = user_certification_id and uc.user_id = (select auth.uid()))
  );

-- 작업: 본인 소유 + 계획도 본인 소유여야 함
create policy study_tasks_owner on public.study_tasks for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.study_plans p where p.id = plan_id and p.user_id = (select auth.uid()))
  );

-- ───────────────────────── RPC ─────────────────────────
-- 재배분/재계산 결과를 한 트랜잭션으로 적용 (SECURITY INVOKER → RLS 그대로 적용)
create or replace function public.apply_task_changes(p_upserts jsonb, p_deletes uuid[], p_change jsonb)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if p_deletes is not null and cardinality(p_deletes) > 0 then
    delete from public.study_tasks where id = any (p_deletes) and user_id = auth.uid() and status = 'pending';
  end if;

  -- 상태가 바뀌어 중복 인덱스에서 빠지는 행(→ rescheduled)을 먼저 반영한 뒤 나머지를 upsert
  insert into public.study_tasks as t (id, plan_id, user_id, topic_id, kind, title, scheduled_date, estimated_minutes,
    actual_minutes, status, completed_at, origin_task_id, created_at)
  select r.id, r.plan_id, r.user_id, r.topic_id, r.kind, r.title, r.scheduled_date, r.estimated_minutes,
    r.actual_minutes, r.status, r.completed_at, r.origin_task_id, coalesce(r.created_at, now())
  from jsonb_to_recordset(coalesce(p_upserts, '[]'::jsonb)) as r(
    id uuid, plan_id uuid, user_id uuid, topic_id text, kind text, title text, scheduled_date date,
    estimated_minutes integer, actual_minutes integer, status text, completed_at timestamptz,
    origin_task_id uuid, created_at timestamptz)
  order by (r.status = 'pending'), (r.origin_task_id is not null)
  on conflict (id) do update set
    topic_id = excluded.topic_id, kind = excluded.kind, title = excluded.title,
    scheduled_date = excluded.scheduled_date, estimated_minutes = excluded.estimated_minutes,
    actual_minutes = excluded.actual_minutes, status = excluded.status,
    completed_at = excluded.completed_at, origin_task_id = excluded.origin_task_id
  where t.status <> 'done' or excluded.status = 'done';  -- 완료 기록은 덮어쓰지 않음

  if p_change is not null then
    insert into public.study_schedule_changes (id, plan_id, user_id, changed_at, change_type, change_reason, before_data, after_data)
    values (
      coalesce((p_change ->> 'id')::uuid, gen_random_uuid()), (p_change ->> 'plan_id')::uuid, auth.uid(),
      coalesce((p_change ->> 'changed_at')::timestamptz, now()), p_change ->> 'change_type',
      coalesce(p_change ->> 'change_reason', ''), coalesce(p_change -> 'before_data', '[]'), coalesce(p_change -> 'after_data', '[]')
    );
  end if;
end $$;

-- 프로필 + 관심 직무 저장 (원자적)
create or replace function public.save_profile(p_profile jsonb, p_job_role_ids text[])
returns void language plpgsql security invoker set search_path = public as $$
begin
  update public.profiles set
    name = coalesce(p_profile ->> 'name', name),
    major = coalesce(p_profile ->> 'major', major),
    skill_level = coalesce(p_profile ->> 'skill_level', skill_level),
    daily_study_minutes = coalesce((p_profile ->> 'daily_study_minutes')::integer, daily_study_minutes),
    study_weekdays = case when p_profile ? 'study_weekdays'
      then array(select jsonb_array_elements_text(p_profile -> 'study_weekdays')::smallint) else study_weekdays end,
    rest_dates = case when p_profile ? 'rest_dates'
      then array(select jsonb_array_elements_text(p_profile -> 'rest_dates')::date) else rest_dates end,
    onboarded = coalesce((p_profile ->> 'onboarded')::boolean, onboarded),
    auto_reschedule = coalesce((p_profile ->> 'auto_reschedule')::boolean, auto_reschedule),
    notification_settings = coalesce(p_profile -> 'notification_settings', notification_settings)
  where id = auth.uid();
  if not found then
    raise exception '프로필을 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  if p_job_role_ids is not null then
    delete from public.user_job_roles where user_id = auth.uid();
    insert into public.user_job_roles (user_id, job_role_id)
    select auth.uid(), unnest(p_job_role_ids) on conflict do nothing;
  end if;
end $$;

-- 내 학습 데이터 전체 삭제 (계정·프로필은 유지)
create or replace function public.delete_my_data()
returns void language plpgsql security invoker set search_path = public as $$
begin
  delete from public.user_certifications where user_id = auth.uid(); -- plans/tasks cascade
  delete from public.study_schedule_changes where user_id = auth.uid();
  delete from public.notifications where user_id = auth.uid();
  delete from public.user_job_roles where user_id = auth.uid();
  update public.profiles set onboarded = false where id = auth.uid();
end $$;

-- 계정 삭제: auth.users 행을 지우면 모든 사용자 데이터가 cascade 삭제된다
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  delete from auth.users where id = uid;
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke all on function public.apply_task_changes(jsonb, uuid[], jsonb) from public, anon;
grant execute on function public.apply_task_changes(jsonb, uuid[], jsonb) to authenticated;
revoke all on function public.save_profile(jsonb, text[]) from public, anon;
grant execute on function public.save_profile(jsonb, text[]) to authenticated;
revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
