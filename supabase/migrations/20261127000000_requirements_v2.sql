-- ============================================================================
-- CertiPlan 요구사항 정의서 v2 반영 (2026-11-27 팀 회의 확정)
-- 기존 마이그레이션(20261123000000_init.sql)은 수정하지 않고 이 파일로 확장한다.
-- 원칙: 기존 행·학습 기록을 보존한다 → 새 컬럼은 NULL 허용, 기존 행이 위반할 수 있는 제약은 NOT VALID(새로 쓰는 값부터 검사).
-- 모든 신규 테이블은 RLS 를 켠다.
-- ============================================================================

-- ───────────────────────── REQ-USR-003 / 004, REQ-JOB-002, REQ-PLN-002, REQ-NTF-001: profiles 확장 ─────────────────────────
alter table public.profiles
  add column if not exists grade text check (grade in ('1', '2', '3', '4', 'graduated')),
  add column if not exists primary_job_role_id text references public.job_roles (id) on delete set null,
  add column if not exists weekday_minutes smallint[],
  add column if not exists terms_agreed_at timestamptz,
  add column if not exists terms_version text check (terms_version is null or char_length(terms_version) <= 20);

-- 요일별 학습 시간: 7개, 각 0~720분(12시간), 30분 단위 (CHECK 에 서브쿼리를 쓸 수 없어 함수로 검사)
create or replace function public.valid_weekday_minutes(wm smallint[]) returns boolean
language plpgsql immutable set search_path = public as $$
declare m smallint;
begin
  if wm is null then return true; end if;
  if cardinality(wm) <> 7 then return false; end if;
  foreach m in array wm loop
    if m is null or m < 0 or m > 720 or m % 30 <> 0 then return false; end if;
  end loop;
  return true;
end $$;
alter table public.profiles add constraint profiles_weekday_minutes_check check (public.valid_weekday_minutes(weekday_minutes));

-- 알림 시각 08:00~22:00 (기존 행은 기본값 19:00 이라 문제없지만 안전하게 NOT VALID)
alter table public.profiles add constraint profiles_notify_time_check check (
  (notification_settings ->> 'studyStartTime') is null
  or ((notification_settings ->> 'studyStartTime') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and (notification_settings ->> 'studyStartTime') between '08:00' and '22:00')
) not valid;

-- 필수 약관 동의 없이 온보딩(가입) 완료 불가 — 기존 가입자(이미 onboarded)는 그대로 두고 앱에서 재동의를 받는다
create or replace function public.require_terms_on_onboarding() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.onboarded and new.terms_agreed_at is null and (tg_op = 'INSERT' or not old.onboarded) then
    raise exception '필수 약관에 동의해야 가입을 완료할 수 있습니다' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger profiles_require_terms before insert or update on public.profiles
  for each row execute function public.require_terms_on_onboarding();

