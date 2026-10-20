-- =====================================================================
-- 0004 Governance: methodology validation rules, results and documented
-- exceptions; eight-week schedule; attachments; backup records.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Validation rules. The checks themselves run in the app
-- (src/features/validation/engine.ts); this table holds their
-- configuration, severity and version. Changing params, severity or
-- enabled bumps the version so stored results stay traceable.
-- ---------------------------------------------------------------------
create table public.validation_rules (
  key            text primary key,
  version        integer not null default 1,
  enabled        boolean not null default true,
  severity       text not null check (severity in ('error', 'warning', 'info')),
  kind           text not null check (kind in ('data_quality', 'methodology')),
  title          text not null,
  description    text not null,
  resolution_hint text not null,
  params         jsonb not null default '{}'::jsonb,
  updated_at     timestamptz not null default now(),
  updated_by     uuid
);

create table public.validation_rule_versions (
  id         bigint generated always as identity primary key,
  rule_key   text not null references public.validation_rules (key),
  version    integer not null,
  severity   text not null,
  enabled    boolean not null,
  params     jsonb not null,
  changed_by uuid,
  changed_at timestamptz not null default now(),
  unique (rule_key, version)
);

create or replace function public.tg_rule_version() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.key := old.key;
    if new.params is distinct from old.params or new.severity is distinct from old.severity
       or new.enabled is distinct from old.enabled then
      new.version := old.version + 1;
    else
      new.version := old.version;
    end if;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;

create or replace function public.tg_rule_version_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.version <> old.version then
    insert into public.validation_rule_versions (rule_key, version, severity, enabled, params, changed_by)
    values (new.key, new.version, new.severity, new.enabled, new.params, auth.uid());
  end if;
  return null;
end $$;

create trigger a_version before insert or update on public.validation_rules
for each row execute function public.tg_rule_version();
create trigger y_version_log after insert or update on public.validation_rules
for each row execute function public.tg_rule_version_log();

-- Values the team has not supplied are null -> rule reports "not configured".
insert into public.validation_rules (key, severity, kind, title, description, resolution_hint, params) values
  ('R01_MIN_SOURCE_NODES', 'warning', 'methodology', 'Minimum source nodes',
   'An executed or validated attack run used fewer source nodes than the experiment design requires.',
   'Link every source node used in the run, re-run with more nodes, or document an exception.',
   '{"min_source_nodes": null}'),
  ('R02_BENIGN_BACKGROUND', 'warning', 'methodology', 'Benign background traffic',
   'An attack run has no recorded benign background traffic while the methodology requires it.',
   'Record whether benign traffic was running. If it was not, document why or repeat the run.',
   '{"required": true}'),
  ('R03_INTENSITY_BALANCE', 'warning', 'methodology', 'Balanced intensity tiers',
   'Within an attack category, executed runs do not cover all intensity tiers in the planned experiment matrix (for example only high-intensity runs).',
   'Plan and execute runs for the missing tiers or change the planned matrix in the rule settings.',
   '{"required_tiers": ["low", "medium", "high", "pulsing"], "min_runs_per_tier": null}'),
  ('R04_ISOLATION_CONFIRMED', 'error', 'methodology', 'Internet isolation confirmed',
   'An executed or validated attack run has no internet-isolation confirmation.',
   'Confirm isolation on the run (with the change reason) if it was isolated; otherwise flag the run.',
   '{"required": true}'),
  ('R05_CAPTURE_LINK', 'error', 'data_quality', 'Capture linked to run',
   'An executed or validated attack run is not linked to a packet-capture record.',
   'Create the capture record and link it to the run.',
   '{}'),
  ('R06_CHECKSUM', 'warning', 'data_quality', 'Capture checksum verified',
   'A capture has no SHA-256 checksum, only a manually recorded one, or a mismatch.',
   'Compute the checksum from the actual file (Capture > Verify checksum or tools/checksum.mjs).',
   '{"accept_recorded": false}'),
  ('R07_CLOCK_OFFSET', 'warning', 'data_quality', 'Clock offset within threshold',
   'The latest clock check for a machine exceeds the configured threshold, has no measurement, or no threshold is configured.',
   'Re-synchronise the machine and record a new measured check.',
   '{"max_age_hours": 24}'),
  ('R08_IMPACT_OBSERVATIONS', 'info', 'methodology', 'Device-impact observations recorded',
   'An executed or validated attack run has no device-impact measurements (measured, unavailable or not measured).',
   'Record impact measurements, or record the metrics as unavailable/not measured.',
   '{"required": true}'),
  ('R09_TIMESTAMP_CONFLICT', 'error', 'data_quality', 'Capture covers the run',
   'The linked capture does not cover the attack run start/end times, or the capture phase/traffic class differs from the run.',
   'Correct the timestamps (with a reason) or link the correct capture.',
   '{"tolerance_seconds": 60}'),
  ('R10_INCOMPLETE_RECORDS', 'info', 'data_quality', 'Incomplete records',
   'A configuration change is still pending verification, a run lacks tool/version information, or a submitted report links nothing in section 3 without ticking "no change".',
   'Fill in the missing fields.',
   '{"pending_config_days": 2}');

create table public.validation_runs (
  id            uuid primary key default gen_random_uuid(),
  run_at        timestamptz not null default now(),
  run_by        uuid default auth.uid(),
  rule_versions jsonb not null,
  counts        jsonb not null default '{}'::jsonb,
  notes         text
);

