-- =====================================================================
-- 0013 4-Day Main Run Capture (28 Nov – 2 Dec 2026).
--
--   * main_run_events        40 planned outage/power-cut events across
--                            2026-11-28..2026-12-01 (10 each of E1..E4)
--                            with actual timestamps, E4 checks & notes.
--   * main_run_daily_checks  Daily checklist, 8 visible devices online,
--                            Pi chronyc & Monitor w32tm clock offsets,
--                            dumpcap capture metadata & pre-run logs
--                            for 2026-11-28..2026-12-02 (incl. idle day).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Main Run Events (40 planned events)
-- ---------------------------------------------------------------------
create table if not exists public.main_run_events (
  id                   uuid primary key default gen_random_uuid(),
  run_date             date not null,
  seq                  integer not null,
  event_type           text not null check (event_type in ('E1', 'E2', 'E3', 'E4')),
  planned_baseline     time(0) not null,
  planned_action       time(0) not null,
  planned_back_on      time(0) not null,
  planned_replug       time(0),
  planned_recovery_end time(0) not null,
  actual_baseline      time(0),
  actual_action        time(0),
  actual_back_on       time(0),
  actual_replug        time(0),
  actual_recovery_end  time(0),
  e4_two_person_ok     boolean not null default false,
  e4_eth1_ok           boolean not null default false,
  e4_ping_ok           boolean not null default false,
  notes                text,
  created_at           timestamptz not null default now(),
  created_by           uuid references public.team_members (user_id),
  updated_at           timestamptz not null default now(),
  updated_by           uuid references public.team_members (user_id),
  unique (run_date, seq)
);

create index if not exists main_run_events_date_seq_idx
  on public.main_run_events (run_date, seq);

insert into public.main_run_events (
  run_date, seq, event_type,
  planned_baseline, planned_action, planned_back_on, planned_replug, planned_recovery_end
) values
  -- Day 1: Sat 28 Nov 2026 (Events 1–5)
  ('2026-11-28', 1,  'E2', '20:20', '20:30', '20:32', null,    '20:57'),
  ('2026-11-28', 2,  'E1', '20:58', '21:08', '21:10', null,    '21:35'),
  ('2026-11-28', 3,  'E4', '21:42', '21:52', '21:54', '21:56', '22:21'),
  ('2026-11-28', 4,  'E3', '22:24', '22:34', '22:36', null,    '23:01'),
  ('2026-11-28', 5,  'E3', '23:08', '23:18', '23:20', null,    '23:45'),

  -- Day 2: Sun 29 Nov 2026 (Events 6–14)
  ('2026-11-29', 6,  'E2', '10:00', '10:10', '10:12', null,    '10:37'),
  ('2026-11-29', 7,  'E1', '10:52', '11:02', '11:04', null,    '11:29'),
  ('2026-11-29', 8,  'E3', '11:57', '12:07', '12:09', null,    '12:34'),
  ('2026-11-29', 9,  'E2', '12:58', '13:08', '13:10', null,    '13:35'),
  ('2026-11-29', 10, 'E1', '13:55', '14:05', '14:07', null,    '14:32'),
  ('2026-11-29', 11, 'E4', '14:48', '14:58', '15:00', '15:02', '15:27'),
  ('2026-11-29', 12, 'E4', '15:54', '16:04', '16:06', '16:08', '16:33'),
  ('2026-11-29', 13, 'E1', '16:57', '17:07', '17:09', null,    '17:34'),
  ('2026-11-29', 14, 'E2', '17:54', '18:04', '18:06', null,    '18:31'),

  -- Day 3: Mon 30 Nov 2026 (13 events)
  ('2026-11-30', 1,  'E3', '09:00', '09:10', '09:12', null,    '09:37'),
  ('2026-11-30', 2,  'E4', '09:41', '09:51', '09:53', '09:55', '10:20'),
  ('2026-11-30', 3,  'E3', '10:24', '10:34', '10:36', null,    '11:01'),
  ('2026-11-30', 4,  'E2', '11:04', '11:14', '11:16', null,    '11:41'),
  ('2026-11-30', 5,  'E4', '11:44', '11:54', '11:56', '11:58', '12:23'),
  ('2026-11-30', 6,  'E1', '12:31', '12:41', '12:43', null,    '13:08'),
  ('2026-11-30', 7,  'E3', '13:16', '13:26', '13:28', null,    '13:53'),
  ('2026-11-30', 8,  'E3', '13:57', '14:07', '14:09', null,    '14:34'),
  ('2026-11-30', 9,  'E2', '14:41', '14:51', '14:53', null,    '15:18'),
  ('2026-11-30', 10, 'E2', '15:23', '15:33', '15:35', null,    '16:00'),
  ('2026-11-30', 11, 'E4', '16:03', '16:13', '16:15', '16:17', '16:42'),
  ('2026-11-30', 12, 'E1', '16:42', '16:52', '16:54', null,    '17:19'),
  ('2026-11-30', 13, 'E1', '17:22', '17:32', '17:34', null,    '17:59'),

  -- Day 4: Tue 1 Dec 2026 (13 events)
  ('2026-12-01', 1,  'E2', '09:00', '09:10', '09:12', null,    '09:37'),
  ('2026-12-01', 2,  'E1', '09:45', '09:55', '09:57', null,    '10:22'),
  ('2026-12-01', 3,  'E3', '10:27', '10:37', '10:39', null,    '11:04'),
  ('2026-12-01', 4,  'E3', '11:09', '11:19', '11:21', null,    '11:46'),
  ('2026-12-01', 5,  'E2', '11:48', '11:58', '12:00', null,    '12:25'),
  ('2026-12-01', 6,  'E1', '12:25', '12:35', '12:37', null,    '13:02'),
  ('2026-12-01', 7,  'E3', '13:05', '13:15', '13:17', null,    '13:42'),
  ('2026-12-01', 8,  'E4', '13:43', '13:53', '13:55', '13:57', '14:22'),
  ('2026-12-01', 9,  'E2', '14:30', '14:40', '14:42', null,    '15:07'),
  ('2026-12-01', 10, 'E4', '15:10', '15:20', '15:22', '15:24', '15:49'),
  ('2026-12-01', 11, 'E4', '15:57', '16:07', '16:09', '16:11', '16:36'),
  ('2026-12-01', 12, 'E4', '16:39', '16:49', '16:51', '16:53', '17:18'),
  ('2026-12-01', 13, 'E1', '17:24', '17:34', '17:36', null,    '18:01')
