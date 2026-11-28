import { toCsv, type CsvColumn } from '@/utils/csv';
import { EVENT_SPECS, MAIN_RUN_DAYS, type EventType, type PlannedEvent } from './data';

export type EventPhase =
  | 'pending'
  | 'baseline'
  | 'action_due'
  | 'outage'
  | 'replug_wait'
  | 'recovery'
  | 'completed';

export interface EventPhaseInfo {
  phase: EventPhase;
  remainingSec: number;
  label: string;
  nextStepLabel: string;
}

export interface EventRecord {
  actualBaseline?: string;
  actualAction?: string;
  actualBackOn?: string;
  actualReplug?: string;
  actualRecoveryEnd?: string;
  notes?: string;
  e4TwoPerson5s?: boolean;
  e4UsbVerified?: boolean;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Parse "HH:MM" or "HH:MM:SS" into seconds since midnight. */
export function hmsToSeconds(hms: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(hms.trim());
  if (!m) return 0;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const s = m[3] ? Number(m[3]) : 0;
  return h * 3600 + min * 60 + s;
}

/** Format seconds since midnight into "HH:MM" (wrapped to 24h). */
export function secondsToHm(totalSec: number): string {
  const wrapped = ((Math.floor(totalSec) % 86400) + 86400) % 86400;
  const h = Math.floor(wrapped / 3600);
  const m = Math.floor((wrapped % 3600) / 60);
  return `${pad2(h)}:${pad2(m)}`;
}

/** Format seconds into "MM:SS" or "HH:MM:SS" countdown string. */
export function formatCountdown(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return h > 0 ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
}

/** Shift an "HH:MM" string by deltaMin minutes. */
export function shiftHm(hm: string, deltaMin: number): string {
  return secondsToHm(hmsToSeconds(hm) + deltaMin * 60);
}

/**
 * Determine the current phase and remaining countdown seconds for a planned event
 * given its recorded actuals and the current IST wall-clock time ("HH:MM:SS").
 */
export function getEventPhase(
  event: PlannedEvent,
  record: EventRecord | undefined,
  nowHms: string,
): EventPhaseInfo {
  if (record?.actualRecoveryEnd) {
    return {
      phase: 'completed',
      remainingSec: 0,
      label: 'Completed',
      nextStepLabel: 'Done',
    };
  }

  const spec = EVENT_SPECS[event.type];
  const nowSec = hmsToSeconds(nowHms);

  if (record?.actualBackOn) {
    const backOnSec = hmsToSeconds(record.actualBackOn);
    if (event.type === 'E4' && !record.actualReplug) {
      const targetReplugSec = backOnSec + spec.replugWaitMin * 60;
      return {
        phase: 'replug_wait',
        remainingSec: Math.max(0, targetReplugSec - nowSec),
        label: 'Replug wait (2m)',
        nextStepLabel: 'Record E4 Replug',
      };
    }

    const recoveryStartSec =
      event.type === 'E4' && record.actualReplug ? hmsToSeconds(record.actualReplug) : backOnSec;
    const targetRecoveryEndSec = recoveryStartSec + spec.recoveryMin * 60;
    return {
      phase: 'recovery',
      remainingSec: Math.max(0, targetRecoveryEndSec - nowSec),
      label: 'Recovery (25m)',
      nextStepLabel: 'Record Recovery End',
    };
  }

  if (record?.actualAction) {
    const targetBackOnSec = hmsToSeconds(record.actualAction) + spec.outageMin * 60;
    return {
      phase: 'outage',
      remainingSec: Math.max(0, targetBackOnSec - nowSec),
      label: 'Outage (2m)',
      nextStepLabel: 'Record Back On',
    };
  }

  if (record?.actualBaseline) {
    const targetActionSec = hmsToSeconds(record.actualBaseline) + spec.baselineMin * 60;
    const diff = targetActionSec - nowSec;
    if (diff <= 0) {
      return {
        phase: 'action_due',
        remainingSec: 0,
        label: 'Action due',
        nextStepLabel: 'Record Action',
      };
    }
    return {
      phase: 'baseline',
      remainingSec: diff,
      label: 'Baseline (10m)',
      nextStepLabel: 'Record Action',
    };
  }

  const plannedBaselineSec = hmsToSeconds(event.baseline);
  const plannedActionSec = hmsToSeconds(event.action);
  if (nowSec < plannedBaselineSec) {
    return {
      phase: 'pending',
      remainingSec: plannedBaselineSec - nowSec,
      label: 'Pending',
      nextStepLabel: 'Start Baseline',
    };
  }
  if (nowSec < plannedActionSec) {
    return {
      phase: 'baseline',
      remainingSec: plannedActionSec - nowSec,
      label: 'Baseline (10m)',
      nextStepLabel: 'Record Action',
    };
  }
  return {
    phase: 'action_due',
    remainingSec: 0,
    label: 'Action due',
    nextStepLabel: 'Record Action',
  };
}

/**
 * Shift baseline, action, backOn, replug (if present), and recoveryEnd
 * for all events at index >= fromIndex by deltaMin minutes, preserving order.
 */
export function shiftDaySchedule(
  events: PlannedEvent[],
  fromIndex: number,
  deltaMin: number,
): PlannedEvent[] {
  const start = Math.max(0, fromIndex);
  return events.map((ev, idx) => {
    if (idx < start || deltaMin === 0) return { ...ev };
    return {
      ...ev,
      baseline: shiftHm(ev.baseline, deltaMin),
      action: shiftHm(ev.action, deltaMin),
      backOn: shiftHm(ev.backOn, deltaMin),
      replug: ev.replug ? shiftHm(ev.replug, deltaMin) : null,
      recoveryEnd: shiftHm(ev.recoveryEnd, deltaMin),
    };
  });
}

export interface TypeProgress {
  planned: number;
  completed: number;
}

export interface DayProgress {
  date: string;
  label: string;
  isIdle: boolean;
  planned: number;
  completed: number;
}

export interface MainRunProgress {
  total: number;
  completed: number;
  byType: Record<EventType, TypeProgress>;
  byDay: DayProgress[];
}

/** Compute overall, per-type (E1..E4), and per-day completion progress. */
export function computeProgress(
  events: PlannedEvent[],
  records: Record<string, EventRecord>,
): MainRunProgress {
  const byType: Record<EventType, TypeProgress> = {
    E1: { planned: 0, completed: 0 },
    E2: { planned: 0, completed: 0 },
    E3: { planned: 0, completed: 0 },
    E4: { planned: 0, completed: 0 },
  };

  let completed = 0;
  for (const ev of events) {
    byType[ev.type].planned += 1;
    if (records[ev.id]?.actualRecoveryEnd) {
      byType[ev.type].completed += 1;
      completed += 1;
    }
  }

  const byDay: DayProgress[] = MAIN_RUN_DAYS.map((day) => {
    const dayEvents = events.filter((e) => e.date === day.date);
    const dayCompleted = dayEvents.filter((e) => Boolean(records[e.id]?.actualRecoveryEnd)).length;
    return {
      date: day.date,
      label: day.label,
      isIdle: day.isIdle,
      planned: dayEvents.length,
      completed: dayCompleted,
    };
  });

  return {
    total: events.length,
    completed,
    byType,
    byDay,
  };
}

/** Format the 4-day run sheet as RFC 4180 CSV with UTF-8 BOM. */
export function formatRunSheetCsv(
  events: PlannedEvent[],
  records: Record<string, EventRecord>,
): string {
  const columns: CsvColumn<PlannedEvent>[] = [
    { header: 'Date', value: (e) => e.date },
    { header: '#', value: (e) => e.seq },
    { header: 'Event', value: (e) => EVENT_SPECS[e.type].name },
    { header: 'Baseline starts', value: (e) => e.baseline },
    { header: 'Action', value: (e) => e.action },
    { header: 'Back on', value: (e) => e.backOn },
    { header: 'Replug (E4)', value: (e) => e.replug ?? '' },
    { header: 'Recovery ends', value: (e) => e.recoveryEnd },
    { header: 'Actual baseline', value: (e) => records[e.id]?.actualBaseline ?? '' },
    { header: 'Actual action', value: (e) => records[e.id]?.actualAction ?? '' },
    { header: 'Actual back on', value: (e) => records[e.id]?.actualBackOn ?? '' },
    { header: 'Actual replug', value: (e) => records[e.id]?.actualReplug ?? '' },
    { header: 'Actual recovery ends', value: (e) => records[e.id]?.actualRecoveryEnd ?? '' },
    { header: 'Notes', value: (e) => records[e.id]?.notes ?? '' },
  ];
  return toCsv(events, columns);
}
