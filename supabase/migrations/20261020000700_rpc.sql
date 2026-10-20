-- =====================================================================
-- 0007 Atomic save RPC.
--
-- save_record() inserts or updates one record AND replaces its link-table
-- rows in a single transaction, so a capture can never be saved without
-- its device links (or vice versa).
--
-- It is SECURITY INVOKER: it runs with the caller's privileges, so every
-- RLS policy, grant, constraint and trigger still applies.
-- =====================================================================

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
    'devices', 'daily_reports', 'config_changes', 'captures', 'attack_runs', 'impact_measurements',
    'clock_checks', 'problems', 'decisions', 'validation_exceptions', 'milestones', 'backup_records'];
  -- link table -> (parent column, child column)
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

  -- bookkeeping columns are always controlled by triggers
  p_values := p_values - 'id' - 'code' - 'created_at' - 'created_by' - 'updated_at' - 'updated_by' - 'deleted_by';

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

revoke execute on function public.save_record(text, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_record(text, uuid, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Restore mode. When a trusted operator restores a pg_dump with
--   PGOPTIONS="-c app.restore_mode=on" psql ...
-- triggers keep the original codes, timestamps and attribution and do
-- not write new audit/history rows. It can never be active for an API
-- request, because those always carry a JWT user id.
-- ---------------------------------------------------------------------
create or replace function public.restore_mode() returns boolean
language sql stable as $$
  select auth.uid() is null and coalesce(current_setting('app.restore_mode', true), '') = 'on';
$$;

do $$
declare r record;
begin
  -- Re-create every BEFORE/AFTER trigger with a WHEN (not restore_mode()) guard.
  for r in
    select c.relname as tbl, t.tgname, pg_get_triggerdef(t.oid) as def
    from pg_trigger t join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and not t.tgisinternal
      and t.tgname in ('a_meta', 'b_history', 'b_rules', 'b_status', 'b_verify', 'z_audit')
  loop
    execute format('drop trigger %I on public.%I', r.tgname, r.tbl);
    execute replace(r.def, ' FOR EACH ROW ', ' FOR EACH ROW WHEN (NOT public.restore_mode()) ');
  end loop;
end $$;

grant execute on function public.restore_mode() to authenticated;