-- REQ-USR-003: 동일 Google 계정 = 동일 auth.users.id = 프로필 1개 (profiles.id 가 PK 이자 auth.users FK).
-- 앱은 로그인할 때마다 이 함수를 호출해 프로필을 '없으면 만들고 있으면 그대로' 가져온다. 반복 호출해도 중복 생성되지 않는다.
-- is_new_user = 약관 동의 전(최초 가입 절차 미완료)
create or replace function public.ensure_my_profile()
returns table (profile_id uuid, created boolean, is_new_user boolean)
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n integer;
begin
  if uid is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  insert into public.profiles (id, name)
  select uid, left(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', ''), 40)
  from auth.users u where u.id = uid
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  return query select p.id, n > 0, (p.terms_agreed_at is null or not p.onboarded) from public.profiles p where p.id = uid;
end $$;
revoke all on function public.ensure_my_profile() from public, anon;
grant execute on function public.ensure_my_profile() to authenticated;

-- 프로필 저장 RPC: 새 필드 반영 (같은 이름으로 교체)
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
    notification_settings = coalesce(p_profile -> 'notification_settings', notification_settings),
    grade = case when p_profile ? 'grade' then p_profile ->> 'grade' else grade end,
    primary_job_role_id = case when p_profile ? 'primary_job_role_id' then p_profile ->> 'primary_job_role_id' else primary_job_role_id end,
    weekday_minutes = case when p_profile ? 'weekday_minutes' and jsonb_typeof(p_profile -> 'weekday_minutes') = 'array'
      then array(select jsonb_array_elements_text(p_profile -> 'weekday_minutes')::smallint)
      when p_profile ? 'weekday_minutes' then null else weekday_minutes end,
    -- 약관 동의 시각은 서버 시각으로 기록하고, 한 번 기록되면 덮어쓰지 않는다
    terms_agreed_at = case when terms_agreed_at is null and (p_profile ->> 'terms_agreed') = 'true' then now() else terms_agreed_at end,
    terms_version = case when terms_agreed_at is null and (p_profile ->> 'terms_agreed') = 'true' then p_profile ->> 'terms_version' else terms_version end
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

-- ───────────────────────── REQ-DAT-005 / 006: 출처·검증 상태·수정 이력 ─────────────────────────
alter table public.certifications
  add column if not exists source_name text,
  add column if not exists collection_method text not null default 'seed' check (collection_method in ('seed', 'manual', 'api')),
  add column if not exists verification_status text not null default 'unverified' check (verification_status in ('unverified', 'verified', 'needs_update'));

alter table public.job_roles
  add column if not exists source_name text,
  add column if not exists verified_at date,
  add column if not exists updated_at timestamptz not null default now();
create trigger job_roles_updated_at before update on public.job_roles
  for each row execute function public.set_updated_at();

alter table public.job_postings add column if not exists updated_at timestamptz not null default now();
create trigger job_postings_updated_at before update on public.job_postings
  for each row execute function public.set_updated_at();

-- 기초 데이터 변경 이력 (누가·언제·무엇을). 트리거만 기록하고 관리자만 조회한다. 기존 이력은 지우지 않는다.
create table public.catalog_change_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id text not null,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data jsonb,
  new_data jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
create index catalog_change_log_row_idx on public.catalog_change_log (table_name, row_id, changed_at desc);

create or replace function public.log_catalog_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare rid text;
begin
  rid := coalesce(
    case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end ->> 'id',
    concat_ws(':', case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end ->> 'company_id',
                   case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end ->> 'job_role_id')
  );
  insert into public.catalog_change_log (table_name, row_id, action, old_data, new_data, changed_by)
  values (tg_table_name, rid, tg_op,
          case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end,
          auth.uid());
  return null;
end $$;

-- ───────────────────────── REQ-JOB-004: 기업 정보 ─────────────────────────
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 80),
  industry text not null default '' check (char_length(industry) <= 40),
  description text not null default '' check (char_length(description) <= 500),
  homepage_url text check (homepage_url is null or homepage_url ~ '^https?://'),
  source_name text check (source_name is null or char_length(source_name) <= 120),
  source_url text check (source_url is null or source_url ~ '^https?://'),
  -- sample = 가상 샘플, unverified = 출처 확인 전, verified = 관리자가 출처를 확인함
  verification_status text not null default 'unverified' check (verification_status in ('sample', 'unverified', 'verified')),
  verified_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (verification_status <> 'verified' or (verified_at is not null and source_name is not null))
);
create trigger companies_updated_at before update on public.companies
  for each row execute function public.set_updated_at();

create table public.company_job_roles (
  company_id uuid not null references public.companies (id) on delete cascade,
  job_role_id text not null references public.job_roles (id) on delete cascade,
  required_skills text[] not null default '{}' check (cardinality(required_skills) <= 20),
  primary key (company_id, job_role_id)
);
create index company_job_roles_role_idx on public.company_job_roles (job_role_id);

alter table public.job_postings add column if not exists company_id uuid references public.companies (id) on delete set null;
create index job_postings_company_idx on public.job_postings (company_id);

