import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PREVIEW } from '@/lib/preview';
import { getConfigError, supabase } from '@/lib/supabase';
import { DEFAULT_TZ } from '@/utils/time';
import { MAIN_RUN_DAYS, PLANNED_EVENTS, type PlannedEvent } from './data';
import { shiftDaySchedule, type EventRecord } from './logic';

export const MAIN_RUN_STORAGE_KEY = 'iot_main_run_v1';

export type TimestampField =
  | 'actualBaseline'
  | 'actualAction'
  | 'actualBackOn'
  | 'actualReplug'
  | 'actualRecoveryEnd';

export interface DailyMeta {
  captureFile: string;
  captureStart: string;
  captureStop: string;
  droppedPackets: string;
  labDrivePath: string;
  chronycOffset: string;
  w32tmOffset: string;
}

export interface PreRunLogEntry {
  id: string;
  time: string;
  text: string;
}

export type ShiftedEventTimes = Pick<
  PlannedEvent,
  'baseline' | 'action' | 'backOn' | 'replug' | 'recoveryEnd'
>;

export interface MainRunState {
  records: Record<string, EventRecord>;
  shiftedTimes: Record<string, ShiftedEventTimes>;
  checklists: Record<string, Record<string, boolean>>;
  devicesOnline: Record<string, Record<string, boolean>>;
  dailyMeta: Record<string, DailyMeta>;
  preRunLogs: Record<string, PreRunLogEntry[]>;
}

export function createInitialMainRunState(): MainRunState {
  const dailyMeta: Record<string, DailyMeta> = {};
  for (const day of MAIN_RUN_DAYS) {
    dailyMeta[day.date] = {
      captureFile: day.defaultCaptureFile,
      captureStart: '',
      captureStop: '',
      droppedPackets: '',
      labDrivePath: '',
      chronycOffset: '',
      w32tmOffset: '',
    };
  }
  return {
    records: {},
    shiftedTimes: {},
    checklists: {},
    devicesOnline: {},
    dailyMeta,
    preRunLogs: {},
  };
}

/** Current wall-clock time as "HH:MM:SS" in Asia/Kolkata. */
export function nowHmsInIst(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: DEFAULT_TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}

function readStoredState(): MainRunState {
  const initial = createInitialMainRunState();
  if (typeof window === 'undefined' || !window.localStorage) return initial;
  try {
    const raw = window.localStorage.getItem(MAIN_RUN_STORAGE_KEY);
    if (!raw) return initial;
    const parsed = JSON.parse(raw) as Partial<MainRunState>;
    return mergeState(initial, parsed);
  } catch {
    return initial;
  }
}

function mergeState(base: MainRunState, parsed: Partial<MainRunState>): MainRunState {
  const mergedMeta: Record<string, DailyMeta> = { ...base.dailyMeta };
  if (parsed.dailyMeta && typeof parsed.dailyMeta === 'object') {
    for (const [date, meta] of Object.entries(parsed.dailyMeta)) {
      mergedMeta[date] = { ...(mergedMeta[date] ?? base.dailyMeta[MAIN_RUN_DAYS[0].date]), ...meta };
    }
  }
  return {
    records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
    shiftedTimes: parsed.shiftedTimes && typeof parsed.shiftedTimes === 'object' ? parsed.shiftedTimes : {},
    checklists: parsed.checklists && typeof parsed.checklists === 'object' ? parsed.checklists : {},
    devicesOnline: parsed.devicesOnline && typeof parsed.devicesOnline === 'object' ? parsed.devicesOnline : {},
    dailyMeta: mergedMeta,
    preRunLogs: parsed.preRunLogs && typeof parsed.preRunLogs === 'object' ? parsed.preRunLogs : {},
  };
}

function writeStoredState(state: MainRunState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(MAIN_RUN_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota / private-browsing storage errors.
  }
}