create table public.validation_results (
  id                uuid primary key default gen_random_uuid(),
  validation_run_id uuid not null references public.validation_runs (id) on delete cascade,
  rule_key          text not null,
  rule_version      integer not null,
  severity          text not null check (severity in ('error', 'warning', 'info')),
  kind              text not null check (kind in ('data_quality', 'methodology')),
  table_name        text,
  record_id         uuid,
  record_code       text,
  message           text not null,
  excepted          boolean not null default false,
  exception_id      uuid
);
create index validation_results_run_idx on public.validation_results (validation_run_id);

create table public.validation_exceptions (
  id             uuid primary key default gen_random_uuid(),
  code           text unique,
  rule_key       text not null references public.validation_rules (key),
  table_name     text not null,
  record_id      uuid not null,
  reason         text not null check (length(trim(reason)) > 0),
  responsible_id uuid not null references public.team_members (user_id),
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text
);
create unique index validation_exceptions_active
  on public.validation_exceptions (rule_key, table_name, record_id) where deleted_at is null;

create trigger a_meta before insert or update on public.validation_exceptions
for each row execute function public.tg_record_meta('EXC');
create trigger z_audit after insert or update or delete on public.validation_exceptions
for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Eight-week research schedule
-- ---------------------------------------------------------------------
create table public.milestones (
  id                  uuid primary key default gen_random_uuid(),
  code                text unique,
  week_number         integer not null check (week_number between 1 and 8),
  title               text not null check (length(trim(title)) > 0),
  planned_activities  text not null default '',
  start_date          date,
  due_date            date,
  responsible_id      uuid references public.team_members (user_id),
  checklist           jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array'),
  progress            integer not null default 0 check (progress between 0 and 100),
  status              text not null default 'not_started' check (status in ('not_started', 'in_progress', 'blocked', 'completed')),
  dependencies        text not null default '',
  risks               text not null default '',
  notes               text not null default '',
  completion_evidence text not null default '',
  is_placeholder      boolean not null default false,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text,
  constraint milestone_dates check (due_date is null or start_date is null or due_date >= start_date),
  constraint milestone_completed check (status <> 'completed' or progress = 100)
);

create trigger a_meta before insert or update on public.milestones
for each row execute function public.tg_record_meta('MS');
create trigger z_audit after insert or update or delete on public.milestones
for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Attachments (screenshots, diagrams, documents) in the PRIVATE bucket
-- "research-files". PCAP/PCAPNG files are rejected by design.
-- ---------------------------------------------------------------------
create table public.attachments (
  id            uuid primary key default gen_random_uuid(),
  code          text unique,
  storage_path  text not null unique check (storage_path ~ '^[a-z_]+/[0-9a-f-]{36}/[0-9a-f-]{36}\.[a-z0-9]{2,5}$'),
  original_name text not null,
  mime_type     text not null check (mime_type in (
                  'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf',
                  'text/plain', 'text/markdown', 'text/csv', 'application/json')),
  size_bytes    integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  entity_table  text not null check (entity_table in (
                  'devices', 'daily_reports', 'config_changes', 'captures', 'attack_runs',
                  'impact_measurements', 'clock_checks', 'problems', 'decisions', 'milestones', 'backup_records')),
  entity_id     uuid not null,
  description   text,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text,
  constraint attachment_no_pcap check (lower(original_name) !~ '\.(pcap|pcapng|cap)$')
);
create index attachments_entity_idx on public.attachments (entity_table, entity_id);

create trigger a_meta before insert or update on public.attachments
for each row execute function public.tg_record_meta('ATT');
create trigger z_audit after insert or update or delete on public.attachments
for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Backup records (the backup itself is a manual, documented procedure)
-- ---------------------------------------------------------------------
create table public.backup_records (
  id                uuid primary key default gen_random_uuid(),
  code              text unique,
  performed_at      timestamptz not null,
  scope             text not null check (scope in ('full_json_export', 'pg_dump', 'audit_only', 'other')),
  method            text not null,
  destination_label text not null, -- e.g. "Restricted Drive folder: IoT-Backups" (no links needed)
  file_names        text not null default '',
  sha256            text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  row_counts        jsonb not null default '{}'::jsonb,
  status            text not null default 'created' check (status in ('created', 'verified', 'failed')),
  verified_at       timestamptz,
  verified_by       uuid references public.team_members (user_id),
  verification_notes text,
  responsible_id    uuid not null references public.team_members (user_id),
  notes             text,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team_members (user_id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.team_members (user_id),
  deleted_at   timestamptz,
  deleted_by   uuid references public.team_members (user_id),
  delete_reason text,
  constraint backup_verified check (status <> 'verified' or (verified_at is not null and length(trim(coalesce(verification_notes, ''))) > 0))
);

create or replace function public.tg_backup_verify() returns trigger
language plpgsql as $$
begin
  if new.status = 'verified' and (tg_op = 'INSERT' or old.status <> 'verified') then
    new.verified_at := coalesce(new.verified_at, now());
    new.verified_by := coalesce(auth.uid(), new.verified_by);
  end if;
  return new;
end $$;

create trigger a_meta before insert or update on public.backup_records
for each row execute function public.tg_record_meta('BKP');
create trigger b_verify before insert or update on public.backup_records
for each row execute function public.tg_backup_verify();
create trigger z_audit after insert or update or delete on public.backup_records
for each row execute function public.tg_audit();
