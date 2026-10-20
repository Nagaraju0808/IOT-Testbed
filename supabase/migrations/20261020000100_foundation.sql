-- =====================================================================
-- 0001 Foundation: team membership, record codes, record metadata,
-- soft delete and the append-only audit log.
--
-- Every research table in later migrations reuses the trigger functions
-- defined here:
--   tg_record_meta(prefix)  BEFORE INSERT/UPDATE  attribution + codes + soft delete
--   tg_audit()              AFTER  INSERT/UPDATE/DELETE  writes audit_log
-- =====================================================================

-- gen_random_uuid() is built into Postgres 13+; no extension required.

-- ---------------------------------------------------------------------
-- Team members. Rows are created ONLY by the trusted provisioning script
-- (service role). The app itself cannot add, remove or change members.
-- All active members have identical permissions; role_label is purely
-- descriptive (research lead / student researcher).
-- ---------------------------------------------------------------------
create table public.team_members (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (length(trim(display_name)) > 0),
  initials     text not null check (length(initials) between 1 and 3),
  role_label   text not null check (role_label in ('research_lead', 'student_researcher')),
  email        text,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

comment on table public.team_members is
  'The (at most three) authorised researchers. Provisioned out-of-band by scripts/provision-user.mjs. role_label never changes permissions.';

-- Hard limit: at most three active members.
create or replace function public.tg_team_limit() returns trigger
language plpgsql as $$
begin
  if new.active and (
    select count(*) from public.team_members
    where active and user_id <> new.user_id
  ) >= 3 then
    raise exception 'The team is limited to three active members'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger team_limit before insert or update on public.team_members
for each row execute function public.tg_team_limit();

-- True when the caller is an active team member. SECURITY DEFINER so RLS
-- policies can call it without exposing team_members to non-members.
create or replace function public.is_team_member() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from public.team_members
    where user_id = auth.uid() and active
  );
$$;

-- ---------------------------------------------------------------------
-- Human-readable record codes (DEV-001, CAP-014 ...). Codes are never
-- reused, so restoring a record from Trash cannot create a duplicate.
-- ---------------------------------------------------------------------
create table public.code_counters (
  prefix text primary key,
  last_value integer not null default 0
);

create or replace function public.next_code(p_prefix text) returns text
language plpgsql security definer set search_path = public as $$
declare v integer;
begin
  insert into public.code_counters as c (prefix, last_value) values (p_prefix, 1)
  on conflict (prefix) do update set last_value = c.last_value + 1
  returning last_value into v;
  return p_prefix || '-' || lpad(v::text, 3, '0');
end $$;

-- ---------------------------------------------------------------------
-- Record metadata trigger. Expects the standard columns:
--   code, created_at, created_by, updated_at, updated_by,
--   deleted_at, deleted_by, delete_reason
-- TG_ARGV[0] = code prefix.
-- ---------------------------------------------------------------------
create or replace function public.tg_record_meta() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  actor uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    -- The authenticated user is always the creator; a NULL actor only
    -- happens for trusted server-side jobs (service role / restores).
    new.created_by := coalesce(actor, new.created_by);
    new.updated_by := new.created_by;
    -- App users always receive a fresh server-generated code; trusted
    -- restores (actor is NULL) may keep the code from the backup.
    if tg_argv[0] is not null and (actor is not null or new.code is null) then
      new.code := public.next_code(tg_argv[0]);
    end if;
    if actor is not null then
      -- New records always start outside Trash.
      new.deleted_at := null;
      new.deleted_by := null;
      new.delete_reason := null;
    end if;
    return new;
  end if;

  -- UPDATE: identity and creation data are immutable.
  new.id := old.id;
  new.code := old.code;
  new.created_at := old.created_at;
  new.created_by := old.created_by;
  new.updated_at := now();
  new.updated_by := coalesce(actor, new.updated_by);

  if old.deleted_at is null and new.deleted_at is not null then
    -- moved to Trash
    new.deleted_at := now();
    new.deleted_by := coalesce(actor, new.deleted_by);
  elsif old.deleted_at is not null and new.deleted_at is null then
    -- restored from Trash
    new.deleted_by := null;
    new.delete_reason := null;
  elsif old.deleted_at is not null and new.deleted_at is not null then
    raise exception 'This record is in Trash. Restore it before editing.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Append-only audit log.
-- ---------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id    uuid,
  action      text not null check (action in
               ('create', 'update', 'delete', 'restore', 'hard_delete', 'link', 'unlink', 'export', 'validation_run', 'backup')),
  table_name  text not null,
  record_id   uuid,
  record_code text,
  changes     jsonb not null default '{}'::jsonb,
  details     jsonb not null default '{}'::jsonb
);

create index audit_log_record_idx on public.audit_log (table_name, record_id, occurred_at desc);
create index audit_log_time_idx on public.audit_log (occurred_at desc);
create index audit_log_actor_idx on public.audit_log (actor_id, occurred_at desc);

comment on table public.audit_log is
  'Append-only. Written only by SECURITY DEFINER triggers/functions. UPDATE is always blocked; DELETE only by an explicit retention purge run with the service role.';

