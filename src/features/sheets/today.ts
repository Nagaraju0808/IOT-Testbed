/**
 * The 14-day run in pure functions (unit-tested): which schedule rows apply
 * on a date, whether each planned activity was logged or missed, which day
 * of the run it is, and the progress per day and per activity type.
 *
 * A run-log row belongs to a planned activity through its schedule_id.
 * A planned activity with no row 15 minutes after its planned time is missed.
 */
import type { ActivitySchedule, DayType, RunLogEntry } from '@/types/db';
import { addDays, daysBetween } from '@/utils/time';
import { ROWS_PER_SLOT, SMOKE_TEST_KEY, weekdayIndex } from './data';

export const MISSED_AFTER_MIN = 15;

export type SlotState = 'logged' | 'partial' | 'missed' | 'due' | 'later';

export interface Slot {
  schedule: ActivitySchedule;
  time: string; // HH:MM
  rows: RunLogEntry[];
  expected: number;
  state: SlotState;
}

/** HH:MM[:SS] -> minutes since midnight (fractional seconds). */
export const minutesOf = (t: string) => {
  const [h, m, s] = t.split(':').map(Number);
  return h * 60 + (m || 0) + (s || 0) / 60;
};

export function dayTypeOf(date: string): DayType {
  const i = weekdayIndex(date);
  return i === 6 ? 'sunday' : i === 5 ? 'saturday' : 'weekday';
}

/**
 * Schedule rows in force on a date. Rows dated for that date (run_date) win:
 * when there are any, the weekly template is not used that day. Otherwise
 * the template rows of the date's day type that are effective on or before
 * it. When two rows share a planned time, the later effective_from wins.
 */
export function scheduleFor(date: string, rows: ActivitySchedule[]): ActivitySchedule[] {
  const type = dayTypeOf(date);
  const live = rows.filter((r) => !r.deleted_at && r.active);
  const dated = live.filter((r) => r.run_date === date);
  const best = new Map<string, ActivitySchedule>();
  for (const r of dated.length ? dated : live) {
    if (!dated.length && (r.run_date || r.day_type !== type || r.effective_from > date)) continue;
    const t = r.planned_time.slice(0, 5);
    const cur = best.get(t);
    if (!cur || r.effective_from > cur.effective_from) best.set(t, r);
  }
  return [...best.values()].sort((a, b) => a.planned_time.localeCompare(b.planned_time) || a.sort_order - b.sort_order);
}

/** Planned activities of a date with their logged rows and state at `nowHms` (use '24:00' for a past day). */
export function slotsFor(date: string, schedule: ActivitySchedule[], runLog: RunLogEntry[], nowHms: string): Slot[] {
  const now = minutesOf(nowHms);
  const live = runLog.filter((r) => r.event_date === date && !r.deleted_at && r.schedule_id);
  return scheduleFor(date, schedule).map((s) => {
    const rows = live
      // a smoke test logged from a doors slot (old weekly template) is not that slot's own row
      .filter((r) => r.schedule_id === s.id && (r.activity_key !== SMOKE_TEST_KEY || s.activity_key === SMOKE_TEST_KEY))
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
    const expected = ROWS_PER_SLOT[s.activity_key] ?? 1;
    const at = minutesOf(s.planned_time);
    const state: SlotState =
      rows.length >= expected ? 'logged'
      : rows.length > 0 ? 'partial'
      : now > at + MISSED_AFTER_MIN ? 'missed'
      : now >= at ? 'due'
      : 'later';
    return { schedule: s, time: s.planned_time.slice(0, 5), rows, expected, state };
  });
}

/** The slot to highlight: the first one still to do (due, partial and not past, or later). */
export function nextSlot(slots: Slot[], nowHms: string): Slot | undefined {
  const now = minutesOf(nowHms);
  return slots.find((s) => s.state === 'due' || s.state === 'later' || (s.state === 'partial' && now <= minutesOf(s.time) + MISSED_AFTER_MIN));
}

/* ------------------------------------------------------------ run window */

export interface RunSettings {
  /** local start, YYYY-MM-DDTHH:MM, or null when not set */
  start: string | null;
  days: number;
  target: number;
}

