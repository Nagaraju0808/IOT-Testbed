-- =====================================================================
-- 0012 Remove the weekly template. The run uses only the day-by-day
-- schedule (run_date), so:
--   * the 36 template rows (run_date null) are removed (soft delete, kept
--     with their history);
--   * every live schedule row must have a date;
--   * day_type is filled in from the date.
-- =====================================================================

create or replace function public.tg_schedule_rules() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.run_date is not null then
    new.day_type := case extract(isodow from new.run_date) when 6 then 'saturday' when 7 then 'sunday' else 'weekday' end;
  end if;
  new.device_codes := array(select x from unnest(new.device_codes) with ordinality u(x, n) where x is not null group by x order by min(n));
  if auth.uid() is not null and (tg_op = 'INSERT' or new.device_codes is distinct from old.device_codes) then
    perform public.check_device_codes(new.device_codes);
  end if;
  if tg_op = 'UPDATE' and new.deleted_at is not distinct from old.deleted_at then
    perform public.require_relabel('activity_schedule', old.id, 'run_date', old.run_date::text, new.run_date::text, new.change_reason);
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
revoke execute on function public.tg_schedule_rules() from public, anon, authenticated;

update public.activity_schedule
set deleted_at = now(),
    delete_reason = 'Weekly template removed: the run uses the day-by-day schedule (13–27 Nov)'
where run_date is null and deleted_at is null;

alter table public.activity_schedule add constraint activity_schedule_dated
  check (run_date is not null or deleted_at is not null);