/** Apply any persisted time shifts onto the static PLANNED_EVENTS list. */
export function applyShiftedTimes(
  events: PlannedEvent[],
  shiftedTimes: Record<string, ShiftedEventTimes>,
): PlannedEvent[] {
  return events.map((ev) => {
    const shift = shiftedTimes[ev.id];
    return shift ? { ...ev, ...shift } : ev;
  });
}

export interface MainRunStore {
  state: MainRunState;
  events: PlannedEvent[];
  canUndo: boolean;
  undo: () => void;
  recordTimestamp: (eventId: string, field: TimestampField, hms?: string) => void;
  updateEventNote: (eventId: string, notes: string) => void;
  updateEventFlags: (
    eventId: string,
    patch: Partial<Pick<EventRecord, 'e4TwoPerson5s' | 'e4UsbVerified'>>,
  ) => void;
  shiftEventTimes: (date: string, eventId: string, deltaMin: number) => void;
  toggleChecklist: (date: string, itemId: string) => void;
  toggleDeviceOnline: (date: string, device: string) => void;
  updateDailyMeta: (date: string, patch: Partial<DailyMeta>) => void;
  addPreRunLog: (date: string, entry: { time: string; text: string }) => void;
  deletePreRunLog: (date: string, id: string) => void;
  resetStore: () => void;
  importJson: (json: string) => void;
  exportJson: () => string;
}

function syncEnabled(): boolean {
  return !PREVIEW && !getConfigError();
}

const EVENT_BY_ID = new Map(PLANNED_EVENTS.map((e) => [e.id, e]));
const EVENT_BY_KEY = new Map(PLANNED_EVENTS.map((e) => [`${e.date}:${e.seq}`, e]));

function syncEventUpdate(eventId: string, patch: Record<string, unknown>): void {
  if (!syncEnabled()) return;
  const ev = EVENT_BY_ID.get(eventId);
  if (!ev) return;
  void supabase()
    .from('main_run_events')
    .update(patch)
    .eq('run_date', ev.date)
    .eq('seq', ev.seq)
    .then(({ error }) => {
      if (error) console.warn('main_run_events sync failed:', error.message);
    });
}

function syncDailyUpdate(date: string, patch: Record<string, unknown>): void {
  if (!syncEnabled()) return;
  void supabase()
    .from('main_run_daily_checks')
    .update(patch)
    .eq('run_date', date)
    .then(({ error }) => {
      if (error) console.warn('main_run_daily_checks sync failed:', error.message);
    });
}