/** Day of the run (1 = start date) for a date, or null outside the run. */
export function runDay(run: RunSettings, date: string): number | null {
  if (!run.start) return null;
  const n = daysBetween(run.start.slice(0, 10), date) + 1;
  return n >= 1 && n <= run.days ? n : null;
}

export function runDates(run: RunSettings): string[] {
  if (!run.start) return [];
  const first = run.start.slice(0, 10);
  return Array.from({ length: run.days }, (_, i) => addDays(first, i));
}

/* -------------------------------------------------------------- progress */

export interface DayProgress {
  day: number;
  date: string;
  planned: number;
  logged: number;
  missed: number;
  open: number; // still to come (or due now)
  unscripted: number;
}

export interface ActivityProgress {
  key: string;
  /** scripted run-log rows of this type so far */
  logged: number;
  /** rows planned up to now (missed ones included) */
  plannedSoFar: number;
  /** rows planned for the whole run */
  plannedTotal: number;
  /** rows still possible: logged + planned rows not yet due */
  possible: number;
  target: number | null;
  status: 'done' | 'on_track' | 'behind' | 'cannot_reach' | 'no_target';
}

/**
 * Progress of the run up to `today` at `nowHms`. Rows logged before the
 * start, or after the last day, are not counted.
 */
export function runProgress(run: RunSettings, schedule: ActivitySchedule[], runLog: RunLogEntry[], today: string, nowHms: string) {
  const dates = runDates(run);
  const days: DayProgress[] = [];
  const by = new Map<string, { logged: number; plannedSoFar: number; plannedTotal: number; pending: number }>();
  const entry = (k: string) => {
    let e = by.get(k);
    if (!e) by.set(k, (e = { logged: 0, plannedSoFar: 0, plannedTotal: 0, pending: 0 }));
    return e;
  };
  const inRun = new Set(dates);
  const live = runLog.filter((r) => !r.deleted_at && inRun.has(r.event_date));

  dates.forEach((date, i) => {
    const past = date < today;
    const future = date > today;
    const slots = slotsFor(date, schedule, runLog, past ? '24:00' : future ? '00:00' : nowHms);
    for (const s of slots) {
      const e = entry(s.schedule.activity_key);
      e.plannedTotal += s.expected;
      if (s.state === 'later' || s.state === 'due' || (s.state === 'partial' && !past && minutesOf(nowHms) <= minutesOf(s.time) + MISSED_AFTER_MIN)) {
        e.pending += s.expected - s.rows.length;
        e.plannedSoFar += s.rows.length;
      } else {
        e.plannedSoFar += s.expected;
      }
      // the smoke test is planned on Wednesdays from the 11:00 doors slot
      if (s.schedule.activity_key !== SMOKE_TEST_KEY && s.schedule.description.toLowerCase().includes('smoke test') && weekdayIndex(date) === 2) entry(SMOKE_TEST_KEY).plannedTotal += 1;
    }
    days.push({
      day: i + 1,
      date,
      planned: slots.length,
      logged: slots.filter((s) => s.state === 'logged').length,
      missed: slots.filter((s) => s.state === 'missed' || (s.state === 'partial' && (past || minutesOf(nowHms) > minutesOf(s.time) + MISSED_AFTER_MIN))).length,
      open: future ? slots.length : slots.filter((s) => s.state === 'due' || s.state === 'later').length,
      unscripted: live.filter((r) => r.event_date === date && r.scripted === false).length,
    });
  });

  for (const r of live) if (r.scripted !== false && r.activity_key) entry(r.activity_key).logged += 1;

  const activities: ActivityProgress[] = [...by.entries()].map(([key, e]) => {
    const target = key === SMOKE_TEST_KEY ? null : run.target;
    const possible = e.logged + e.pending;
    const status: ActivityProgress['status'] =
      target === null ? 'no_target'
      : e.logged >= target ? 'done'
      : possible < target ? 'cannot_reach'
      : e.logged < e.plannedSoFar ? 'behind'
      : 'on_track';
    return { key, logged: e.logged, plannedSoFar: e.plannedSoFar, plannedTotal: e.plannedTotal, possible, target, status };
  });
  activities.sort((a, b) => a.key.localeCompare(b.key));
  return { days, activities };
}