-- ───────────────────────── REQ-NTF-005 / REQ-EXT-002: 원서 접수·시험 일정 ─────────────────────────
create table public.certification_exam_schedules (
  id uuid primary key default gen_random_uuid(),
  certification_id text not null references public.certifications (id) on delete cascade,
  round_name text not null check (char_length(round_name) between 1 and 40),
  registration_start date not null,
  registration_end date,
  exam_date date,
  source_url text check (source_url is null or source_url ~ '^https?://'),
  -- 수집된 일정은 pending_review → 관리자가 공식 출처 확인 후 verified. 알림은 verified 만 사용한다.
  verification_status text not null default 'pending_review' check (verification_status in ('pending_review', 'verified', 'rejected')),
  verified_at date,
  collected_by text not null default 'manual' check (collected_by in ('manual', 'api')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (certification_id, round_name),
  check (registration_end is null or registration_end >= registration_start),
  check (exam_date is null or exam_date >= registration_start),
  check (verification_status <> 'verified' or (verified_at is not null and source_url is not null))
);
create index exam_schedules_reg_idx on public.certification_exam_schedules (registration_start) where verification_status = 'verified';
create trigger exam_schedules_updated_at before update on public.certification_exam_schedules
  for each row execute function public.set_updated_at();

-- 변경 이력 트리거 연결
create trigger certifications_change_log after insert or update or delete on public.certifications for each row execute function public.log_catalog_change();
create trigger job_roles_change_log after insert or update or delete on public.job_roles for each row execute function public.log_catalog_change();
create trigger certification_topics_change_log after insert or update or delete on public.certification_topics for each row execute function public.log_catalog_change();
create trigger job_postings_change_log after insert or update or delete on public.job_postings for each row execute function public.log_catalog_change();
create trigger companies_change_log after insert or update or delete on public.companies for each row execute function public.log_catalog_change();
create trigger company_job_roles_change_log after insert or update or delete on public.company_job_roles for each row execute function public.log_catalog_change();
create trigger exam_schedules_change_log after insert or update or delete on public.certification_exam_schedules for each row execute function public.log_catalog_change();

-- ───────────────────────── REQ-PLN-010 / REQ-PRG-004 / REQ-PRG-008: 계획 상태 ─────────────────────────
alter table public.study_plans drop constraint if exists study_plans_status_check;
alter table public.study_plans add constraint study_plans_status_check check (status in ('active', 'paused', 'completed', 'archived'));
alter table public.study_plans
  add column if not exists completed_at timestamptz,
  add column if not exists completion_percent numeric(5, 1) check (completion_percent between 0 and 100),
  add column if not exists paused_at timestamptz;
alter table public.study_plans add constraint study_plans_paused_at_check check (status <> 'paused' or paused_at is not null);
-- 한 자격증에 '진행 중 또는 일시 중지' 계획은 하나만
create unique index study_plans_one_open_idx on public.study_plans (user_certification_id) where status in ('active', 'paused');

-- 서버 측 검증: 목표 완료(completed)는 대기 학습이 하나도 없고 완료 학습이 있을 때만 허용
create or replace function public.check_plan_completion() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    if exists (select 1 from public.study_tasks t where t.plan_id = new.id and t.status = 'pending') then
      raise exception '아직 완료하지 않은 학습이 있어 목표를 완료할 수 없습니다' using errcode = '23514';
    end if;
    if not exists (select 1 from public.study_tasks t where t.plan_id = new.id and t.status = 'done') then
      raise exception '완료한 학습이 없는 계획은 목표 완료로 바꿀 수 없습니다' using errcode = '23514';
    end if;
    new.completed_at := coalesce(new.completed_at, now());
  end if;
  return new;
end $$;
create trigger study_plans_completion_check before update of status on public.study_plans
  for each row execute function public.check_plan_completion();

create table public.plan_status_events (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.study_plans (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  event text not null check (event in ('pause', 'resume', 'complete', 'reopen', 'archive')),
  from_status text not null check (from_status in ('active', 'paused', 'completed', 'archived')),
  to_status text not null check (to_status in ('active', 'paused', 'completed', 'archived')),
  note text not null default '' check (char_length(note) <= 300),
  details jsonb not null default '{}' check (jsonb_typeof(details) = 'object'),
  occurred_at timestamptz not null default now()
);
create index plan_status_events_plan_idx on public.plan_status_events (plan_id, occurred_at desc);
create index plan_status_events_user_idx on public.plan_status_events (user_id);

-- 계획 상태 전환을 한 트랜잭션으로 적용: 작업 변경 → 계획 갱신 → 이력 기록 (SECURITY INVOKER: RLS 그대로)
create or replace function public.apply_plan_transition(p_plan jsonb, p_event jsonb, p_upserts jsonb, p_deletes uuid[], p_change jsonb)
returns void language plpgsql security invoker set search_path = public as $$
declare pid uuid := (p_plan ->> 'id')::uuid;
begin
  if not exists (select 1 from public.study_plans where id = pid and user_id = auth.uid()) then
    raise exception '학습 계획을 찾을 수 없습니다' using errcode = '42501';
  end if;
  if coalesce(jsonb_array_length(p_upserts), 0) > 0 or coalesce(cardinality(p_deletes), 0) > 0 or p_change is not null then
    perform public.apply_task_changes(p_upserts, p_deletes, p_change);
  end if;
  update public.study_plans set
    status = p_plan ->> 'status',
    target_date = coalesce((p_plan ->> 'target_date')::date, target_date),
    daily_minutes = coalesce((p_plan ->> 'daily_minutes')::integer, daily_minutes),
    study_weekdays = case when p_plan ? 'study_weekdays' then array(select jsonb_array_elements_text(p_plan -> 'study_weekdays')::smallint) else study_weekdays end,
    completed_at = case when p_plan ? 'completed_at' then (p_plan ->> 'completed_at')::timestamptz else completed_at end,
    completion_percent = case when p_plan ? 'completion_percent' then (p_plan ->> 'completion_percent')::numeric else completion_percent end,
    paused_at = (p_plan ->> 'paused_at')::timestamptz
  where id = pid;
  if p_event is not null then
    insert into public.plan_status_events (id, plan_id, user_id, event, from_status, to_status, note, details, occurred_at)
    values (coalesce((p_event ->> 'id')::uuid, gen_random_uuid()), pid, auth.uid(), p_event ->> 'event', p_event ->> 'from_status',
            p_event ->> 'to_status', coalesce(p_event ->> 'note', ''), coalesce(p_event -> 'details', '{}'),
            coalesce((p_event ->> 'occurred_at')::timestamptz, now()));
  end if;
end $$;
revoke all on function public.apply_plan_transition(jsonb, jsonb, jsonb, uuid[], jsonb) from public, anon;
grant execute on function public.apply_plan_transition(jsonb, jsonb, jsonb, uuid[], jsonb) to authenticated;

-- ───────────────────────── REQ-PRG-007: 실제 학습 시간 기록 ─────────────────────────
create table public.study_time_logs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.study_tasks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  minutes integer not null check (minutes between 1 and 720),
  studied_on date not null,
  created_at timestamptz not null default now()
);
create index study_time_logs_task_idx on public.study_time_logs (task_id);
create index study_time_logs_user_idx on public.study_time_logs (user_id, studied_on);

-- 한 학습 항목 합계 24시간 이하 + 작업 소유자 일치 검사, 그리고 actual_minutes 를 기록 합계로 갱신
create or replace function public.check_time_log() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from public.study_tasks t where t.id = new.task_id and t.user_id = new.user_id) then
    raise exception '학습 항목 소유자와 기록 작성자가 다릅니다' using errcode = '23514';
  end if;
  if coalesce((select sum(minutes) from public.study_time_logs where task_id = new.task_id), 0) + new.minutes > 1440 then
    raise exception '한 학습 항목의 실제 공부 시간 합계는 1440분을 넘을 수 없습니다' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger study_time_logs_check before insert on public.study_time_logs
  for each row execute function public.check_time_log();

