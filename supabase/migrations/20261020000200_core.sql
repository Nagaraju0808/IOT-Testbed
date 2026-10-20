-- =====================================================================
-- 0002 Core: settings, research phases, device inventory (+ history),
-- daily research reports.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Application settings (thresholds, naming conventions, timezone).
-- Values the team has NOT supplied yet are stored as JSON null and the
-- UI shows them as "not configured".
-- ---------------------------------------------------------------------
create table public.app_settings (
  key         text primary key,
  value       jsonb,
  description text not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create or replace function public.tg_settings_meta() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;

create trigger a_meta before insert or update on public.app_settings
for each row execute function public.tg_settings_meta();

insert into public.app_settings (key, value, description) values
  ('app.timezone', '"Asia/Kolkata"', 'IANA timezone used to display and enter timestamps.'),
  ('clock.threshold_ms', 'null', 'Approved maximum absolute clock offset in milliseconds. NOT YET SUPPLIED - set this before relying on clock warnings.'),
  ('naming.attack_pattern', '"{date}_ATK_{category}_{intensity}_run{run}"', 'Filename pattern for attack captures. Tokens: {date} {phase} {category} {intensity} {run}.'),
  ('naming.benign_pattern', '"{date}_BEN_{phase}_run{run}"', 'Filename pattern for benign captures. Tokens: {date} {phase} {category} {run}.'),
  ('naming.extension', '".pcapng"', 'Default capture file extension (.pcapng or .pcap).'),
  ('naming.intensity_tokens', '{"low":"low","medium":"med","high":"high","pulsing":"pulse"}', 'Token written into filenames for each intensity tier.'),
  ('schedule.start_date', 'null', 'Start date (YYYY-MM-DD) of the eight-week research plan. NOT YET SUPPLIED.');

-- ---------------------------------------------------------------------
-- Research phases. Labels are editable without code changes.
-- allows_attack enforces phase separation (Phase A = benign only).
-- ---------------------------------------------------------------------
create table public.research_phases (
  code           text primary key check (code ~ '^[A-Z0-9]{1,4}$'),
  label          text not null,
  description    text not null default '',
  filename_token text not null check (filename_token ~ '^[A-Za-z0-9-]{1,12}$'),
  allows_attack  boolean not null default false,
  sort_order     integer not null default 0,
  updated_at     timestamptz not null default now(),
  updated_by     uuid
);

create trigger a_meta before insert or update on public.research_phases
for each row execute function public.tg_settings_meta();

insert into public.research_phases (code, label, description, filename_token, allows_attack, sort_order) values
  ('A', 'Phase A · College benign', 'Benign traffic under the designated college-internet conditions.', 'PA', false, 1),
  ('B', 'Phase B · Broadband', 'Broadband-related benign and controlled attack experiments under the designated experimental conditions.', 'PB', true, 2);

-- ---------------------------------------------------------------------
-- Device inventory
-- ---------------------------------------------------------------------
create table public.devices (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique,
  category           text not null check (length(trim(category)) > 0),
  name               text not null check (length(trim(name)) > 0),
  make_model         text,
  quantity           integer not null default 1 check (quantity > 0 and quantity <= 1000),
  role               text,
  firmware_version   text,
  ip_identifier      text check (ip_identifier is null or length(ip_identifier) <= 64),
  mac_identifier     text check (mac_identifier is null or length(mac_identifier) <= 64),
  recorded_status    text not null default 'unknown'
                     check (recorded_status in ('online', 'offline', 'unknown', 'maintenance', 'retired')),
  status_recorded_at timestamptz,
  metric_capabilities text[] not null default '{}',
  acquired_on        date,
  notes              text,
  change_reason      text, -- transient: reason for a tracked change, cleared by trigger
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text
);

comment on column public.devices.recorded_status is
  'Status RECORDED by a team member. This is not live monitoring.';

-- Prevent duplicate active devices (same name + make/model).
create unique index devices_unique_active
  on public.devices (lower(trim(name)), lower(coalesce(trim(make_model), '')))
  where deleted_at is null;
create index devices_category_idx on public.devices (category) where deleted_at is null;

create table public.device_changes (
  id         bigint generated always as identity primary key,
  device_id  uuid not null references public.devices (id) deferrable initially deferred, -- rows for a new device are written before the device row exists
  field      text not null check (field in ('firmware_version', 'ip_identifier', 'mac_identifier', 'role', 'recorded_status')),
  old_value  text,
  new_value  text,
  reason     text not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
create index device_changes_device_idx on public.device_changes (device_id, changed_at);

create or replace function public.tg_device_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  f text;
  v_old text;
  v_new text;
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
      if new.change_reason is null or length(trim(new.change_reason)) = 0 then
        raise exception 'A reason is required when changing firmware, IP, MAC or role (field: %).', f
          using errcode = 'check_violation';
      end if;
      insert into public.device_changes (device_id, field, old_value, new_value, reason, changed_by)
      values (new.id, f, v_old, v_new, new.change_reason, auth.uid());
    end if;
  end loop;

  if old.recorded_status is distinct from new.recorded_status then
    new.status_recorded_at := now();
    insert into public.device_changes (device_id, field, old_value, new_value, reason, changed_by)
    values (new.id, 'recorded_status', old.recorded_status, new.recorded_status,
            coalesce(nullif(trim(new.change_reason), ''), 'Status recorded'), auth.uid());
  end if;

  -- change_reason is cleared by the y_clear_reason trigger
  return new;
end $$;

-- BEFORE triggers fire alphabetically: a_meta, then b_history, then y_clear_reason.
create trigger a_meta before insert or update on public.devices
for each row execute function public.tg_record_meta('DEV');
create trigger b_history before insert or update on public.devices
for each row execute function public.tg_device_history();
create trigger y_clear_reason before insert or update on public.devices
for each row execute function public.tg_clear_change_reason();
create trigger z_audit after insert or update or delete on public.devices
for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Daily research reports (nine sections)
--
-- ONE shared team report per date. Any of the three members can create,
-- edit and submit it; there is no per-person owner. Who wrote what is
-- kept in created_by / updated_by / submitted_by and the audit log.
-- ---------------------------------------------------------------------
create table public.daily_reports (
  id            uuid primary key default gen_random_uuid(),
  code          text unique,
  -- Section 1: date and hours
  report_date   date not null,
  start_time    time,
  end_time      time,
  break_minutes integer not null default 0 check (break_minutes between 0 and 1440),
  total_hours   numeric(5, 2) generated always as (
    case when start_time is null or end_time is null then null
         else round((
           extract(epoch from (end_time - start_time))
           + case when end_time < start_time then 86400 else 0 end
           - break_minutes * 60
         )::numeric / 3600, 2)
    end
  ) stored,
  -- Section 2: work done
  work_done     text not null default '',
  objectives    text not null default '',
  outcomes      text not null default '',
  -- Section 3 (links: report_configs) + explicit "no change" flag
  no_config_change boolean not null default false,
  -- Section 4/5 are link tables (report_captures / report_runs)
  -- Section 6: impact
  impact        text not null default '',
  -- Section 7/8: free text + link tables (report_problems / report_decisions)
  problems_text  text not null default '',
  decisions_text text not null default '',
  -- Section 9: next step
  next_step     text not null default '',
  status        text not null default 'draft' check (status in ('draft', 'submitted')),
  submitted_at  timestamptz,
  submitted_by  uuid references public.team_members (user_id),
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text,
  constraint report_hours_positive check (total_hours is null or total_hours >= 0),
  constraint report_submitted_complete check (
    status = 'draft' or (
      start_time is not null and end_time is not null
      and length(trim(work_done)) > 0
      and length(trim(next_step)) > 0
    )
  )
);

-- One team report per date (Trash excluded, so a deleted report cannot
-- be restored over a newer one: the restore fails instead).
create unique index daily_reports_one_per_day
  on public.daily_reports (report_date)
  where deleted_at is null;
create index daily_reports_date_idx on public.daily_reports (report_date desc);

create or replace function public.tg_report_status() returns trigger
language plpgsql as $$
begin
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status <> 'submitted') then
    new.submitted_at := now();
    new.submitted_by := coalesce(auth.uid(), new.submitted_by);
  elsif new.status = 'draft' then
    new.submitted_at := null;
    new.submitted_by := null;
  end if;
  return new;
end $$;

create trigger a_meta before insert or update on public.daily_reports
for each row execute function public.tg_record_meta('RPT');
create trigger b_status before insert or update on public.daily_reports
for each row execute function public.tg_report_status();
create trigger z_audit after insert or update or delete on public.daily_reports
for each row execute function public.tg_audit();
