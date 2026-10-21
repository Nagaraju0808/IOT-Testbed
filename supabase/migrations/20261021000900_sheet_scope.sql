-- =====================================================================
-- 0009 Scope reduced to the team's two spreadsheets:
--   * "IoT DDoS Testbed — Device Tracker.xlsx"       -> devices (+ serial_no)
--   * "Benign_Activity_Schedule_and_Run_Log.xlsx"
--        Device map tab                              -> device_map
--        Run log tab                                 -> run_log
--        Daily checklist tab                         -> daily_checklist
--        Weekly schedule / Alexa queries / Lists     -> static data in the app
--
-- Older tables (captures, attack runs, reports, ...) are kept untouched so
-- no data is lost; the website simply no longer shows them.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Device Tracker: S.No column; duplicates are now prevented by S.No
-- (the sheet has three rows with the same item and make/model).
-- Tracked changes no longer require a typed reason (history is still kept).
-- ---------------------------------------------------------------------
alter table public.devices add column if not exists serial_no integer check (serial_no is null or serial_no > 0);
drop index if exists public.devices_unique_active;
create unique index if not exists devices_serial_active
  on public.devices (serial_no) where deleted_at is null and serial_no is not null;

create or replace function public.tg_device_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  f text;
  v_old text;
  v_new text;
  v_reason text := coalesce(nullif(trim(new.change_reason), ''), 'Edited');
  tracked text[] := array['firmware_version', 'ip_identifier', 'mac_identifier', 'role'];
begin
  if tg_op = 'INSERT' then
    foreach f in array tracked loop
      v_new := to_jsonb(new) ->> f;
      if v_new is not null then
        insert into public.device_changes (device_id, field, old_value, new_value, reason, changed_by)
        values (new.id, f, null, v_new, coalesce(nullif(trim(new.change_reason), ''), 'Initial registration'), auth.uid());
      end if;
    end loop;
    return new;
  end if;

  foreach f in array tracked loop
    v_old := to_jsonb(old) ->> f;
    v_new := to_jsonb(new) ->> f;
    if v_old is distinct from v_new then
      insert into public.device_changes (device_id, field, old_value, new_value, reason, changed_by)
      values (new.id, f, v_old, v_new, v_reason, auth.uid());
    end if;
  end loop;

  if old.recorded_status is distinct from new.recorded_status then
    new.status_recorded_at := now();
    insert into public.device_changes (device_id, field, old_value, new_value, reason, changed_by)
    values (new.id, 'recorded_status', old.recorded_status, new.recorded_status, v_reason, auth.uid());
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Device map (codes used in the run log)
-- ---------------------------------------------------------------------
create table public.device_map (
  id            uuid primary key default gen_random_uuid(),
  code          text not null check (code ~ '^[A-Z0-9_-]{1,16}$'),
  device        text not null check (length(trim(device)) > 0),
  ip            text,
  mac           text,
  role          text,
  firmware      text,
  notes         text,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text
);
create unique index device_map_code_active on public.device_map (code) where deleted_at is null;

-- no prefix: the code is entered by the team (PI, CAM, ESP1 ...) and is
-- immutable after creation because run-log rows refer to it
create trigger a_meta before insert or update on public.device_map
for each row when (not public.restore_mode()) execute function public.tg_record_meta();
create trigger z_audit after insert or update or delete on public.device_map
for each row when (not public.restore_mode()) execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Run log: one row per event (ground truth for dataset labels)
-- ---------------------------------------------------------------------
create table public.run_log (
  id             uuid primary key default gen_random_uuid(),
  code           text unique,                -- Event ID, E0001 ...
  event_date     date not null,
  start_time     time(0) not null,
  end_time       time(0),
  device_code    text not null,
  device_name    text not null default '',   -- filled from the device map
  action         text not null check (length(trim(action)) > 0),
  method         text,
  scripted       boolean,
  alexa_query_no integer check (alexa_query_no is null or alexa_query_no > 0),
  operator_id    uuid references public.team_members (user_id),
  notes          text,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text,
  constraint run_log_times check (end_time is null or end_time >= start_time)
);
create index run_log_when_idx on public.run_log (event_date desc, start_time desc);

create or replace function public.next_event_code() returns text
language plpgsql security definer set search_path = public as $$
declare v integer;
begin
  insert into public.code_counters as c (prefix, last_value) values ('EVENT', 1)
  on conflict (prefix) do update set last_value = c.last_value + 1
  returning last_value into v;
  return 'E' || lpad(v::text, 4, '0');
end $$;

create or replace function public.tg_run_log_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if tg_op = 'INSERT' and (auth.uid() is not null or new.code is null) then
    new.code := public.next_event_code();
  end if;
  if tg_op = 'INSERT' or new.device_code is distinct from old.device_code then
    select device into v_name from public.device_map where code = new.device_code and deleted_at is null;
    if v_name is null then
      raise exception 'Unknown device code "%". Add it to the Device map first.', new.device_code
        using errcode = 'check_violation';
    end if;
    new.device_name := v_name;
  end if;
  return new;
end $$;