create or replace function public.sync_actual_minutes() returns trigger
language plpgsql set search_path = public as $$
declare tid uuid := coalesce(new.task_id, old.task_id);
begin
  update public.study_tasks
     set actual_minutes = (select sum(minutes) from public.study_time_logs where task_id = tid)
   where id = tid;
  return null;
end $$;
create trigger study_time_logs_sync after insert or delete on public.study_time_logs
  for each row execute function public.sync_actual_minutes();

-- ───────────────────────── REQ-QLT-008: 사용자 문의 및 오류 제보 ─────────────────────────
create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  category text not null check (category in ('cert_info_error', 'app_bug', 'feature', 'account', 'other')),
  title text not null check (char_length(btrim(title)) between 2 and 100),
  content text not null check (char_length(btrim(content)) between 5 and 2000),
  status text not null default 'received' check (status in ('received', 'in_progress', 'resolved', 'rejected')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index inquiries_user_idx on public.inquiries (user_id, created_at desc);
create index inquiries_status_idx on public.inquiries (status, created_at desc);

-- 작성자는 처리 상태·관리자 답변을 바꿀 수 없다 (RLS 로 update 자체도 관리자만 허용)
create or replace function public.guard_inquiry() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if current_user in ('anon', 'authenticated') and not public.is_admin() then
      new.status := 'received';
      new.admin_note := null;
      new.resolved_at := null;
    end if;
  else
    new.updated_at := now();
    if new.user_id <> old.user_id or new.title <> old.title or new.content <> old.content or new.category <> old.category or new.created_at <> old.created_at then
      raise exception '문의 내용은 수정할 수 없습니다' using errcode = '42501';
    end if;
    new.resolved_at := case when new.status in ('resolved', 'rejected') then coalesce(old.resolved_at, now()) else null end;
  end if;
  return new;
end $$;
create trigger inquiries_guard before insert or update on public.inquiries
  for each row execute function public.guard_inquiry();

-- ───────────────────────── REQ-QLT-007: 푸시 발송 결과 기록 ─────────────────────────
create table public.push_delivery_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  subscription_id uuid references public.push_subscriptions (id) on delete set null,
  dedupe_key text not null,
  status text not null check (status in ('sent', 'failed', 'expired')),
  error text,
  created_at timestamptz not null default now()
);
-- 같은 구독에 같은 알림은 한 번만 '발송 성공'으로 기록 (재시도 시 중복 발송 방지 근거)
create unique index push_delivery_once_idx on public.push_delivery_log (subscription_id, dedupe_key) where status = 'sent';
create index push_delivery_user_idx on public.push_delivery_log (user_id, created_at desc);

