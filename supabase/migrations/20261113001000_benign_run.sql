-- =====================================================================
-- 0010 The 14-day benign run.
--
--   * activity_schedule      the planned activities (weekday / Saturday /
--                            Sunday), edited only with a change reason
--   * run_log                schedule link, several device codes per
--                            event, operator always set, unscripted
--                            events need a note
--   * app_settings           benign_run.start / days / target
--   * daily_checklist        new evidence items, day_no from the run start
--   * captures               correction_summary.csv values + import RPC
--   * devices                link to the Device map (map_code), hub IP fix
--
-- Nothing is removed or renamed; existing rows are kept.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Activity schedule
-- ---------------------------------------------------------------------
create table public.activity_schedule (
  id             uuid primary key default gen_random_uuid(),
  code           text unique,                -- SCH-001 ...
  day_type       text not null check (day_type in ('weekday', 'saturday', 'sunday')),
  planned_time   time(0) not null,
  activity_key   text not null check (activity_key ~ '^[A-Z0-9_]{1,32}$'),
  description    text not null check (length(trim(description)) > 0),
  device_codes   text[] not null default '{}' check (cardinality(device_codes) > 0),
  method         text not null check (method in ('in_person', 'app_mobile_data', 'voice', 'physical_switch')),
  notes          text,
  sort_order     integer not null default 0,
  active         boolean not null default true,
  effective_from date not null default current_date,
  change_reason  text, -- transient: reason for an edit, cleared by trigger
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text
);
create index activity_schedule_day_idx on public.activity_schedule (day_type, planned_time);

-- Every device code must exist in the Device map (checked for app users;
-- trusted jobs such as this seed may run before the map is filled).
create or replace function public.check_device_codes(p_codes text[]) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  c text;
  v_name text;
  v_names text[] := '{}';
begin
  if p_codes is null or cardinality(p_codes) = 0 then
    raise exception 'Choose at least one device code.' using errcode = 'check_violation';
  end if;
  foreach c in array p_codes loop
    select device into v_name from public.device_map where code = c and deleted_at is null;
    if v_name is null then
      raise exception 'Unknown device code "%". Add it to the Device map first.', c using errcode = 'check_violation';
    end if;
    v_names := v_names || v_name;
  end loop;
  return array_to_string(v_names, ' + ');
end $$;

-- The schedule must not change silently during the run: every edit of a
-- planned value needs a reason, kept in record_relabels and the audit log.
create or replace function public.tg_schedule_rules() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.device_codes := array(select x from unnest(new.device_codes) with ordinality u(x, n) where x is not null group by x order by min(n));
  if auth.uid() is not null and (tg_op = 'INSERT' or new.device_codes is distinct from old.device_codes) then
    perform public.check_device_codes(new.device_codes);
  end if;
  if tg_op = 'UPDATE' and new.deleted_at is not distinct from old.deleted_at then
    perform public.require_relabel('activity_schedule', old.id, 'day_type', old.day_type, new.day_type, new.change_reason);
    perform public.require_relabel('activity_schedule', old.id, 'planned_time', old.planned_time::text, new.planned_time::text, new.change_reason);
    perform public.require_relabel('activity_schedule', old.id, 'activity_key', old.activity_key, new.activity_key, new.change_reason);
    perform public.require_relabel('activity_schedule', old.id, 'description', old.description, new.description, new.change_reason);
    perform public.require_relabel('activity_schedule', old.id, 'device_codes', array_to_string(old.device_codes, ','), array_to_string(new.device_codes, ','), new.change_reason);
    perform public.require_relabel('activity_schedule', old.id, 'method', old.method, new.method, new.change_reason);
    perform public.require_relabel('activity_schedule', old.id, 'notes', old.notes, new.notes, new.change_reason);
    perform public.require_relabel('activity_schedule', old.id, 'sort_order', old.sort_order::text, new.sort_order::text, new.change_reason);
    perform public.require_relabel('activity_schedule', old.id, 'active', old.active::text, new.active::text, new.change_reason);
    perform public.require_relabel('activity_schedule', old.id, 'effective_from', old.effective_from::text, new.effective_from::text, new.change_reason);
  end if;
  return new;
end $$;

create trigger a_meta before insert or update on public.activity_schedule
for each row when (not public.restore_mode()) execute function public.tg_record_meta('SCH');
create trigger b_rules before insert or update on public.activity_schedule
for each row when (not public.restore_mode()) execute function public.tg_schedule_rules();
create trigger y_clear_reason before insert or update on public.activity_schedule
for each row execute function public.tg_clear_change_reason();
create trigger z_audit after insert or update or delete on public.activity_schedule
for each row when (not public.restore_mode()) execute function public.tg_audit();