export function useMainRunStore(): MainRunStore {
  const [state, setState] = useState<MainRunState>(() => readStoredState());

  useEffect(() => {
    writeStoredState(state);
  }, [state]);

  useEffect(() => {
    if (!syncEnabled()) return;
    let active = true;
    void (async () => {
      try {
        const sb = supabase();
        const [{ data: evRows }, { data: dayRows }] = await Promise.all([
          sb.from('main_run_events').select('*'),
          sb.from('main_run_daily_checks').select('*'),
        ]);
        if (!active) return;
        setState((prev) => {
          const nextRecords: Record<string, EventRecord> = {};
          const nextShifted: Record<string, ShiftedEventTimes> = {};
          for (const r of evRows ?? []) {
            const ev = EVENT_BY_KEY.get(`${r.run_date}:${r.seq}`);
            if (!ev) continue;
            nextRecords[ev.id] = {
              actualBaseline: r.actual_baseline ?? undefined,
              actualAction: r.actual_action ?? undefined,
              actualBackOn: r.actual_back_on ?? undefined,
              actualReplug: r.actual_replug ?? undefined,
              actualRecoveryEnd: r.actual_recovery_end ?? undefined,
              e4TwoPerson5s: r.e4_two_person_ok ?? false,
              e4UsbVerified: Boolean(r.e4_eth1_ok && r.e4_ping_ok),
              notes: r.notes ?? undefined,
            };
            const pb = String(r.planned_baseline ?? '').slice(0, 5);
            const pa = String(r.planned_action ?? '').slice(0, 5);
            const pbo = String(r.planned_back_on ?? '').slice(0, 5);
            const pr = r.planned_replug ? String(r.planned_replug).slice(0, 5) : null;
            const pre = String(r.planned_recovery_end ?? '').slice(0, 5);
            if (pb && (pb !== ev.baseline || pa !== ev.action || pbo !== ev.backOn || pr !== ev.replug || pre !== ev.recoveryEnd)) {
              nextShifted[ev.id] = { baseline: pb, action: pa, backOn: pbo, replug: pr, recoveryEnd: pre };
            }
          }
          const nextChecklists = { ...prev.checklists };
          const nextDevices = { ...prev.devicesOnline };
          const nextMeta = { ...prev.dailyMeta };
          const nextPreRun = { ...prev.preRunLogs };
          for (const d of dayRows ?? []) {
            const date = String(d.run_date);
            if (d.checklist && typeof d.checklist === 'object') nextChecklists[date] = d.checklist as Record<string, boolean>;
            if (d.devices_online && typeof d.devices_online === 'object') nextDevices[date] = d.devices_online as Record<string, boolean>;
            if (Array.isArray(d.pre_run_logs)) nextPreRun[date] = d.pre_run_logs as PreRunLogEntry[];
            nextMeta[date] = {
              ...(nextMeta[date] ?? createInitialMainRunState().dailyMeta[MAIN_RUN_DAYS[0].date]),
              captureFile: d.capture_file ?? nextMeta[date]?.captureFile ?? '',
              captureStart: d.capture_started_at ?? '',
              captureStop: d.capture_stopped_at ?? '',
              droppedPackets: d.dropped_packets !== null && d.dropped_packets !== undefined ? String(d.dropped_packets) : '',
              labDrivePath: d.lab_drive_backup ?? '',
              chronycOffset: d.pi_chronyc_offset ?? '',
              w32tmOffset: d.monitor_w32tm_offset ?? '',
            };
          }
          return {
            records: nextRecords,
            shiftedTimes: nextShifted,
            checklists: nextChecklists,
            devicesOnline: nextDevices,
            dailyMeta: nextMeta,
            preRunLogs: nextPreRun,
          };
        });
      } catch {
        // Keep localStorage state if offline.
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const events = useMemo(
    () => applyShiftedTimes(PLANNED_EVENTS, state.shiftedTimes),
    [state.shiftedTimes],
  );

  const TIMESTAMP_COL: Record<TimestampField, string> = {
    actualBaseline: 'actual_baseline',
    actualAction: 'actual_action',
    actualBackOn: 'actual_back_on',
    actualReplug: 'actual_replug',
    actualRecoveryEnd: 'actual_recovery_end',
  };

  const [undoStack, setUndoStack] = useState<Array<{
    records: Record<string, EventRecord>;
    shiftedTimes: Record<string, ShiftedEventTimes>;
    touchedIds: string[];
  }>>([]);
  const stateRef = useRef(state);
  stateRef.current = state;

  const pushUndo = useCallback((touchedIds: string[]) => {
    const snap = stateRef.current;
    setUndoStack((s) => [
      ...s.slice(-19),
      { records: snap.records, shiftedTimes: snap.shiftedTimes, touchedIds },
    ]);
  }, []);

  const undo = useCallback(() => {
    setUndoStack((s) => {
      if (s.length === 0) return s;
      const last = s[s.length - 1];
      for (const id of last.touchedIds) {
        const rec = last.records[id];
        const ev = EVENT_BY_ID.get(id);
        const shift = last.shiftedTimes[id];
        const planned = shift ?? (ev ? { baseline: ev.baseline, action: ev.action, backOn: ev.backOn, replug: ev.replug, recoveryEnd: ev.recoveryEnd } : null);
        syncEventUpdate(id, {
          actual_baseline: rec?.actualBaseline || null,
          actual_action: rec?.actualAction || null,
          actual_back_on: rec?.actualBackOn || null,
          actual_replug: rec?.actualReplug || null,
          actual_recovery_end: rec?.actualRecoveryEnd || null,
          e4_two_person_ok: Boolean(rec?.e4TwoPerson5s),
          e4_eth1_ok: Boolean(rec?.e4UsbVerified),
          e4_ping_ok: Boolean(rec?.e4UsbVerified),
          notes: rec?.notes || null,
          ...(planned ? {
            planned_baseline: planned.baseline,
            planned_action: planned.action,
            planned_back_on: planned.backOn,
            planned_replug: planned.replug,
            planned_recovery_end: planned.recoveryEnd,
          } : {}),
        });
      }
      setState((prev) => ({
        ...prev,
        records: last.records,
        shiftedTimes: last.shiftedTimes,
      }));
      return s.slice(0, -1);
    });
  }, []);

  const recordTimestamp = useCallback((eventId: string, field: TimestampField, hms?: string) => {
    const value = hms !== undefined ? hms : nowHmsInIst();
    pushUndo([eventId]);
    syncEventUpdate(eventId, { [TIMESTAMP_COL[field]]: value || null });
    setState((prev) => ({
      ...prev,
      records: {
        ...prev.records,
        [eventId]: {
          ...prev.records[eventId],
          [field]: value || undefined,
        },
      },
    }));
  }, [pushUndo]);

  const updateEventNote = useCallback((eventId: string, notes: string) => {
    pushUndo([eventId]);
    syncEventUpdate(eventId, { notes: notes || null });
    setState((prev) => ({
      ...prev,
      records: {
        ...prev.records,
        [eventId]: {
          ...prev.records[eventId],
          notes,
        },
      },
    }));
  }, [pushUndo]);

  const updateEventFlags = useCallback(
    (eventId: string, patch: Partial<Pick<EventRecord, 'e4TwoPerson5s' | 'e4UsbVerified'>>) => {
      pushUndo([eventId]);
      const dbPatch: Record<string, unknown> = {};
      if (patch.e4TwoPerson5s !== undefined) dbPatch.e4_two_person_ok = patch.e4TwoPerson5s;
      if (patch.e4UsbVerified !== undefined) {
        dbPatch.e4_eth1_ok = patch.e4UsbVerified;
        dbPatch.e4_ping_ok = patch.e4UsbVerified;
      }
      if (Object.keys(dbPatch).length > 0) syncEventUpdate(eventId, dbPatch);
      setState((prev) => ({
        ...prev,
        records: {
          ...prev.records,
          [eventId]: {
            ...prev.records[eventId],
            ...patch,
          },
        },
      }));
    },
    [pushUndo],
  );

  const shiftEventTimes = useCallback((date: string, eventId: string, deltaMin: number) => {
    if (!Number.isFinite(deltaMin) || deltaMin === 0) return;
    const currentDayEvents = applyShiftedTimes(
      PLANNED_EVENTS.filter((e) => e.date === date),
      stateRef.current.shiftedTimes,
    );
    const fromIndex = currentDayEvents.findIndex((e) => e.id === eventId);
    if (fromIndex === -1) return;
    const touchedIds = currentDayEvents.slice(fromIndex).map((e) => e.id);
    pushUndo(touchedIds);
    setState((prev) => {
      const dayEvents = applyShiftedTimes(
        PLANNED_EVENTS.filter((e) => e.date === date),
        prev.shiftedTimes,
      );
      const idx = dayEvents.findIndex((e) => e.id === eventId);
      if (idx === -1) return prev;
      const shifted = shiftDaySchedule(dayEvents, idx, deltaMin);
      const nextShiftedTimes = { ...prev.shiftedTimes };
      for (let i = idx; i < shifted.length; i++) {
        const ev = shifted[i];
        nextShiftedTimes[ev.id] = {
          baseline: ev.baseline,
          action: ev.action,
          backOn: ev.backOn,
          replug: ev.replug,
          recoveryEnd: ev.recoveryEnd,
        };
        syncEventUpdate(ev.id, {
          planned_baseline: ev.baseline,
          planned_action: ev.action,
          planned_back_on: ev.backOn,
          planned_replug: ev.replug,
          planned_recovery_end: ev.recoveryEnd,
        });
      }
      return { ...prev, shiftedTimes: nextShiftedTimes };
    });
  }, [pushUndo]);

  const toggleChecklist = useCallback((date: string, itemId: string) => {
    setState((prev) => {
      const dayChecklist = prev.checklists[date] ?? {};
      const next = { ...dayChecklist, [itemId]: !dayChecklist[itemId] };
      syncDailyUpdate(date, { checklist: next });
      return {
        ...prev,
        checklists: {
          ...prev.checklists,
          [date]: next,
        },
      };
    });
  }, []);

  const toggleDeviceOnline = useCallback((date: string, device: string) => {
    setState((prev) => {
      const dayDevices = prev.devicesOnline[date] ?? {};
      const next = { ...dayDevices, [device]: !dayDevices[device] };
      syncDailyUpdate(date, { devices_online: next });
      return {
        ...prev,
        devicesOnline: {
          ...prev.devicesOnline,
          [date]: next,
        },
      };
    });
  }, []);

  const updateDailyMeta = useCallback((date: string, patch: Partial<DailyMeta>) => {
    const dbPatch: Record<string, unknown> = {};
    if (patch.captureFile !== undefined) dbPatch.capture_file = patch.captureFile;
    if (patch.captureStart !== undefined) dbPatch.capture_started_at = patch.captureStart || null;
    if (patch.captureStop !== undefined) dbPatch.capture_stopped_at = patch.captureStop || null;
    if (patch.droppedPackets !== undefined) {
      const n = Number(patch.droppedPackets);
      dbPatch.dropped_packets = patch.droppedPackets !== '' && Number.isFinite(n) ? n : null;
    }
    if (patch.labDrivePath !== undefined) dbPatch.lab_drive_backup = patch.labDrivePath || null;
    if (patch.chronycOffset !== undefined) dbPatch.pi_chronyc_offset = patch.chronycOffset || null;
    if (patch.w32tmOffset !== undefined) dbPatch.monitor_w32tm_offset = patch.w32tmOffset || null;
    if (Object.keys(dbPatch).length > 0) syncDailyUpdate(date, dbPatch);
    setState((prev) => ({
      ...prev,
      dailyMeta: {
        ...prev.dailyMeta,
        [date]: {
          ...prev.dailyMeta[date],
          ...patch,
        },
      },
    }));
  }, []);

  const addPreRunLog = useCallback((date: string, entry: { time: string; text: string }) => {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setState((prev) => {
      const existing = prev.preRunLogs[date] ?? [];
      const next = [...existing, { id, time: entry.time, text: entry.text }];
      syncDailyUpdate(date, { pre_run_logs: next });
      return {
        ...prev,
        preRunLogs: {
          ...prev.preRunLogs,
          [date]: next,
        },
      };
    });
  }, []);

  const deletePreRunLog = useCallback((date: string, id: string) => {
    setState((prev) => {
      const existing = prev.preRunLogs[date] ?? [];
      const next = existing.filter((item) => item.id !== id);
      syncDailyUpdate(date, { pre_run_logs: next });
      return {
        ...prev,
        preRunLogs: {
          ...prev.preRunLogs,
          [date]: next,
        },
      };
    });
  }, []);

  const resetStore = useCallback(() => {
    setState(createInitialMainRunState());
  }, []);

  const importJson = useCallback((json: string) => {
    const parsed = JSON.parse(json) as Partial<MainRunState>;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid main run JSON payload');
    }
    setState(mergeState(createInitialMainRunState(), parsed));
  }, []);

  const exportJson = useCallback(() => JSON.stringify(state, null, 2), [state]);

  return {
    state,
    events,
    canUndo: undoStack.length > 0,
    undo,
    recordTimestamp,
    updateEventNote,
    updateEventFlags,
    shiftEventTimes,
    toggleChecklist,
    toggleDeviceOnline,
    updateDailyMeta,
    addPreRunLog,
    deletePreRunLog,
    resetStore,
    importJson,
    exportJson,
  };
}
