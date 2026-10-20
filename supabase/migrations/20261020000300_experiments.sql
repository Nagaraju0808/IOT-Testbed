-- =====================================================================
-- 0003 Experiment records: configuration changes, packet captures,
-- attack runs, device impact, clock checks, problems and decisions,
-- plus the link tables that connect them to daily reports.
--
-- This database RECORDS experiments. Nothing here launches traffic.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Configuration change log
-- ---------------------------------------------------------------------
create table public.config_changes (
  id               uuid primary key default gen_random_uuid(),
  code             text unique,
  changed_at       timestamptz not null,
  timezone         text not null default 'Asia/Kolkata',
  category         text not null check (category in (
                     'network', 'router_switch', 'tool_version', 'firmware', 'sensor_pins',
                     'ip_role', 'capture_config', 'time_sync', 'isolation', 'other')),
  device_id        uuid references public.devices (id),
  system_name      text,
  previous_config  text not null default '',
  new_config       text not null check (length(trim(new_config)) > 0),
  reason           text not null check (length(trim(reason)) > 0),
  responsible_id   uuid not null references public.team_members (user_id),
  related_capture_id uuid, -- FK added after captures exists
  related_run_id     uuid, -- FK added after attack_runs exists
  verification     text not null default 'pending' check (verification in ('pending', 'verified', 'failed', 'not_applicable')),
  verification_notes text,
  notes            text,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text,
  constraint config_target check (device_id is not null or length(trim(coalesce(system_name, ''))) > 0)
);
create index config_changes_time_idx on public.config_changes (changed_at desc);

create trigger a_meta before insert or update on public.config_changes
for each row execute function public.tg_record_meta('CFG');
create trigger z_audit after insert or update or delete on public.config_changes
for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Packet captures (metadata only; files stay on the research SSD)
-- ---------------------------------------------------------------------
create table public.captures (
  id                uuid primary key default gen_random_uuid(),
  code              text unique,
  filename          text not null check (filename ~ '^[A-Za-z0-9._-]{5,200}$'),
  original_filename text,
  started_at        timestamptz not null,
  stopped_at        timestamptz not null,
  duration_seconds  integer generated always as (extract(epoch from (stopped_at - started_at))::integer) stored,
  timezone          text not null default 'Asia/Kolkata',
  traffic_class     text not null check (traffic_class in ('benign', 'attack')),
  phase_code        text not null references public.research_phases (code),
  category          text, -- protocol / experiment category, e.g. SYN, UDP, MQTT
  intensity         text check (intensity in ('low', 'medium', 'high', 'pulsing')),
  run_number        integer check (run_number is null or run_number > 0),
  network_conditions text,
  isolation_status  text not null default 'unknown' check (isolation_status in ('isolated', 'not_isolated', 'unknown')),
  dropped_packets   bigint check (dropped_packets is null or dropped_packets >= 0),
  storage_location  text,
  file_size_bytes   bigint check (file_size_bytes is null or file_size_bytes >= 0),
  sha256            text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  checksum_status   text not null default 'pending' check (checksum_status in ('pending', 'recorded', 'verified', 'mismatch')),
  checksum_method   text,
  checksum_checked_at timestamptz,
  checksum_checked_by uuid references public.team_members (user_id),
  file_presence     text not null default 'unverified' check (file_presence in ('unverified', 'verified', 'missing')),
  file_presence_checked_at timestamptz,
  responsible_id    uuid not null references public.team_members (user_id),
  validation_status text not null default 'unreviewed' check (validation_status in ('unreviewed', 'valid', 'flagged', 'excluded')),
  notes             text,
  change_reason     text,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text,
  constraint capture_times check (stopped_at > started_at),
  constraint capture_intensity_attack_only check (traffic_class = 'attack' or intensity is null),
  constraint capture_checksum_consistent check (
    (checksum_status = 'pending' and sha256 is null)
    or (checksum_status <> 'pending' and sha256 is not null)
  )
);

create unique index captures_filename_active on public.captures (lower(filename)) where deleted_at is null;
create index captures_time_idx on public.captures (started_at desc);
create index captures_phase_idx on public.captures (phase_code, traffic_class);