-- Seed: weekday = Monday to Friday. Sunday has no rows (idle all day);
-- 17:00-09:00 is idle every day.
insert into public.activity_schedule (day_type, planned_time, activity_key, description, device_codes, method, notes, sort_order, effective_from) values
  ('weekday', '09:00', 'LIGHTS_ON',        'Lights ON',                                     '{LIGHTS}',               'physical_switch', null, 10, '2026-10-01'),
  ('weekday', '09:15', 'PLUG',             'Toggle Tapo plug, then Wipro plug (app)',       '{TAPO,WIPRO}',           'app_mobile_data', null, 20, '2026-10-01'),
  ('weekday', '09:30', 'DOOR_MOTION',      'Open/close both doors fully + walk past PIR',   '{DOOR1,DOOR2,ESP3}',     'in_person',       null, 30, '2026-10-01'),
  ('weekday', '09:45', 'ALEXA',            '2 Alexa voice queries (next 2 from list)',      '{ECHO}',                 'voice',           null, 40, '2026-10-01'),
  ('weekday', '10:00', 'CAM',              'Camera live view 5 min (app)',                  '{CAM}',                  'app_mobile_data', null, 50, '2026-10-01'),
  ('weekday', '10:15', 'SOIL',             'Water the soil pot a little',                   '{ESP1}',                 'in_person',       null, 60, '2026-10-01'),
  ('weekday', '10:30', 'DIST',             'Object ~30 cm in front of HC-SR04, 10 s',       '{ESP2}',                 'in_person',       null, 70, '2026-10-01'),
  ('weekday', '10:45', 'PLUG',             'Toggle Tapo plug, then Wipro plug (app)',       '{TAPO,WIPRO}',           'app_mobile_data', null, 80, '2026-10-01'),
  ('weekday', '11:00', 'DOOR_MOTION',      'Doors + PIR (Wednesday: also smoke test)',      '{DOOR1,DOOR2,ESP3}',     'in_person',       'Wednesday: also press the test button on SMOKE1 and SMOKE2 once each.', 90, '2026-10-01'),
  ('weekday', '11:15', 'ECHO_APP',         'Play music 2 min from Alexa app, then stop',    '{ECHO}',                 'app_mobile_data', null, 100, '2026-10-01'),
  ('weekday', '11:30', 'ALEXA',            '2 Alexa voice queries',                         '{ECHO}',                 'voice',           null, 110, '2026-10-01'),
  ('weekday', '11:45', 'T100',             'Walk past the Tapo T100 only',                  '{T100,HUB}',             'in_person',       null, 120, '2026-10-01'),
  ('weekday', '12:00', 'DOOR_MOTION_DIST', 'Doors + PIR + distance',                        '{DOOR1,DOOR2,ESP3,ESP2}', 'in_person',      null, 130, '2026-10-01'),
  ('weekday', '12:15', 'PLUG',             'Toggle Tapo plug, then Wipro plug (app)',       '{TAPO,WIPRO}',           'app_mobile_data', null, 140, '2026-10-01'),
  ('weekday', '12:30', 'TOUCH',            'Tap touch sensor 3 times, about 1 per second',  '{ESP1}',                 'in_person',       null, 150, '2026-10-01'),
  ('weekday', '13:00', 'CAM',              'Camera live view 5 min (app)',                  '{CAM}',                  'app_mobile_data', null, 160, '2026-10-01'),
  ('weekday', '13:15', 'T310',             'Hold Tapo T310 in hand for 1 minute',           '{T310,HUB}',             'in_person',       null, 170, '2026-10-01'),
  ('weekday', '13:30', 'ALEXA',            '2 Alexa voice queries',                         '{ECHO}',                 'voice',           null, 180, '2026-10-01'),
  ('weekday', '13:45', 'PLUG',             'Toggle Tapo plug, then Wipro plug (app)',       '{TAPO,WIPRO}',           'app_mobile_data', null, 190, '2026-10-01'),
  ('weekday', '14:00', 'DOOR_MOTION',      'Doors + PIR',                                   '{DOOR1,DOOR2,ESP3}',     'in_person',       null, 200, '2026-10-01'),
  ('weekday', '14:15', 'RAIN',             'Water drops on rain plate; dry it at 14:20',    '{ESP1}',                 'in_person',       null, 210, '2026-10-01'),
  ('weekday', '14:30', 'DIST',             'Distance sensor',                               '{ESP2}',                 'in_person',       null, 220, '2026-10-01'),
  ('weekday', '14:45', 'ECHO_APP',         'Play music 2 min from Alexa app, then stop',    '{ECHO}',                 'app_mobile_data', null, 230, '2026-10-01'),
  ('weekday', '15:00', 'ALEXA',            '2 Alexa voice queries',                         '{ECHO}',                 'voice',           null, 240, '2026-10-01'),
  ('weekday', '15:15', 'PLUG',             'Toggle Tapo plug, then Wipro plug (app)',       '{TAPO,WIPRO}',           'app_mobile_data', null, 250, '2026-10-01'),
  ('weekday', '15:30', 'DOOR_MOTION',      'Doors + PIR',                                   '{DOOR1,DOOR2,ESP3}',     'in_person',       null, 260, '2026-10-01'),
  ('weekday', '15:45', 'CAM',              'Camera live view 5 min (app)',                  '{CAM}',                  'app_mobile_data', null, 270, '2026-10-01'),
  ('weekday', '16:00', 'DIST',             'Distance sensor',                               '{ESP2}',                 'in_person',       null, 280, '2026-10-01'),
  ('weekday', '16:15', 'T100',             'Walk past the Tapo T100 only',                  '{T100,HUB}',             'in_person',       null, 290, '2026-10-01'),
  ('weekday', '16:30', 'ALEXA',            '2 Alexa voice queries',                         '{ECHO}',                 'voice',           null, 300, '2026-10-01'),
  ('weekday', '16:45', 'TOUCH',            'Tap touch sensor 3 times, about 1 per second',  '{ESP1}',                 'in_person',       null, 310, '2026-10-01'),
  ('weekday', '16:55', 'LIGHTS_OFF',       'Lights OFF',                                    '{LIGHTS}',               'physical_switch', null, 320, '2026-10-01'),
  ('saturday', '10:00', 'CAM',             'Camera live view 5 min (app)',                  '{CAM}',                  'app_mobile_data', null, 10, '2026-10-01'),
  ('saturday', '10:45', 'PLUG',            'Toggle Tapo plug, then Wipro plug (app)',       '{TAPO,WIPRO}',           'app_mobile_data', null, 20, '2026-10-01'),
  ('saturday', '11:15', 'ECHO_APP',        'Play music 2 min from Alexa app, then stop',    '{ECHO}',                 'app_mobile_data', null, 30, '2026-10-01'),
  ('saturday', '12:15', 'PLUG',            'Toggle Tapo plug, then Wipro plug (app)',       '{TAPO,WIPRO}',           'app_mobile_data', null, 40, '2026-10-01');