on conflict (run_date, seq) do nothing;

-- ---------------------------------------------------------------------
-- Main Run Daily Checks (2026-11-28..2026-12-02)
-- ---------------------------------------------------------------------
create table if not exists public.main_run_daily_checks (
  run_date             date primary key,
  checklist            jsonb not null default '{}'::jsonb,
  devices_online       jsonb not null default '{}'::jsonb,
  pi_chronyc_offset    text,
  monitor_w32tm_offset text,
  capture_file         text not null,
  capture_started_at   text,
  capture_stopped_at   text,
  dropped_packets      integer check (dropped_packets is null or dropped_packets >= 0),
  lab_drive_backup     text,
  pre_run_logs         jsonb not null default '[]'::jsonb,
  notes                text,
  created_at           timestamptz not null default now(),
  created_by           uuid references public.team_members (user_id),
  updated_at           timestamptz not null default now(),
  updated_by           uuid references public.team_members (user_id)
);

insert into public.main_run_daily_checks (run_date, capture_file) values
  ('2026-11-28', 'C:\main_run\main_day1.pcapng'),
  ('2026-11-29', 'C:\main_run\main_day2.pcapng'),
  ('2026-11-30', 'C:\main_run\main_day3.pcapng'),
  ('2026-12-01', 'C:\main_run\main_day4.pcapng'),
  ('2026-12-02', 'C:\main_run\main_idle_day5.pcapng')
on conflict (run_date) do nothing;

-- ---------------------------------------------------------------------
-- RLS policies (authenticated team members)
-- ---------------------------------------------------------------------
alter table public.main_run_events enable row level security;
revoke all on public.main_run_events from anon, authenticated;
grant select, insert, update on public.main_run_events to authenticated;
create policy team_select on public.main_run_events
  for select to authenticated using (public.is_team_member());
create policy team_insert on public.main_run_events
  for insert to authenticated with check (public.is_team_member());
create policy team_update on public.main_run_events
  for update to authenticated using (public.is_team_member()) with check (public.is_team_member());

alter table public.main_run_daily_checks enable row level security;
revoke all on public.main_run_daily_checks from anon, authenticated;
grant select, insert, update on public.main_run_daily_checks to authenticated;
create policy team_select on public.main_run_daily_checks
  for select to authenticated using (public.is_team_member());
create policy team_insert on public.main_run_daily_checks
  for insert to authenticated with check (public.is_team_member());
create policy team_update on public.main_run_daily_checks
  for update to authenticated using (public.is_team_member()) with check (public.is_team_member());
