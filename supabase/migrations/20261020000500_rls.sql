-- =====================================================================
-- 0005 Row Level Security and privileges.
--
-- Access model:
--   * anon:          no access to anything.
--   * authenticated: access ONLY if public.is_team_member() is true
--                    (an active row in team_members). Any other Supabase
--                    identity sees zero rows and cannot write.
--   * All active members have identical rights. There is no admin role
--     inside the app; membership is managed by the provisioning script.
--   * Research records: SELECT / INSERT / UPDATE. No DELETE: records go
--     to Trash by setting deleted_at (soft delete) and can be restored.
--   * Link tables: SELECT / INSERT / DELETE (unlinking is audited).
--   * History tables (audit_log, device_changes, record_relabels,
--     validation_rule_versions): SELECT only. Rows are written by
--     SECURITY DEFINER triggers.
-- =====================================================================

-- Start from zero privileges for client roles.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;

grant usage on schema public to authenticated;

-- ---------------------------------------------------------------------
-- Helper: enable RLS + standard policies for a research table.
-- ---------------------------------------------------------------------
create or replace function public._apply_record_policies(p_table text) returns void
language plpgsql as $$
begin
  execute format('alter table public.%I enable row level security', p_table);
  execute format('grant select, insert, update on public.%I to authenticated', p_table);
  execute format('create policy team_select on public.%I for select to authenticated using (public.is_team_member())', p_table);
  execute format('create policy team_insert on public.%I for insert to authenticated with check (public.is_team_member())', p_table);
  execute format('create policy team_update on public.%I for update to authenticated using (public.is_team_member()) with check (public.is_team_member())', p_table);
end $$;

create or replace function public._apply_link_policies(p_table text) returns void
language plpgsql as $$
begin
  execute format('alter table public.%I enable row level security', p_table);
  execute format('grant select, insert, delete on public.%I to authenticated', p_table);
  execute format('create policy team_select on public.%I for select to authenticated using (public.is_team_member())', p_table);
  execute format('create policy team_insert on public.%I for insert to authenticated with check (public.is_team_member())', p_table);
  execute format('create policy team_delete on public.%I for delete to authenticated using (public.is_team_member())', p_table);
end $$;

create or replace function public._apply_readonly_policies(p_table text) returns void
language plpgsql as $$
begin
  execute format('alter table public.%I enable row level security', p_table);
  execute format('grant select on public.%I to authenticated', p_table);
  execute format('create policy team_select on public.%I for select to authenticated using (public.is_team_member())', p_table);
end $$;

select public._apply_record_policies(t) from unnest(array[
  'devices', 'daily_reports', 'config_changes', 'captures', 'attack_runs',
  'impact_measurements', 'clock_checks', 'problems', 'decisions',
  'validation_exceptions', 'milestones', 'attachments', 'backup_records',
  'research_phases', 'metric_definitions'
]) as t;

select public._apply_link_policies(t) from unnest(array[
  'capture_devices', 'run_sources', 'run_configs',
  'decision_members', 'decision_configs', 'decision_runs',
  'report_configs', 'report_captures', 'report_runs', 'report_problems', 'report_decisions'
]) as t;

select public._apply_readonly_policies(t) from unnest(array[
  'team_members', 'audit_log', 'device_changes', 'record_relabels', 'validation_rule_versions'
]) as t;

-- Settings and rules: members may read and update existing keys only.
alter table public.app_settings enable row level security;
grant select, update (value) on public.app_settings to authenticated;
create policy team_select on public.app_settings for select to authenticated using (public.is_team_member());
create policy team_update on public.app_settings for update to authenticated using (public.is_team_member()) with check (public.is_team_member());

alter table public.validation_rules enable row level security;
grant select, update (enabled, severity, params) on public.validation_rules to authenticated;
create policy team_select on public.validation_rules for select to authenticated using (public.is_team_member());
create policy team_update on public.validation_rules for update to authenticated using (public.is_team_member()) with check (public.is_team_member());

-- Validation snapshots: append-only for members.
alter table public.validation_runs enable row level security;
grant select, insert on public.validation_runs to authenticated;
create policy team_select on public.validation_runs for select to authenticated using (public.is_team_member());
create policy team_insert on public.validation_runs for insert to authenticated with check (public.is_team_member() and run_by = auth.uid());

alter table public.validation_results enable row level security;
grant select, insert on public.validation_results to authenticated;
create policy team_select on public.validation_results for select to authenticated using (public.is_team_member());
create policy team_insert on public.validation_results for insert to authenticated with check (public.is_team_member());

-- Internal tables: no client access at all.
alter table public.code_counters enable row level security;

-- Audit trail for configuration tables.
create trigger z_audit after insert or update or delete on public.app_settings
for each row execute function public.tg_audit();
create trigger z_audit after insert or update or delete on public.research_phases
for each row execute function public.tg_audit();
create trigger z_audit after insert or update or delete on public.metric_definitions
for each row execute function public.tg_audit();
create trigger z_audit after insert or update or delete on public.validation_rules
for each row execute function public.tg_audit();
create trigger z_audit after insert on public.validation_runs
for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Function privileges. Trigger helpers that write history run as the
-- owner (SECURITY DEFINER) and must not be callable over the API.
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_team_member() to authenticated;
grant execute on function public.log_event(text, text, jsonb) to authenticated;
grant execute on function public.jsonb_diff(jsonb, jsonb) to authenticated;

drop function public._apply_record_policies(text);
drop function public._apply_link_policies(text);
drop function public._apply_readonly_policies(text);