-- ---------------------------------------------------------------------
-- Run log: schedule link, several devices per event, operator required
-- ---------------------------------------------------------------------
alter table public.run_log add column if not exists schedule_id uuid references public.activity_schedule (id);
alter table public.run_log add column if not exists activity_key text;
alter table public.run_log add column if not exists device_codes text[];
update public.run_log set device_codes = array[device_code] where device_codes is null;
alter table public.run_log alter column device_codes set default '{}';
alter table public.run_log alter column device_codes set not null;
alter table public.run_log alter column operator_id set default auth.uid();
update public.run_log set operator_id = created_by where operator_id is null and created_by is not null;
alter table public.run_log alter column operator_id set not null;
alter table public.run_log add constraint run_log_unscripted_note
  check (scripted is distinct from false or length(trim(coalesce(notes, ''))) > 0);
create index if not exists run_log_schedule_idx on public.run_log (schedule_id, event_date);
create index if not exists run_log_devices_idx on public.run_log using gin (device_codes);

comment on column public.run_log.device_codes is 'All devices involved in the event (device_map codes). device_code is the first of them.';
comment on column public.run_log.activity_key is 'Copied from the schedule row when the event is logged, so later schedule edits do not relabel past events.';

create or replace function public.tg_run_log_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_key text;
begin
  if tg_op = 'INSERT' and (auth.uid() is not null or new.code is null) then
    new.code := public.next_event_code();
  end if;
  new.operator_id := coalesce(new.operator_id, auth.uid());

  -- device_codes is the list; device_code mirrors its first entry. An old
  -- client that only sends device_code still works.
  if new.device_codes is null or cardinality(new.device_codes) = 0
     or (tg_op = 'UPDATE' and new.device_code is distinct from old.device_code and new.device_codes is not distinct from old.device_codes) then
    new.device_codes := array[new.device_code];
  end if;
  new.device_codes := array(select x from unnest(new.device_codes) with ordinality u(x, n) where x is not null group by x order by min(n));
  new.device_code := new.device_codes[1];
  if tg_op = 'INSERT' or new.device_codes is distinct from old.device_codes then
    new.device_name := public.check_device_codes(new.device_codes);
  end if;

  if new.schedule_id is not null and (tg_op = 'INSERT' or new.schedule_id is distinct from old.schedule_id) then
    select activity_key into v_key from public.activity_schedule where id = new.schedule_id;
    if v_key is null then
      raise exception 'Unknown schedule row.' using errcode = 'check_violation';
    end if;
    new.activity_key := coalesce(new.activity_key, v_key);
  end if;
  return new;
