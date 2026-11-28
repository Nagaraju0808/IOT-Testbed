// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseCsv } from '@/utils/csv';
import {
  BATTERY_SENSOR_TEST,
  EVENT_SPECS,
  MAIN_RUN_DAYS,
  MORNING_CHECKLIST_ITEMS,
  PLANNED_EVENTS,
  VISIBLE_DEVICES_8,
} from '@/features/main-run/data';
import {
  computeProgress,
  formatCountdown,
  formatRunSheetCsv,
  getEventPhase,
  shiftDaySchedule,
  type EventRecord,
} from '@/features/main-run/logic';
import { MAIN_RUN_STORAGE_KEY, useMainRunStore } from '@/features/main-run/storage';

describe('main-run reference data', () => {
  it('defines all 4 event specs with exact durations', () => {
    expect(EVENT_SPECS.E1.totalMin).toBe(37);
    expect(EVENT_SPECS.E2.totalMin).toBe(37);
    expect(EVENT_SPECS.E3.totalMin).toBe(37);
    expect(EVENT_SPECS.E4.totalMin).toBe(39);
    expect(EVENT_SPECS.E4.replugWaitMin).toBe(2);
    expect(EVENT_SPECS.E1.replugWaitMin).toBe(0);
  });

  it('defines 5 main-run days including the idle day', () => {
    expect(MAIN_RUN_DAYS).toHaveLength(5);
    expect(MAIN_RUN_DAYS.map((d) => d.date)).toEqual([
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
    expect(MAIN_RUN_DAYS.filter((d) => d.isIdle).map((d) => d.date)).toEqual(['2026-12-02']);
  });

  it('has exactly 40 planned events: 10 each of E1, E2, E3, E4', () => {
    expect(PLANNED_EVENTS).toHaveLength(40);
    for (const type of ['E1', 'E2', 'E3', 'E4'] as const) {
      expect(PLANNED_EVENTS.filter((e) => e.type === type)).toHaveLength(10);
    }
    expect(PLANNED_EVENTS.filter((e) => e.date === '2026-11-28')).toHaveLength(5);
    expect(PLANNED_EVENTS.filter((e) => e.date === '2026-11-29')).toHaveLength(9);
    expect(PLANNED_EVENTS.filter((e) => e.date === '2026-11-30')).toHaveLength(13);
    expect(PLANNED_EVENTS.filter((e) => e.date === '2026-12-01')).toHaveLength(13);
    expect(PLANNED_EVENTS.filter((e) => e.date === '2026-12-02')).toHaveLength(0);

    for (const ev of PLANNED_EVENTS) {
      if (ev.type === 'E4') {
        expect(ev.replug).not.toBeNull();
      } else {
        expect(ev.replug).toBeNull();
      }
    }
  });

  it('includes the 8 visible devices, 7 checklist items, and battery sensor test reference', () => {
    expect(VISIBLE_DEVICES_8).toHaveLength(8);
    expect(MORNING_CHECKLIST_ITEMS).toHaveLength(7);
    expect(BATTERY_SENSOR_TEST.captureFile).toBe('sensor_test_20261128.pcapng');
    expect(BATTERY_SENSOR_TEST.packets).toBe(6047);
    expect(BATTERY_SENSOR_TEST.dropped).toBe(0);
    expect(BATTERY_SENSOR_TEST.sensors.map((s) => s.code)).toEqual([
      'DOOR1',
      'DOOR2',
      'SMOKE1',
      'SMOKE2',
    ]);
  });
});

describe('main-run phase & scheduling logic', () => {
  const e2Event = PLANNED_EVENTS[0]; // Sat seq 1, E2: 20:20 / 20:30 / 20:32 / null / 20:57
  const e4Event = PLANNED_EVENTS[2]; // Sat seq 3, E4: 21:42 / 21:52 / 21:54 / 21:56 / 22:21

  it('computes phases for E2 without replug_wait', () => {
    expect(getEventPhase(e2Event, undefined, '20:15:00')).toMatchObject({
      phase: 'pending',
      remainingSec: 300,
    });
    expect(getEventPhase(e2Event, { actualBaseline: '19:50:00' }, '19:55:30')).toMatchObject({
      phase: 'baseline',
      remainingSec: 270,
    });
    expect(getEventPhase(e2Event, { actualBaseline: '19:50:00' }, '20:00:05')).toMatchObject({
      phase: 'action_due',
      remainingSec: 0,
    });
    expect(
      getEventPhase(e2Event, { actualBaseline: '19:50:00', actualAction: '20:00:10' }, '20:01:00'),
    ).toMatchObject({
      phase: 'outage',
      remainingSec: 70,
    });
    expect(
      getEventPhase(
        e2Event,
        { actualBaseline: '19:50:00', actualAction: '20:00:10', actualBackOn: '20:02:10' },
        '20:10:10',
      ),
    ).toMatchObject({
      phase: 'recovery',
      remainingSec: 17 * 60,
    });
    expect(
      getEventPhase(e2Event, { actualRecoveryEnd: '20:27:10' }, '20:30:00'),
    ).toMatchObject({
      phase: 'completed',
      remainingSec: 0,
    });
  });

  it('inserts replug_wait phase for E4 between actualBackOn and actualReplug', () => {
    const rec: EventRecord = {
      actualBaseline: '21:12:00',
      actualAction: '21:22:00',
      actualBackOn: '21:24:00',
    };
    expect(getEventPhase(e4Event, rec, '21:25:15')).toMatchObject({
      phase: 'replug_wait',
      remainingSec: 45,
      nextStepLabel: 'Record E4 Replug',
    });

    const withReplug: EventRecord = { ...rec, actualReplug: '21:26:05' };
    expect(getEventPhase(e4Event, withReplug, '21:31:05')).toMatchObject({
      phase: 'recovery',
      remainingSec: 20 * 60,
    });
  });

  it('formats countdowns cleanly', () => {
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(75)).toBe('01:15');
    expect(formatCountdown(3661)).toBe('01:01:01');
  });

  it('shifts day schedule from fromIndex while preserving earlier events and order', () => {
    const day1 = PLANNED_EVENTS.filter((e) => e.date === '2026-11-28');
    const shifted = shiftDaySchedule(day1, 2, 10);
    expect(shifted).toHaveLength(5);
    expect(shifted[0]).toEqual(day1[0]);
    expect(shifted[1]).toEqual(day1[1]);
    expect(shifted[2]).toMatchObject({
      id: day1[2].id,
      baseline: '21:52',
      action: '22:02',
      backOn: '22:04',
      replug: '22:06',
      recoveryEnd: '22:31',
    });
    expect(shifted[3]).toMatchObject({
      baseline: '22:34',
      replug: null,
      recoveryEnd: '23:11',
    });
  });

  it('computes overall, per-type, and per-day progress', () => {
    const records: Record<string, EventRecord> = {
      '2026-11-28-1': { actualRecoveryEnd: '20:27:00' }, // E2
      '2026-11-28-3': { actualRecoveryEnd: '21:51:00' }, // E4
    };
    const progress = computeProgress(PLANNED_EVENTS, records);
    expect(progress.total).toBe(40);
    expect(progress.completed).toBe(2);
    expect(progress.byType.E1).toEqual({ planned: 10, completed: 0 });
    expect(progress.byType.E2).toEqual({ planned: 10, completed: 1 });
    expect(progress.byType.E3).toEqual({ planned: 10, completed: 0 });
    expect(progress.byType.E4).toEqual({ planned: 10, completed: 1 });
    expect(progress.byDay[0]).toMatchObject({
      date: '2026-11-28',
      planned: 5,
      completed: 2,
      isIdle: false,
    });
    expect(progress.byDay[4]).toMatchObject({
      date: '2026-12-02',
      planned: 0,
      completed: 0,
      isIdle: true,
    });
  });

  it('formats the run sheet CSV with exact headers and round-trips through parseCsv', () => {
    const records: Record<string, EventRecord> = {
      '2026-11-28-1': {
        actualBaseline: '19:50:02',
        actualAction: '20:00:05',
        actualBackOn: '20:02:06',
        actualRecoveryEnd: '20:27:10',
        notes: 'Clean reboot, all 8 back',
      },
    };
    const csv = formatRunSheetCsv(PLANNED_EVENTS, records);
    const rows = parseCsv(csv);
    expect(rows[0]).toEqual([
      'Date',
      '#',
      'Event',
      'Baseline starts',
      'Action',
      'Back on',
      'Replug (E4)',
      'Recovery ends',
      'Actual baseline',
      'Actual action',
      'Actual back on',
      'Actual replug',
      'Actual recovery ends',
      'Notes',
    ]);
    expect(rows).toHaveLength(41);
    expect(rows[1]).toEqual([
      '2026-11-28',
      '1',
      'E2 router reboot',
      '20:20',
      '20:30',
      '20:32',
      '',
      '20:57',
      '19:50:02',
      '20:00:05',
      '20:02:06',
      '',
      '20:27:10',
      'Clean reboot, all 8 back',
    ]);
  });
});

describe('useMainRunStore', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, String(v));
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => {
          store.clear();
        },
      },
    });
  });

  it('persists timestamps, notes, shifts, checklists, devices, dailyMeta, preRunLogs, and supports import/reset', () => {
    const { result } = renderHook(() => useMainRunStore());

    act(() => {
      result.current.recordTimestamp('2026-11-28-1', 'actualBaseline', '19:50:01');
      result.current.updateEventNote('2026-11-28-1', 'Nominal');
      result.current.shiftEventTimes('2026-11-28', '2026-11-28-2', 5);
      result.current.toggleChecklist('2026-11-28', 'board-a-lamp');
      result.current.toggleDeviceOnline('2026-11-28', 'ESP32-01');
      result.current.updateDailyMeta('2026-11-28', { chronycOffset: '+0.000123s' });
      result.current.addPreRunLog('2026-11-28', { time: '16:10:00', text: 'Started dumpcap' });
    });

    expect(result.current.state.records['2026-11-28-1']).toMatchObject({
      actualBaseline: '19:50:01',
      notes: 'Nominal',
    });
    expect(result.current.events.find((e) => e.id === '2026-11-28-2')?.baseline).toBe('21:03');
    expect(result.current.state.checklists['2026-11-28']['board-a-lamp']).toBe(true);
    expect(result.current.state.devicesOnline['2026-11-28']['ESP32-01']).toBe(true);
    expect(result.current.state.dailyMeta['2026-11-28'].chronycOffset).toBe('+0.000123s');
    expect(result.current.state.preRunLogs['2026-11-28']).toHaveLength(1);

    const logId = result.current.state.preRunLogs['2026-11-28'][0].id;
    act(() => {
      result.current.deletePreRunLog('2026-11-28', logId);
    });
    expect(result.current.state.preRunLogs['2026-11-28']).toHaveLength(0);

    const exported = result.current.exportJson();
    expect(window.localStorage.getItem(MAIN_RUN_STORAGE_KEY)).not.toBeNull();

    act(() => {
      result.current.resetStore();
    });
    expect(result.current.state.records).toEqual({});

    act(() => {
      result.current.importJson(exported);
    });
    expect(result.current.state.records['2026-11-28-1'].actualBaseline).toBe('19:50:01');
  });
});