create or replace function public.tg_capture_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_allows boolean;
begin
  select allows_attack into v_allows from public.research_phases where code = new.phase_code;
  if new.traffic_class = 'attack' and not coalesce(v_allows, false) then
    raise exception 'Phase % is configured as benign-only; attack captures are not allowed in it.', new.phase_code
      using errcode = 'check_violation';
  end if;

  if tg_op = 'UPDATE' then
    -- Experimental conditions cannot be silently relabelled.
    perform public.require_relabel('captures', old.id, 'traffic_class', old.traffic_class, new.traffic_class, new.change_reason);
    perform public.require_relabel('captures', old.id, 'phase_code', old.phase_code, new.phase_code, new.change_reason);
    perform public.require_relabel('captures', old.id, 'category', old.category, new.category, new.change_reason);
    perform public.require_relabel('captures', old.id, 'intensity', old.intensity, new.intensity, new.change_reason);
    perform public.require_relabel('captures', old.id, 'isolation_status', old.isolation_status, new.isolation_status, new.change_reason);
    perform public.require_relabel('captures', old.id, 'started_at', old.started_at::text, new.started_at::text, new.change_reason);
    perform public.require_relabel('captures', old.id, 'stopped_at', old.stopped_at::text, new.stopped_at::text, new.change_reason);
    perform public.require_relabel('captures', old.id, 'filename', old.filename, new.filename, new.change_reason);
    perform public.require_relabel('captures', old.id, 'original_filename', old.original_filename, new.original_filename, new.change_reason);
    -- A verified checksum cannot be replaced without a reason.
    if old.sha256 is not null then
      perform public.require_relabel('captures', old.id, 'sha256', old.sha256, new.sha256, new.change_reason);
    end if;
  end if;

  if new.sha256 is distinct from (case when tg_op = 'UPDATE' then old.sha256 end)
     or new.checksum_status is distinct from (case when tg_op = 'UPDATE' then old.checksum_status end) then
    new.checksum_checked_at := case when new.checksum_status = 'pending' then null else now() end;
    new.checksum_checked_by := case when new.checksum_status = 'pending' then null else coalesce(auth.uid(), new.checksum_checked_by) end;
  end if;
  if tg_op = 'INSERT' or new.file_presence is distinct from old.file_presence then
    new.file_presence_checked_at := case when new.file_presence = 'unverified' then null else now() end;
  end if;
  return new;
end $$;

create trigger a_meta before insert or update on public.captures
for each row execute function public.tg_record_meta('CAP');
create trigger b_rules before insert or update on public.captures
for each row execute function public.tg_capture_rules();
create trigger y_clear_reason before insert or update on public.captures
for each row execute function public.tg_clear_change_reason();
create trigger z_audit after insert or update or delete on public.captures
for each row execute function public.tg_audit();