end $$;
revoke execute on function public.tg_run_log_rules() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 14-day run settings
-- ---------------------------------------------------------------------
insert into public.app_settings (key, value, description) values
  ('benign_run.start', 'null', 'Start of the 14-day benign run (local date and time, YYYY-MM-DDTHH:MM, Asia/Kolkata). Day 1 is this date.'),
  ('benign_run.days', '14', 'Length of the benign run in days.'),
  ('benign_run.target_per_activity', '30', 'Target number of logged events per activity type (smoke test has no target).')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- Daily checklist: evidence items for the run; day_no from the run start
-- ---------------------------------------------------------------------
alter table public.daily_checklist
  add column if not exists monitor_wifi_off text check (monitor_wifi_off in ('done', 'not_done', 'issue')),
  add column if not exists files_corrected  text check (files_corrected in ('done', 'not_done', 'issue')),
  add column if not exists files_pass       integer check (files_pass is null or files_pass >= 0),
  add column if not exists files_warn       integer check (files_warn is null or files_warn >= 0),
  add column if not exists files_skip       integer check (files_skip is null or files_skip >= 0),
  add column if not exists drops_count      bigint check (drops_count is null or drops_count >= 0),
  add column if not exists backup_location  text,
  add column if not exists rain_plate_dried text check (rain_plate_dried in ('done', 'not_done', 'issue')),
  add column if not exists soil_pot_ok      text check (soil_pot_ok in ('done', 'not_done', 'issue'));

