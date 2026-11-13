-- =====================================================================
-- 0011 Schedule by date: "14-Day Run 13–27 Nov – Daily Schedule & Run
-- Log.xlsx" gives every day of the run its own activities, times and
-- order (random seed 20261113).
--
--   * activity_schedule.run_date: a row with a date applies on that date
--     only, and the dated rows of a date replace the weekly template rows
--     (day_type) for that date. Template rows stay for dates without
--     their own schedule.
--   * 340 dated rows imported from the workbook (Day 1 Fri 13 Nov ...
--     Day 15 Fri 27 Nov; Sundays idle).
--   * benign_run.start = 13 Nov 16:30 (capture start); 15 day tabs.
-- =====================================================================

alter table public.activity_schedule add column if not exists run_date date;
create index if not exists activity_schedule_run_date_idx on public.activity_schedule (run_date, planned_time);
comment on column public.activity_schedule.run_date is
  'Date this row applies to. Dated rows of a date replace the weekly template rows (run_date null) on that date.';

create or replace function public.tg_schedule_rules() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.device_codes := array(select x from unnest(new.device_codes) with ordinality u(x, n) where x is not null group by x order by min(n));
  if auth.uid() is not null and (tg_op = 'INSERT' or new.device_codes is distinct from old.device_codes) then
    perform public.check_device_codes(new.device_codes);
  end if;
  if tg_op = 'UPDATE' and new.deleted_at is not distinct from old.deleted_at then
    perform public.require_relabel('activity_schedule', old.id, 'day_type', old.day_type, new.day_type, new.change_reason);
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

-- a dated row's day_type always matches its date
alter table public.activity_schedule add constraint activity_schedule_run_date_day check (
  run_date is null
  or day_type = case extract(isodow from run_date) when 6 then 'saturday' when 7 then 'sunday' else 'weekday' end
);