create trigger a_meta before insert or update on public.run_log
for each row when (not public.restore_mode()) execute function public.tg_record_meta();
create trigger b_rules before insert or update on public.run_log
for each row when (not public.restore_mode()) execute function public.tg_run_log_rules();
create trigger z_audit after insert or update or delete on public.run_log
for each row when (not public.restore_mode()) execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Daily checklist: one row per date
-- ---------------------------------------------------------------------
create table public.daily_checklist (
  id               uuid primary key default gen_random_uuid(),
  code             text unique,
  day_no           integer check (day_no is null or day_no > 0),
  check_date       date not null,
  capture_running  text check (capture_running in ('done', 'not_done', 'issue')),
  drops_zero       text check (drops_zero in ('done', 'not_done', 'issue')),
  chrony_am        text check (chrony_am in ('done', 'not_done', 'issue')),
  chrony_pm        text check (chrony_pm in ('done', 'not_done', 'issue')),
  stripchart_saved text check (stripchart_saved in ('done', 'not_done', 'issue')),
  dnsmasq_saved    text check (dnsmasq_saved in ('done', 'not_done', 'issue')),
  unknown_device   text check (unknown_device in ('yes', 'no')),
  telemetry_ok     text check (telemetry_ok in ('done', 'not_done', 'issue')),
  backup_copied    text check (backup_copied in ('done', 'not_done', 'issue')),
  issues_notes     text,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text
);
create unique index daily_checklist_one_per_day on public.daily_checklist (check_date) where deleted_at is null;

create trigger a_meta before insert or update on public.daily_checklist
for each row when (not public.restore_mode()) execute function public.tg_record_meta('DAY');
create trigger z_audit after insert or update or delete on public.daily_checklist
for each row when (not public.restore_mode()) execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- RLS: same rules as every other research table
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['device_map', 'run_log', 'daily_checklist'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('create policy team_select on public.%I for select to authenticated using (public.is_team_member())', t);
    execute format('create policy team_insert on public.%I for insert to authenticated with check (public.is_team_member())', t);
    execute format('create policy team_update on public.%I for update to authenticated using (public.is_team_member()) with check (public.is_team_member())', t);
  end loop;
end $$;

revoke execute on function public.next_event_code() from public, anon, authenticated;
revoke execute on function public.tg_run_log_rules() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- save_record: allow the new tables
-- ---------------------------------------------------------------------
create or replace function public.save_record(
  p_table  text,
  p_id     uuid,
  p_values jsonb,
  p_links  jsonb default '[]'::jsonb
) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_cols   text;
  v_row    jsonb;
  v_id     uuid;
  v_link   jsonb;
  v_ids    uuid[];
  allowed_tables text[] := array[
    'devices', 'device_map', 'run_log', 'daily_checklist',
    'daily_reports', 'config_changes', 'captures', 'attack_runs', 'impact_measurements',
    'clock_checks', 'problems', 'decisions', 'validation_exceptions', 'milestones', 'backup_records'];
  link_defs jsonb := '{
    "capture_devices":  ["capture_id",  "device_id"],
    "run_sources":      ["run_id",      "device_id"],
    "run_configs":      ["run_id",      "config_change_id"],
    "decision_members": ["decision_id", "member_id"],
    "decision_configs": ["decision_id", "config_change_id"],
    "decision_runs":    ["decision_id", "run_id"],
    "report_configs":   ["report_id",   "config_change_id"],
    "report_captures":  ["report_id",   "capture_id"],
    "report_runs":      ["report_id",   "run_id"],
    "report_problems":  ["report_id",   "problem_id"],
    "report_decisions": ["report_id",   "decision_id"]
  }'::jsonb;
  v_parent text;
  v_child  text;
begin
  if not (p_table = any (allowed_tables)) then
    raise exception 'save_record: table % is not allowed', p_table;
  end if;
  if jsonb_typeof(p_values) <> 'object' then
    raise exception 'save_record: values must be an object';
  end if;

  p_values := p_values - 'id' - 'created_at' - 'created_by' - 'updated_at' - 'updated_by' - 'deleted_by';
  -- record codes are generated by the database, except device_map codes which the team chooses
  if p_table <> 'device_map' or p_id is not null then
    p_values := p_values - 'code';
  end if;

  select string_agg(format('%I', k), ', ') into v_cols from jsonb_object_keys(p_values) k;

  if p_id is null then
    if v_cols is null then
      raise exception 'save_record: nothing to insert';
    end if;
    execute format(
      'insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1) returning to_jsonb(%1$I.*)',
      p_table, v_cols) using p_values into v_row;
  else
    if v_cols is not null then
      execute format(
        'update public.%1$I set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $1)) where id = $2 returning to_jsonb(%1$I.*)',
        p_table, v_cols) using p_values, p_id into v_row;
    else
      execute format('select to_jsonb(t.*) from public.%I t where id = $1', p_table) using p_id into v_row;
    end if;
    if v_row is null then
      raise exception 'Record not found or not accessible' using errcode = 'no_data_found';
    end if;
  end if;

  v_id := (v_row ->> 'id')::uuid;

  for v_link in select * from jsonb_array_elements(coalesce(p_links, '[]'::jsonb)) loop
    if not (link_defs ? (v_link ->> 'table')) then
      raise exception 'save_record: link table % is not allowed', v_link ->> 'table';
    end if;
    v_parent := link_defs -> (v_link ->> 'table') ->> 0;
    v_child  := link_defs -> (v_link ->> 'table') ->> 1;
    select coalesce(array_agg(distinct x::uuid), '{}') into v_ids
      from jsonb_array_elements_text(coalesce(v_link -> 'ids', '[]'::jsonb)) x;
    execute format('delete from public.%I where %I = $1 and not (%I = any ($2))',
                   v_link ->> 'table', v_parent, v_child) using v_id, v_ids;
    execute format('insert into public.%1$I (%2$I, %3$I) select $1, c from unnest($2) c on conflict (%2$I, %3$I) do nothing',
                   v_link ->> 'table', v_parent, v_child) using v_id, v_ids;
  end loop;

  return v_row;
end $$;