create or replace function public.benign_run_start_date() returns date
language sql stable security definer set search_path = public as $$
  select case when jsonb_typeof(value) = 'string' and value #>> '{}' ~ '^\d{4}-\d{2}-\d{2}'
              then left(value #>> '{}', 10)::date end
  from public.app_settings where key = 'benign_run.start';
$$;

create or replace function public.tg_checklist_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_start date := public.benign_run_start_date();
begin
  if v_start is not null and new.check_date >= v_start then
    new.day_no := new.check_date - v_start + 1;
  end if;
  return new;
end $$;
revoke execute on function public.tg_checklist_rules() from public, anon, authenticated;

create trigger b_rules before insert or update on public.daily_checklist
for each row when (not public.restore_mode()) execute function public.tg_checklist_rules();

-- ---------------------------------------------------------------------
-- Captures: values from correction_summary.csv (one row per hourly file)
-- ---------------------------------------------------------------------
alter table public.captures
  add column if not exists corr_duration_min     numeric,
  add column if not exists corr_packets          bigint,
  add column if not exists exchanges_used        integer,
  add column if not exists exchanges_per_min     numeric,
  add column if not exists max_gap_s             numeric,
  add column if not exists offset_min_ms         numeric,
  add column if not exists offset_max_ms         numeric,
  add column if not exists drift_ppm             numeric,
  add column if not exists residual_median_ms    numeric,
  add column if not exists residual_max_ms       numeric,
  add column if not exists correction_status     text check (correction_status is null or correction_status ~ '^[A-Z_]{1,16}$'),
  add column if not exists correction_warnings   text,
  add column if not exists correction_imported_at timestamptz;

-- Create or update one capture per file in ONE transaction. Existing
-- captures are matched by filename; only the correction values change,
-- so no guarded field (times, labels) is touched on an update.
-- p_rows: [{filename, started_at, stopped_at, duration_min, packets, ...}]
create or replace function public.import_correction_summary(p_rows jsonb, p_phase text default 'A')
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  r jsonb;
  v_id uuid;
  v_created integer := 0;
  v_updated integer := 0;
begin
  if not public.is_team_member() then
    raise exception 'Not authorised' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'import_correction_summary: rows must be an array';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    select id into v_id from public.captures
      where lower(filename) = lower(r ->> 'filename') and deleted_at is null;
    if v_id is null then
      if nullif(r ->> 'started_at', '') is null or nullif(r ->> 'stopped_at', '') is null then
        raise exception 'No capture named "%" yet, and its start time could not be read from the file name.', r ->> 'filename'
          using errcode = 'check_violation';
      end if;
      insert into public.captures (filename, started_at, stopped_at, traffic_class, phase_code, responsible_id)
      values (r ->> 'filename', (r ->> 'started_at')::timestamptz, (r ->> 'stopped_at')::timestamptz, 'benign', p_phase, auth.uid())
      returning id into v_id;
      v_created := v_created + 1;
    else
      v_updated := v_updated + 1;
    end if;
    update public.captures set
      corr_duration_min      = nullif(r ->> 'duration_min', '')::numeric,
      corr_packets           = nullif(r ->> 'packets', '')::numeric::bigint,
      exchanges_used         = nullif(r ->> 'exchanges_used', '')::numeric::integer,
      exchanges_per_min      = nullif(r ->> 'exchanges_per_min', '')::numeric,
      max_gap_s              = nullif(r ->> 'max_gap_s', '')::numeric,
      offset_min_ms          = nullif(r ->> 'offset_min_ms', '')::numeric,
      offset_max_ms          = nullif(r ->> 'offset_max_ms', '')::numeric,
      drift_ppm              = nullif(r ->> 'drift_ppm', '')::numeric,
      residual_median_ms     = nullif(r ->> 'residual_median_ms', '')::numeric,
      residual_max_ms        = nullif(r ->> 'residual_max_ms', '')::numeric,
      correction_status      = upper(nullif(r ->> 'status', '')),
      correction_warnings    = nullif(r ->> 'warnings', ''),
      correction_imported_at = now()
    where id = v_id;
  end loop;
  return jsonb_build_object('created', v_created, 'updated', v_updated);
end $$;
revoke execute on function public.import_correction_summary(jsonb, text) from public, anon;
grant execute on function public.import_correction_summary(jsonb, text) to authenticated;

-- ---------------------------------------------------------------------
-- Devices <-> Device map: same devices, same IPs
-- ---------------------------------------------------------------------
alter table public.devices add column if not exists map_code text;
comment on column public.devices.map_code is 'Device map code of this device (CAM, HUB, ESP1 ...), if it has one.';

-- the Tapo H100 hub moved to .246 (Device map is correct)
update public.devices set ip_identifier = '192.168.0.246', change_reason = 'Match the Device map: Tapo H100 hub is 192.168.0.246'
where deleted_at is null and make_model = 'H100' and ip_identifier = '192.168.0.68';

update public.devices d set map_code = m.code
from public.device_map m
where d.deleted_at is null and m.deleted_at is null and d.map_code is null
  and m.ip ~ '^\d+\.\d+\.\d+\.\d+$' and d.ip_identifier = m.ip;
update public.devices set map_code = 'T100' where deleted_at is null and map_code is null and make_model = 'TP-Link Tapo T100';
update public.devices set map_code = 'T310' where deleted_at is null and map_code is null and make_model = 'TP-Link Tapo T310';
update public.devices set map_code = 'MON'  where deleted_at is null and map_code is null and ip_identifier like '%Wi-Fi: 192.168.0.20';

-- ---------------------------------------------------------------------
-- RLS for the schedule; save_record learns the new table
-- ---------------------------------------------------------------------
alter table public.activity_schedule enable row level security;
revoke all on public.activity_schedule from anon, authenticated;
grant select, insert, update on public.activity_schedule to authenticated;
create policy team_select on public.activity_schedule for select to authenticated using (public.is_team_member());
create policy team_insert on public.activity_schedule for insert to authenticated with check (public.is_team_member());
create policy team_update on public.activity_schedule for update to authenticated using (public.is_team_member()) with check (public.is_team_member());

revoke execute on function public.tg_schedule_rules() from public, anon, authenticated;
revoke execute on function public.check_device_codes(text[]) from public, anon, authenticated;
revoke execute on function public.benign_run_start_date() from public, anon, authenticated;

do $$
declare v_src text;
begin
  select pg_get_functiondef('public.save_record(text, uuid, jsonb, jsonb)'::regprocedure) into v_src;
  if position('''activity_schedule''' in v_src) = 0 then
    v_src := replace(v_src, '''devices'', ''device_map'', ''run_log'', ''daily_checklist'',',
                            '''devices'', ''device_map'', ''run_log'', ''daily_checklist'', ''activity_schedule'',');
    if position('''activity_schedule''' in v_src) = 0 then
      raise exception 'save_record: could not add activity_schedule to the allowed tables';
    end if;
    execute v_src;
  end if;
end $$;