-- What each activity in the plan below means (text as in the workbook).
with kinds (variant, activity_key, description, device_codes, method) as (
  values
    ('LIGHTS_OFF', 'LIGHTS_OFF', 'Lights OFF', '{LIGHTS}', 'in_person'),
    ('PLUG', 'PLUG', 'Toggle the Tapo plug, then the Wipro plug (one log row each)', '{TAPO,WIPRO}', 'app_mobile_data'),
    ('ECHO_APP', 'ECHO_APP', 'Play music for 2 minutes from the Alexa app, then stop', '{ECHO}', 'app_mobile_data'),
    ('CAM', 'CAM', 'Camera live view for 5 minutes, then close the app', '{CAM}', 'app_mobile_data'),
    ('LIGHTS_ON', 'LIGHTS_ON', 'Lights ON', '{LIGHTS}', 'in_person'),
    ('T310', 'T310', 'Hold the Tapo T310 in your hand for 1 minute', '{T310,HUB}', 'in_person'),
    ('DOOR_MOTION', 'DOOR_MOTION', 'Open both doors fully and close them, then walk past the PIR', '{DOOR1,DOOR2,ESP3}', 'in_person'),
    ('TOUCH', 'TOUCH', 'Tap the touch sensor 3 times, about 1 tap per second', '{ESP1}', 'in_person'),
    ('SMOKE_TEST', 'SMOKE_TEST', 'Smoke test: press the Ledgebit button, 3 minutes later the Rocktech button (loud!)', '{SMOKE1,SMOKE2}', 'in_person'),
    ('DIST', 'DIST', 'Hold an object ~30 cm in front of the distance sensor for 10 s', '{ESP2}', 'in_person'),
    ('ALEXA', 'ALEXA', 'Alexa, 2 queries: "What''s the time?" then "What''s the weather in Warangal?"', '{ECHO}', 'voice'),
    ('ALEXA_2', 'ALEXA', 'Alexa, 2 queries: "Set a timer for one minute" then "Cancel the timer"', '{ECHO}', 'voice'),
    ('ALEXA_3', 'ALEXA', 'Alexa, 2 queries: "Tell me a joke" then "What''s 25 times 4?"', '{ECHO}', 'voice'),
    ('T100', 'T100', 'Walk past the Tapo T100 only', '{T100,HUB}', 'in_person'),
    ('ALEXA_4', 'ALEXA', 'Alexa, 2 queries: "What''s the date today?" then "How far is Hyderabad?"', '{ECHO}', 'voice'),
    ('RAIN', 'RAIN', 'A few water drops on the rain plate; dry it 5 minutes later', '{ESP1}', 'in_person'),
    ('ALEXA_5', 'ALEXA', 'Alexa, 2 queries: "Play the news (stop after ~1 min)" then "Stop"', '{ECHO}', 'voice'),
    ('ALEXA_6', 'ALEXA', 'Alexa, 2 queries: "What''s the temperature outside?" then "Who wrote the Ramayana?"', '{ECHO}', 'voice'),
    ('SOIL', 'SOIL', 'Water the soil pot a little', '{ESP1}', 'in_person')
),
-- One line per day: "date HH:MM=variant ..." in the workbook's order.
plan (line) as (
  select unnest(array[
    '2026-11-13 16:55=LIGHTS_OFF',
    '2026-11-14 10:10=PLUG 11:20=ECHO_APP 11:35=CAM 12:50=PLUG',
    '2026-11-16 09:00=LIGHTS_ON 09:10=T310 09:25=DOOR_MOTION 09:50=T310 10:10=TOUCH 10:25=CAM 10:40=ECHO_APP 11:05=SMOKE_TEST 11:20=ECHO_APP 11:35=PLUG 11:45=CAM 12:15=DIST 12:25=DOOR_MOTION 12:35=PLUG 12:45=DOOR_MOTION 13:15=DIST 13:30=PLUG 13:40=DOOR_MOTION 13:55=ALEXA 14:20=PLUG 14:30=DOOR_MOTION 14:45=ALEXA_2 14:55=CAM 15:15=DIST 15:25=ALEXA_3 15:40=DOOR_MOTION 15:50=DIST 16:20=T100 16:35=ALEXA_4 16:45=RAIN 16:55=LIGHTS_OFF',
    '2026-11-17 09:00=LIGHTS_ON 09:10=T100 09:20=CAM 09:35=ECHO_APP 09:50=ALEXA_5 10:05=DOOR_MOTION 10:15=DIST 10:30=PLUG 10:45=DOOR_MOTION 10:55=PLUG 11:10=DIST 11:20=ALEXA_6 11:35=PLUG 11:45=TOUCH 11:55=DOOR_MOTION 12:10=DIST 12:25=ECHO_APP 12:40=TOUCH 12:50=DOOR_MOTION 13:05=RAIN 13:25=DOOR_MOTION 13:40=T100 13:55=PLUG 14:10=CAM 14:25=SOIL 14:35=TOUCH 14:50=PLUG 15:00=ALEXA 15:20=DOOR_MOTION 15:35=PLUG 15:45=DIST 16:00=SOIL 16:25=ALEXA_2 16:35=T310 16:45=DIST 16:55=LIGHTS_OFF',
    '2026-11-18 09:00=LIGHTS_ON 09:10=ALEXA_3 09:30=CAM 09:50=DOOR_MOTION 10:10=T100 10:25=PLUG 10:45=DOOR_MOTION 11:15=TOUCH 11:25=T310 11:35=CAM 11:55=PLUG 12:05=DIST 12:15=TOUCH 12:30=ALEXA_4 12:40=ECHO_APP 13:00=ALEXA_5 13:15=ECHO_APP 13:30=CAM 13:45=DOOR_MOTION 14:00=PLUG 14:15=DIST 14:40=RAIN 15:05=PLUG 15:15=RAIN 15:30=TOUCH 15:50=DIST 16:15=ALEXA_6 16:25=PLUG 16:40=DOOR_MOTION 16:55=LIGHTS_OFF',
    '2026-11-19 09:00=LIGHTS_ON 09:10=T100 09:30=PLUG 09:40=DOOR_MOTION 09:50=ALEXA 10:05=PLUG 10:20=CAM 10:35=PLUG 10:50=DOOR_MOTION 11:05=T100 11:15=ALEXA_2 11:30=DIST 11:45=CAM 12:05=T100 12:20=T310 12:45=DIST 12:55=CAM 13:20=ECHO_APP 13:40=PLUG 13:50=DOOR_MOTION 14:05=ALEXA_3 14:25=ECHO_APP 14:45=ALEXA_4 15:00=DOOR_MOTION 15:20=CAM 15:40=DOOR_MOTION 15:55=DIST 16:05=ALEXA_5 16:15=TOUCH 16:30=DIST 16:45=TOUCH 16:55=LIGHTS_OFF',
    '2026-11-20 09:00=LIGHTS_ON 09:10=DIST 09:20=ALEXA_6 09:30=PLUG 09:45=DOOR_MOTION 10:00=ECHO_APP 10:15=DIST 10:30=RAIN 10:45=SMOKE_TEST 11:00=SOIL 11:10=CAM 11:30=DIST 11:40=DOOR_MOTION 11:55=T100 12:25=ALEXA 12:40=DIST 12:55=DOOR_MOTION 13:15=PLUG 13:35=ALEXA_2 13:45=SOIL 14:00=ECHO_APP 14:20=PLUG 14:30=DOOR_MOTION 14:40=PLUG 15:05=DIST 15:20=CAM 15:35=DOOR_MOTION 15:50=ALEXA_3 16:00=TOUCH 16:25=ALEXA_4 16:40=PLUG 16:55=LIGHTS_OFF',
    '2026-11-21 11:15=CAM 11:55=ECHO_APP 12:15=PLUG 13:00=ECHO_APP',
    '2026-11-23 09:00=LIGHTS_ON 09:10=ALEXA_5 09:20=DIST 09:30=RAIN 09:50=DOOR_MOTION 10:00=T100 10:10=DOOR_MOTION 10:20=ECHO_APP 10:35=CAM 10:55=PLUG 11:05=T100 11:25=CAM 11:40=ALEXA_6 12:00=SOIL 12:15=ALEXA 12:25=PLUG 12:45=DIST 13:00=DOOR_MOTION 13:15=ECHO_APP 13:30=TOUCH 13:45=CAM 14:00=T100 14:10=DOOR_MOTION 14:25=ALEXA_2 14:35=SOIL 14:50=PLUG 15:00=ALEXA_3 15:15=PLUG 15:30=DIST 15:45=PLUG 15:55=DIST 16:10=TOUCH 16:20=DIST 16:30=CAM 16:45=RAIN 16:55=LIGHTS_OFF',
    '2026-11-24 09:00=LIGHTS_ON 09:10=CAM 09:25=DOOR_MOTION 09:35=ECHO_APP 10:00=ALEXA_4 10:20=RAIN 10:40=PLUG 10:55=ALEXA_5 11:10=DIST 11:20=TOUCH 11:45=PLUG 11:55=T100 12:10=ALEXA_6 12:25=DOOR_MOTION 12:35=SOIL 12:50=DIST 13:00=PLUG 13:20=T100 13:35=DOOR_MOTION 13:55=CAM 14:15=ALEXA 14:25=DOOR_MOTION 14:45=ALEXA_2 15:00=DIST 15:10=DOOR_MOTION 15:35=TOUCH 16:00=T100 16:20=TOUCH 16:30=PLUG 16:45=ALEXA_3 16:55=LIGHTS_OFF',
    '2026-11-25 09:00=LIGHTS_ON 09:20=T100 09:30=PLUG 09:45=CAM 10:00=ECHO_APP 10:15=DIST 10:25=DOOR_MOTION 10:40=DIST 11:00=DOOR_MOTION 11:15=ALEXA_4 11:30=DIST 11:50=ALEXA_5 12:00=DOOR_MOTION 12:20=T310 12:30=PLUG 12:45=ALEXA_6 12:55=CAM 13:15=ALEXA 13:30=DOOR_MOTION 13:45=ALEXA_2 14:00=PLUG 14:10=CAM 14:30=PLUG 14:45=ECHO_APP 15:00=CAM 15:15=T100 15:25=DOOR_MOTION 15:45=TOUCH 15:55=ECHO_APP 16:15=PLUG 16:35=DOOR_MOTION 16:45=ALEXA_3 16:55=LIGHTS_OFF',
    '2026-11-26 09:00=LIGHTS_ON 09:10=TOUCH 09:30=RAIN 09:55=PLUG 10:05=DIST 10:20=PLUG 10:35=DIST 10:45=DOOR_MOTION 11:10=ECHO_APP 11:30=DOOR_MOTION 11:45=PLUG 12:10=SOIL 12:20=CAM 12:40=ECHO_APP 12:55=DOOR_MOTION 13:10=PLUG 13:20=ALEXA_4 13:35=PLUG 13:45=ALEXA_5 13:55=T310 14:10=TOUCH 14:25=PLUG 14:40=T100 14:50=ALEXA_6 15:10=DIST 15:20=ALEXA 15:30=T310 15:45=ALEXA_2 15:55=T100 16:10=CAM 16:30=DOOR_MOTION 16:45=DIST 16:55=LIGHTS_OFF',
    '2026-11-27 09:00=LIGHTS_ON 09:10=RAIN 09:25=ECHO_APP 09:40=ALEXA_4 10:00=DIST 10:10=TOUCH 10:20=CAM 10:40=DOOR_MOTION 10:50=DIST 11:05=SOIL 11:15=CAM 11:35=DOOR_MOTION 11:45=ALEXA_5 11:55=PLUG 12:05=SOIL 12:15=DOOR_MOTION 12:25=PLUG 12:40=T310 12:55=PLUG 13:05=T100 13:15=CAM 13:30=ALEXA_6 13:40=T310 13:50=DOOR_MOTION 14:00=PLUG 14:20=ECHO_APP 14:35=DOOR_MOTION 14:45=PLUG 14:55=DIST 15:10=T100 15:20=ALEXA 15:35=TOUCH 15:45=DIST 16:00=ALEXA_2 16:10=PLUG 16:20=ALEXA_3 16:25=LIGHTS_OFF'
  ])
),
items as (
  select split_part(p.line, ' ', 1)::date as run_date,
         split_part(t.item, '=', 1)::time as planned_time,
         split_part(t.item, '=', 2) as variant,
         t.n as n
  from plan p,
       lateral unnest((regexp_split_to_array(p.line, ' '))[2:]) with ordinality t(item, n)
)
insert into public.activity_schedule (day_type, run_date, planned_time, activity_key, description, device_codes, method, sort_order, effective_from)
select case extract(isodow from i.run_date) when 6 then 'saturday' when 7 then 'sunday' else 'weekday' end,
       i.run_date, i.planned_time, k.activity_key, k.description, k.device_codes::text[], k.method, i.n * 10, i.run_date
from items i join kinds k using (variant)
order by i.run_date, i.planned_time;

update public.app_settings set value = '"2026-11-13T16:30"' where key = 'benign_run.start';
update public.app_settings set value = '15' where key = 'benign_run.days';
