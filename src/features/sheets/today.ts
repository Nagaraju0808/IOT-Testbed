/**
 * Planned vs logged: which run-log rows belong to which schedule slot.
 * A slot owns the rows whose start time falls between its time and the next
 * slot's time (the last slot runs to the end of the activity window).
 * Pure functions, unit-tested.
 */
import type { RunLogEntry } from '@/types/db';
import { slotsFor } from './data';

export type SlotState = 'logged' | 'missed' | 'now' | 'later';

export interface SlotStatus {
  time: string; // HH:MM
  task: string;
  rows: RunLogEntry[];
  state: SlotState;
}

const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
};

/** The day's activity window, from the first slot to the start of the idle period. */
export function activityWindow(date: string): { start: number; end: number } {
  const slots = slotsFor(date);
  const idle = slots.find((s) => s.time.includes('–'));
  const timed = slots.filter((s) => !s.time.includes('–'));
  if (!timed.length) return { start: 9 * 60, end: 17 * 60 };
  return { start: toMin(timed[0].time), end: idle ? toMin(idle.time.split('–')[0]) : toMin(timed[timed.length - 1].time) + 15 };
}

export function slotStatuses(date: string, rows: RunLogEntry[], nowHm: string): SlotStatus[] {
  const timed = slotsFor(date).filter((s) => !s.time.includes('–') && !s.task.startsWith('IDLE'));
  const { end } = activityWindow(date);
  const now = toMin(nowHm);
  const live = rows.filter((r) => r.event_date === date && !r.deleted_at);
  return timed.map((s, i) => {
    const from = toMin(s.time);
    const to = i + 1 < timed.length ? toMin(timed[i + 1].time) : end;
    const own = live.filter((r) => {
      const t = toMin(r.start_time.slice(0, 5));
      return t >= from && t < to;
    });
    const state: SlotState = own.length ? 'logged' : now >= to ? 'missed' : now >= from ? 'now' : 'later';
    return { time: s.time, task: s.task, rows: own, state };
  });
}

/** Minutes since the start of the day for a HH:MM[:SS] time. */
export const minutesOf = (t: string) => {
  const [h, m, s] = t.split(':').map(Number);
  return h * 60 + (m || 0) + (s || 0) / 60;
};