create table public.capture_devices (
  id         uuid primary key default gen_random_uuid(),
  capture_id uuid not null references public.captures (id) on delete cascade,
  device_id  uuid not null references public.devices (id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (capture_id, device_id)
);

-- ---------------------------------------------------------------------
-- Attack runs (records of controlled experiments in the isolated testbed)
-- ---------------------------------------------------------------------
create table public.attack_runs (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique,
  run_number         integer check (run_number is null or run_number > 0),
  status             text not null default 'planned' check (status in ('planned', 'executed', 'failed', 'validated')),
  experiment_date    date not null,
  planned_start      timestamptz,
  started_at         timestamptz,
  ended_at           timestamptz,
  attack_type        text not null check (length(trim(attack_type)) > 0),
  tool_name          text,
  tool_version       text,
  protocol           text,
  target_device_id   uuid references public.devices (id),
  target_service     text,
  intensity          text not null check (intensity in ('low', 'medium', 'high', 'pulsing')),
  phase_code         text not null references public.research_phases (code),
  capture_id         uuid references public.captures (id),
  isolation_confirmed boolean not null default false,
  isolation_confirmed_by uuid references public.team_members (user_id),
  isolation_confirmed_at timestamptz,
  benign_background  text not null default 'unknown' check (benign_background in ('running', 'not_running', 'unknown')),
  planned_settings   text not null default '',
  observations       text not null default '',
  outcome            text,
  responsible_id     uuid not null references public.team_members (user_id),
  notes              text,
  change_reason      text,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text,
  constraint run_times check (ended_at is null or started_at is null or ended_at > started_at),
  constraint run_executed_has_times check (status in ('planned', 'failed') or started_at is not null)
);
create index attack_runs_date_idx on public.attack_runs (experiment_date desc);

create or replace function public.tg_run_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_allows boolean;
begin
  select allows_attack into v_allows from public.research_phases where code = new.phase_code;
  if not coalesce(v_allows, false) then
    raise exception 'Phase % is configured as benign-only; attack runs cannot be recorded in it.', new.phase_code
      using errcode = 'check_violation';
  end if;

  if new.isolation_confirmed and (tg_op = 'INSERT' or not old.isolation_confirmed) then
    new.isolation_confirmed_by := coalesce(auth.uid(), new.isolation_confirmed_by);
    new.isolation_confirmed_at := now();
  elsif not new.isolation_confirmed then
    new.isolation_confirmed_by := null;
    new.isolation_confirmed_at := null;
  end if;

  if tg_op = 'UPDATE' then
    -- status lifecycle: planned -> executed | failed ; executed -> validated | failed
    if old.status <> new.status and not (
         (old.status = 'planned' and new.status in ('executed', 'failed'))
      or (old.status = 'executed' and new.status in ('validated', 'failed'))
      or (old.status = 'validated' and new.status = 'executed' and length(trim(coalesce(new.change_reason, ''))) > 0)
    ) then
      raise exception 'Invalid status change % -> %', old.status, new.status using errcode = 'check_violation';
    end if;
    if old.status = 'validated' and new.status = 'executed' then
      perform public.require_relabel('attack_runs', old.id, 'status', old.status, new.status, new.change_reason);
    end if;

    -- once a run has happened, its conditions cannot be silently relabelled
    if old.status <> 'planned' then
      perform public.require_relabel('attack_runs', old.id, 'attack_type', old.attack_type, new.attack_type, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'intensity', old.intensity, new.intensity, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'phase_code', old.phase_code, new.phase_code, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'protocol', old.protocol, new.protocol, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'tool_name', old.tool_name, new.tool_name, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'tool_version', old.tool_version, new.tool_version, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'target_device_id', old.target_device_id::text, new.target_device_id::text, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'target_service', old.target_service, new.target_service, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'isolation_confirmed', old.isolation_confirmed::text, new.isolation_confirmed::text, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'benign_background', old.benign_background, new.benign_background, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'started_at', old.started_at::text, new.started_at::text, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'ended_at', old.ended_at::text, new.ended_at::text, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'planned_settings', old.planned_settings, new.planned_settings, new.change_reason);
      perform public.require_relabel('attack_runs', old.id, 'capture_id', old.capture_id::text, new.capture_id::text, new.change_reason);
    end if;
  end if;
  return new;
end $$;

create trigger a_meta before insert or update on public.attack_runs
for each row execute function public.tg_record_meta('RUN');
create trigger b_rules before insert or update on public.attack_runs
for each row execute function public.tg_run_rules();
create trigger y_clear_reason before insert or update on public.attack_runs
for each row execute function public.tg_clear_change_reason();
create trigger z_audit after insert or update or delete on public.attack_runs
for each row execute function public.tg_audit();

create table public.run_sources (
  id         uuid primary key default gen_random_uuid(),
  run_id     uuid not null references public.attack_runs (id) on delete cascade,
  device_id  uuid not null references public.devices (id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (run_id, device_id)
);

create table public.run_configs (
  id               uuid primary key default gen_random_uuid(),
  run_id           uuid not null references public.attack_runs (id) on delete cascade,
  config_change_id uuid not null references public.config_changes (id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (run_id, config_change_id)
);

alter table public.config_changes
  add constraint config_changes_capture_fk foreign key (related_capture_id) references public.captures (id),
  add constraint config_changes_run_fk foreign key (related_run_id) references public.attack_runs (id);

-- ---------------------------------------------------------------------
-- Device impact measurements
-- ---------------------------------------------------------------------
create table public.metric_definitions (
  key           text primary key check (key ~ '^[a-z_]{2,40}$'),
  label         text not null,
  allowed_units text[] not null default '{}', -- empty = any unit
  description   text not null default '',
  sort_order    integer not null default 0
);

insert into public.metric_definitions (key, label, allowed_units, description, sort_order) values
  ('sensor_response_delay', 'Sensor response delay', '{ms,s}', 'Delay between sensor event and its arrival at the broker/collector.', 1),
  ('sensor_data_loss', 'Sensor data loss', '{%,count}', 'Share or count of expected sensor readings that never arrived.', 2),
  ('stream_drop_rate', 'Stream interruption / drop rate', '{%,count,per_min}', 'Interruptions or dropped messages in a data stream.', 3),
  ('device_responsiveness', 'Device responsiveness', '{ms,s,%,score}', 'Response time or availability of the device (e.g. ping/HTTP).', 4),
  ('cpu_utilization', 'CPU utilisation', '{%}', 'Only for devices that expose CPU telemetry.', 5),
  ('ram_utilization', 'RAM utilisation', '{%,MB}', 'Only for devices that expose memory telemetry.', 6),
  ('power_draw', 'Smart-plug power draw', '{W,mW}', 'Only where a power-monitoring plug is attached.', 7),
  ('other', 'Other (describe in method)', '{}', 'Any other measurement; describe it in the method field.', 99);

create table public.impact_measurements (
  id               uuid primary key default gen_random_uuid(),
  code             text unique,
  run_id           uuid references public.attack_runs (id),
  capture_id       uuid references public.captures (id),
  device_id        uuid not null references public.devices (id),
  metric_key       text not null references public.metric_definitions (key),
  condition        text not null check (condition in ('baseline', 'experimental')),
  availability     text not null default 'measured' check (availability in ('measured', 'unavailable', 'not_measured')),
  value            numeric,
  unit             text,
  method           text,
  sampling_interval_s numeric check (sampling_interval_s is null or sampling_interval_s > 0),
  measured_from    timestamptz,
  measured_to      timestamptz,
  responsible_id   uuid not null references public.team_members (user_id),
  evidence         text,
  notes            text,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text,
  -- missing values are never zero: a value exists if and only if measured
  constraint impact_value_iff_measured check ((availability = 'measured') = (value is not null)),
  constraint impact_unit_when_measured check (availability <> 'measured' or unit is not null),
  constraint impact_times check (measured_to is null or measured_from is null or measured_to > measured_from),
  constraint impact_experimental_link check (condition = 'baseline' or run_id is not null or capture_id is not null)
);
create index impact_run_idx on public.impact_measurements (run_id);

create or replace function public.tg_impact_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_units text[];
begin
  if new.availability = 'measured' then
    select allowed_units into v_units from public.metric_definitions where key = new.metric_key;
    if cardinality(v_units) > 0 and not (new.unit = any (v_units)) then
      raise exception 'Unit "%" is not allowed for metric %. Allowed: %', new.unit, new.metric_key, array_to_string(v_units, ', ')
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

create trigger a_meta before insert or update on public.impact_measurements
for each row execute function public.tg_record_meta('IMP');
create trigger b_rules before insert or update on public.impact_measurements
for each row execute function public.tg_impact_rules();
create trigger z_audit after insert or update or delete on public.impact_measurements
for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Clock synchronisation checks
-- ---------------------------------------------------------------------
create table public.clock_checks (
  id              uuid primary key default gen_random_uuid(),
  code            text unique,
  device_id       uuid references public.devices (id),
  machine_label   text,
  checked_at      timestamptz not null,
  sync_service    text not null check (sync_service in ('chrony', 'ntpd', 'systemd-timesyncd', 'windows-time', 'ptp', 'manual', 'other')),
  offset_value    numeric,
  offset_unit     text not null default 'ms' check (offset_unit in ('s', 'ms', 'us', 'ns')),
  offset_ms       numeric generated always as (
                    case offset_unit when 's' then offset_value * 1000
                                     when 'ms' then offset_value
                                     when 'us' then offset_value / 1000
                                     when 'ns' then offset_value / 1000000 end) stored,
  threshold_ms    numeric check (threshold_ms is null or threshold_ms > 0),
  -- Derived ONLY from the measured offset. Entering a check never marks a
  -- machine synchronised by itself.
  sync_status     text not null default 'not_measured' check (sync_status in ('within_threshold', 'exceeds_threshold', 'not_measured', 'no_threshold')),
  service_state   text not null default 'unknown' check (service_state in ('synchronised', 'unsynchronised', 'not_running', 'unknown')),
  verification_method text,
  raw_output      text,
  responsible_id  uuid not null references public.team_members (user_id),
  notes           text,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text,
  constraint clock_machine check (device_id is not null or length(trim(coalesce(machine_label, ''))) > 0)
);
create index clock_checks_time_idx on public.clock_checks (checked_at desc);

create or replace function public.tg_clock_status() returns trigger
language plpgsql as $$
declare v_ms numeric;
begin
  v_ms := case new.offset_unit when 's' then new.offset_value * 1000
                               when 'ms' then new.offset_value
                               when 'us' then new.offset_value / 1000
                               when 'ns' then new.offset_value / 1000000 end;
  new.sync_status := case
    when new.offset_value is null then 'not_measured'
    when new.threshold_ms is null then 'no_threshold'
    when abs(v_ms) > new.threshold_ms then 'exceeds_threshold'
    else 'within_threshold' end;
  return new;
end $$;

create trigger a_meta before insert or update on public.clock_checks
for each row execute function public.tg_record_meta('CLK');
create trigger b_status before insert or update on public.clock_checks
for each row execute function public.tg_clock_status();
create trigger z_audit after insert or update or delete on public.clock_checks
for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Problems and decisions
-- ---------------------------------------------------------------------
create table public.problems (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique,
  title              text not null check (length(trim(title)) > 0),
  description        text not null default '',
  reported_on        date not null default current_date,
  severity           text not null default 'medium' check (severity in ('low', 'medium', 'high', 'critical')),
  affected_module    text,
  responsible_id     uuid not null references public.team_members (user_id),
  related_device_id  uuid references public.devices (id),
  related_capture_id uuid references public.captures (id),
  related_run_id     uuid references public.attack_runs (id),
  status             text not null default 'open' check (status in ('open', 'resolved')),
  resolution         text,
  resolved_on        date,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text,
  constraint problem_resolution check (
    status = 'open' or (resolved_on is not null and length(trim(coalesce(resolution, ''))) > 0)
  )
);

create trigger a_meta before insert or update on public.problems
for each row execute function public.tg_record_meta('PRB');
create trigger z_audit after insert or update or delete on public.problems
for each row execute function public.tg_audit();

create table public.decisions (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique,
  decided_on         date not null default current_date,
  statement          text not null check (length(trim(statement)) > 0),
  rationale          text not null default '',
  alternatives       text not null default '',
  evidence           text not null default '',
  methodology_impact text not null default '',
  status             text not null default 'active' check (status in ('proposed', 'active', 'superseded')),
  include_in_digest  boolean not null default true,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text
);

create trigger a_meta before insert or update on public.decisions
for each row execute function public.tg_record_meta('DEC');
create trigger z_audit after insert or update or delete on public.decisions
for each row execute function public.tg_audit();

create table public.decision_members (
  id          uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.decisions (id) on delete cascade,
  member_id   uuid not null references public.team_members (user_id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (decision_id, member_id)
);
create table public.decision_configs (
  id               uuid primary key default gen_random_uuid(),
  decision_id      uuid not null references public.decisions (id) on delete cascade,
  config_change_id uuid not null references public.config_changes (id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (decision_id, config_change_id)
);
create table public.decision_runs (
  id          uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.decisions (id) on delete cascade,
  run_id      uuid not null references public.attack_runs (id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (decision_id, run_id)
);

-- ---------------------------------------------------------------------
-- Daily report links (sections 3, 4, 5, 7, 8)
-- ---------------------------------------------------------------------
create table public.report_configs (
  id               uuid primary key default gen_random_uuid(),
  report_id        uuid not null references public.daily_reports (id) on delete cascade,
  config_change_id uuid not null references public.config_changes (id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (report_id, config_change_id)
);
create table public.report_captures (
  id         uuid primary key default gen_random_uuid(),
  report_id  uuid not null references public.daily_reports (id) on delete cascade,
  capture_id uuid not null references public.captures (id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (report_id, capture_id)
);
create table public.report_runs (
  id         uuid primary key default gen_random_uuid(),
  report_id  uuid not null references public.daily_reports (id) on delete cascade,
  run_id     uuid not null references public.attack_runs (id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (report_id, run_id)
);
create table public.report_problems (
  id         uuid primary key default gen_random_uuid(),
  report_id  uuid not null references public.daily_reports (id) on delete cascade,
  problem_id uuid not null references public.problems (id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (report_id, problem_id)
);
create table public.report_decisions (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references public.daily_reports (id) on delete cascade,
  decision_id uuid not null references public.decisions (id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (report_id, decision_id)
);

-- Audit every link table, attributed to its parent record.
create trigger z_audit after insert or delete on public.capture_devices
for each row execute function public.tg_audit('link', 'capture_id');
create trigger z_audit after insert or delete on public.run_sources
for each row execute function public.tg_audit('link', 'run_id');
create trigger z_audit after insert or delete on public.run_configs
for each row execute function public.tg_audit('link', 'run_id');
create trigger z_audit after insert or delete on public.decision_members
for each row execute function public.tg_audit('link', 'decision_id');
create trigger z_audit after insert or delete on public.decision_configs
for each row execute function public.tg_audit('link', 'decision_id');
create trigger z_audit after insert or delete on public.decision_runs
for each row execute function public.tg_audit('link', 'decision_id');
create trigger z_audit after insert or delete on public.report_configs
for each row execute function public.tg_audit('link', 'report_id');
create trigger z_audit after insert or delete on public.report_captures
for each row execute function public.tg_audit('link', 'report_id');
create trigger z_audit after insert or delete on public.report_runs
for each row execute function public.tg_audit('link', 'report_id');
create trigger z_audit after insert or delete on public.report_problems
for each row execute function public.tg_audit('link', 'report_id');
create trigger z_audit after insert or delete on public.report_decisions
for each row execute function public.tg_audit('link', 'report_id');