-- 알림 종류 확장
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'study_start', 'overdue', 'exam_d7', 'exam_d3', 'exam_d1', 'schedule_change', 'system', 'registration', 'goal_complete', 'inquiry'
));

-- ───────────────────────── 권한(GRANT) + RLS ─────────────────────────
grant select on public.companies, public.company_job_roles, public.certification_exam_schedules to anon;
grant select, insert, update, delete on public.companies, public.company_job_roles, public.certification_exam_schedules to authenticated;
grant select on public.catalog_change_log to authenticated;
grant select, insert on public.plan_status_events to authenticated;
grant select, insert, delete on public.study_time_logs to authenticated;
grant select, insert, update on public.inquiries to authenticated;
grant select on public.push_delivery_log to authenticated;

alter table public.companies enable row level security;
alter table public.company_job_roles enable row level security;
alter table public.certification_exam_schedules enable row level security;
alter table public.catalog_change_log enable row level security;
alter table public.plan_status_events enable row level security;
alter table public.study_time_logs enable row level security;
alter table public.inquiries enable row level security;
alter table public.push_delivery_log enable row level security;

-- 공용 카탈로그: 누구나 읽기, 관리자만 쓰기
create policy companies_read on public.companies for select to anon, authenticated using (true);
create policy companies_admin_write on public.companies for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy company_job_roles_read on public.company_job_roles for select to anon, authenticated using (true);
create policy company_job_roles_admin_write on public.company_job_roles for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy exam_schedules_read on public.certification_exam_schedules for select to anon, authenticated using (true);
create policy exam_schedules_admin_write on public.certification_exam_schedules for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy catalog_change_log_admin_read on public.catalog_change_log for select to authenticated using (public.is_admin());

-- 계획 이력: 본인 계획에만
create policy plan_status_events_owner_read on public.plan_status_events for select to authenticated using (user_id = (select auth.uid()));
create policy plan_status_events_owner_insert on public.plan_status_events for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.study_plans p where p.id = plan_id and p.user_id = (select auth.uid())));

-- 학습 시간 기록: 본인 작업에만 (수정은 없음 — 지우고 다시 기록)
create policy study_time_logs_owner_read on public.study_time_logs for select to authenticated using (user_id = (select auth.uid()));
create policy study_time_logs_owner_insert on public.study_time_logs for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.study_tasks t where t.id = task_id and t.user_id = (select auth.uid())));
create policy study_time_logs_owner_delete on public.study_time_logs for delete to authenticated using (user_id = (select auth.uid()));

-- 문의: 작성자는 본인 것만 조회·등록, 관리자는 전체 조회·상태 변경
create policy inquiries_read on public.inquiries for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy inquiries_insert on public.inquiries for insert to authenticated with check (user_id = (select auth.uid()));
create policy inquiries_admin_update on public.inquiries for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- 푸시 발송 기록: 본인 것만 조회 (기록은 서버 함수가 service_role 로 작성)
create policy push_delivery_owner_read on public.push_delivery_log for select to authenticated using (user_id = (select auth.uid()));