create or replace function public.tg_audit_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'audit_log is append-only' using errcode = 'insufficient_privilege';
  end if;
  -- DELETE: only the retention purge (service role / owner) may delete.
  if current_setting('app.audit_purge', true) is distinct from 'on'
     or current_user not in ('postgres', 'service_role', 'supabase_admin') then
    raise exception 'audit_log is append-only' using errcode = 'insufficient_privilege';
  end if;
  return old;
end $$;

create trigger audit_log_guard before update or delete on public.audit_log
for each row execute function public.tg_audit_guard();

-- Diff of changed keys {key: {old, new}} ignoring bookkeeping columns.
create or replace function public.jsonb_diff(p_old jsonb, p_new jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_object_agg(k, jsonb_build_object('old', p_old -> k, 'new', p_new -> k)), '{}'::jsonb)
  from (
    select k from jsonb_object_keys(coalesce(p_old, '{}') || coalesce(p_new, '{}')) as k
    where k not in ('updated_at', 'updated_by', 'change_reason')
      and (p_old -> k) is distinct from (p_new -> k)
  ) s;
$$;

create or replace function public.tg_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_action text;
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_is_link boolean := tg_argv[0] = 'link';
  v_changes jsonb;
begin
  if tg_op = 'INSERT' then
    v_action := case when v_is_link then 'link' else 'create' end;
    v_changes := v_new;
  elsif tg_op = 'DELETE' then
    v_action := case when v_is_link then 'unlink' else 'hard_delete' end;
    v_changes := v_old;
  else
    v_changes := public.jsonb_diff(v_old, v_new);
    if v_changes = '{}'::jsonb then
      return null; -- nothing meaningful changed
    end if;
    if (v_old ->> 'deleted_at') is null and (v_new ->> 'deleted_at') is not null then
      v_action := 'delete';
    elsif (v_old ->> 'deleted_at') is not null and (v_new ->> 'deleted_at') is null then
      v_action := 'restore';
    else
      v_action := 'update';
    end if;
  end if;

  insert into public.audit_log (actor_id, action, table_name, record_id, record_code, changes, details)
  values (
    auth.uid(),
    v_action,
    tg_table_name,
    -- link tables are attributed to their parent record
    case when v_is_link then (v_row ->> tg_argv[1])::uuid
         when (v_row ->> 'id') ~ '^[0-9a-f-]{36}$' then (v_row ->> 'id')::uuid end,
    coalesce(v_row ->> 'code', v_row ->> 'key'),
    v_changes,
    case when nullif(current_setting('app.change_reason', true), '') is not null
         then jsonb_build_object('reason', current_setting('app.change_reason', true))
         when (v_new ->> 'delete_reason') is not null and v_action = 'delete'
         then jsonb_build_object('reason', v_new ->> 'delete_reason')
         else '{}'::jsonb end
  );
  return null;
end $$;

-- Export / validation / backup events recorded from the app.
create or replace function public.log_event(p_action text, p_table text, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_team_member() then
    raise exception 'Not authorised' using errcode = 'insufficient_privilege';
  end if;
  if p_action not in ('export', 'validation_run', 'backup') then
    raise exception 'Unsupported event type %', p_action;
  end if;
  insert into public.audit_log (actor_id, action, table_name, details)
  values (auth.uid(), p_action, coalesce(p_table, '*'), coalesce(p_details, '{}'::jsonb));
end $$;

-- Retention purge. Policy (see docs/SECURITY.md): audit events are kept
-- for the life of the project. This function exists for the documented
-- end-of-retention purge and is executable by the service role only.
create or replace function public.purge_audit_before(p_before timestamptz) returns bigint
language plpgsql as $$
declare n bigint;
begin
  perform set_config('app.audit_purge', 'on', true);
  delete from public.audit_log where occurred_at < p_before;
  get diagnostics n = row_count;
  perform set_config('app.audit_purge', 'off', true);
  return n;
end $$;

-- Generic record history log used for re-labelling experimental
-- conditions (captures, attack runs). Append-only.
create table public.record_relabels (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  record_id   uuid not null,
  field       text not null,
  old_value   text,
  new_value   text,
  reason      text not null check (length(trim(reason)) > 0),
  changed_by  uuid,
  changed_at  timestamptz not null default now()
);
create index record_relabels_record_idx on public.record_relabels (table_name, record_id, changed_at);

-- Helper used by experiment triggers: record a guarded field change and
-- require a reason.
create or replace function public.require_relabel(
  p_table text, p_id uuid, p_field text, p_old text, p_new text, p_reason text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_old is not distinct from p_new then
    return;
  end if;
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'Changing "%" on an existing record requires a reason (change_reason).', p_field
      using errcode = 'check_violation';
  end if;
  insert into public.record_relabels (table_name, record_id, field, old_value, new_value, reason, changed_by)
  values (p_table, p_id, p_field, p_old, p_new, p_reason, auth.uid());
end $$;

-- ---------------------------------------------------------------------
-- change_reason is a transient column (devices, captures, attack_runs).
-- This trigger runs after the rule triggers (name sorts last), hands the
-- reason to tg_audit through a transaction-local setting and clears the
-- column, so an old reason can never be silently reused by a later edit.
-- ---------------------------------------------------------------------
create or replace function public.tg_clear_change_reason() returns trigger
language plpgsql as $$
begin
  perform set_config('app.change_reason', coalesce(new.change_reason, ''), true);
  new.change_reason := null;
  return new;
end $$;
