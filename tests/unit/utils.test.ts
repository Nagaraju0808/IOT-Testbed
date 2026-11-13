import { describe, expect, it } from 'vitest';
import { csvCell, parseCsv, toCsv } from '@/utils/csv';
import { formatDuration, hoursBetween, isoToLocalInput, localInputToIso, todayInTz } from '@/utils/time';
import { checkPublicKey, ConfigError } from '@/lib/env';
import { ACTIONS, ALEXA_QUERIES, alexaQueriesIn, nextAlexaQueries, SCHEDULE_SEED, weekdayIndex } from '@/features/sheets/data';
import { parseCorrectionSummary, startFromFilename } from '@/features/sheets/captures';
import { scheduledEventValues } from '@/features/sheets/logging';
import { dayTypeOf, nextSlot, runDay, runProgress, scheduleFor, slotsFor } from '@/features/sheets/today';
import { checksDone, nearestScheduleRow, sheetDate } from '@/features/sheets/defs';
import { basicErrors, fromFormValue } from '@/features/resources/formValues';
import type { ActivitySchedule, ChecklistEntry, RunLogEntry } from '@/types/db';

describe('CSV download', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(0)).toBe('0');
  });

  it('neutralises spreadsheet formulas but keeps real numbers', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('-2.5')).toBe('-2.5');
  });

  it('round-trips through a parser', () => {
    const rows = [{ a: 'x,y', b: 'he said "ok"\nthen left' }];
    const csv = toCsv(rows, [
      { header: 'a', value: (r) => r.a },
      { header: 'b', value: (r) => r.b },
    ]);
    expect(parseCsv(csv)).toEqual([['a', 'b'], ['x,y', 'he said "ok"\nthen left']]);
  });
});

describe('time helpers', () => {
  it('converts wall-clock time in the team timezone to UTC and back', () => {
    expect(localInputToIso('2026-10-20T14:30', 'Asia/Kolkata')).toBe('2026-10-20T09:00:00.000Z');
    expect(isoToLocalInput('2026-10-20T09:00:00Z', 'Asia/Kolkata')).toBe('2026-10-20T14:30');
    expect(todayInTz('Asia/Kolkata', new Date('2026-10-19T20:00:00Z'))).toBe('2026-10-20');
  });
  it('formats hours and durations', () => {
    expect(hoursBetween('22:00', '01:30')).toBe(3.5);
    expect(formatDuration(5400)).toBe('1h 30m');
  });
});

/** The weekday / Saturday pattern laid out as a dated schedule for 13-30 Nov (Sundays empty). */
const DATES = Array.from({ length: 18 }, (_, i) => `2026-11-${String(13 + i).padStart(2, '0')}`);
const SCHEDULE: ActivitySchedule[] = DATES.flatMap((date) =>
  SCHEDULE_SEED.filter(([day]) => day === dayTypeOf(date)).map(([day_type, time, activity_key, description, devices, method], i) => ({
    id: `${date}-${i}`, code: `SCH-${date}-${i}`, created_at: '', created_by: null, updated_at: '', updated_by: null, deleted_at: null, deleted_by: null, delete_reason: null,
    day_type, run_date: date, planned_time: `${time}:00`, activity_key, description, device_codes: devices.split(','), method: method as ActivitySchedule['method'],
    notes: null, sort_order: i, active: true, effective_from: date,
  })),
);

let n = 0;
function row(date: string, s: ActivitySchedule, time: string, extra: Partial<RunLogEntry> = {}): RunLogEntry {
  n += 1;
  return {
    id: `r${n}`, code: `E${n}`, created_at: '', created_by: null, updated_at: '', updated_by: null, deleted_at: null, deleted_by: null, delete_reason: null,
    event_date: date, start_time: time, end_time: null, device_code: s.device_codes[0], device_codes: s.device_codes, device_name: '', action: s.description,
    method: null, scripted: true, alexa_query_no: null, operator_id: 'u1', schedule_id: s.id, activity_key: s.activity_key, notes: null, ...extra,
  };
}
/** The schedule row at `time` on a weekday (Mon 16 Nov) or a Saturday (21 Nov). */
const at = (day: 'weekday' | 'saturday', time: string, date = day === 'weekday' ? '2026-11-16' : '2026-11-21') =>
  SCHEDULE.find((s) => s.run_date === date && s.planned_time.startsWith(time))!;

describe('sheet reference data', () => {
  it('matches the spreadsheet lists', () => {
    expect(ACTIONS).toContain('Music play (app)');
    expect(ACTIONS).toContain('Device reacted on its own');
    expect(ALEXA_QUERIES).toHaveLength(14);
    expect(SCHEDULE_SEED.filter((r) => r[0] === 'weekday')).toHaveLength(32);
    expect(SCHEDULE_SEED.filter((r) => r[0] === 'saturday')).toHaveLength(4);
  });

  it('continues the Alexa list after the last logged query and wraps after #12', () => {
    expect(nextAlexaQueries(null)).toEqual([1, 2]);
    expect(nextAlexaQueries(4)).toEqual([5, 6]);
    expect(nextAlexaQueries(11)).toEqual([12, 1]);
    expect(nextAlexaQueries(12)).toEqual([1, 2]);
  });

  it('counts checks done, ignoring the Yes/No item', () => {
    const c = { capture_running: 'done', drops_zero: 'done', chrony_am: 'issue', chrony_pm: null, stripchart_saved: 'not_done',
      dnsmasq_saved: 'done', unknown_device: 'yes', telemetry_ok: 'done', backup_copied: null, monitor_wifi_off: 'done' } as unknown as ChecklistEntry;
    expect(checksDone(c)).toBe(5);
  });

  it('uses the sheet date format', () => {
    expect(sheetDate('2026-10-20')).toBe('20-10-2026');
  });
});

describe('schedule for a day', () => {
  it('picks the day type and the rows in force', () => {
    expect(weekdayIndex('2026-11-18')).toBe(2); // Wednesday
    expect(dayTypeOf('2026-11-18')).toBe('weekday');
    expect(dayTypeOf('2026-11-21')).toBe('saturday');
    expect(dayTypeOf('2026-11-22')).toBe('sunday');
    expect(scheduleFor('2026-11-18', SCHEDULE)).toHaveLength(32);
    expect(scheduleFor('2026-11-21', SCHEDULE).map((s) => s.planned_time.slice(0, 5))).toEqual(['10:00', '10:45', '11:15', '12:15']);
    expect(scheduleFor('2026-11-22', SCHEDULE)).toEqual([]);
  });

  it('skips inactive and removed rows', () => {
    const off = { ...at('saturday', '12:15'), active: false };
    const gone = { ...at('saturday', '10:00'), deleted_at: '2026-11-20T10:00:00Z' };
    const rows = [...SCHEDULE.filter((s) => s.id !== off.id && s.id !== gone.id), off, gone];
    expect(scheduleFor('2026-11-21', rows).map((s) => s.planned_time.slice(0, 5))).toEqual(['10:45', '11:15']);
  });

  it('marks logged, missed after 15 minutes, due and the next activity', () => {
    const d = '2026-11-16';
    const runLog = [row(d, at('weekday', '09:00'), '09:00:12'), row(d, at('weekday', '09:45'), '09:46:02')];
    const slots = slotsFor(d, SCHEDULE, runLog, '10:01:00');
    const state = (t: string) => slots.find((s) => s.time === t)!.state;
    expect(state('09:00')).toBe('logged');
    expect(state('09:15')).toBe('missed'); // 46 min late, no row
    expect(state('09:30')).toBe('missed'); // 31 min
    expect(state('09:45')).toBe('partial'); // ALEXA: 1 of 2 rows (counted as missed on Progress)
    expect(slotsFor(d, SCHEDULE, runLog, '09:55:00').find((s) => s.time === '09:45')!.state).toBe('partial');
    expect(state('10:00')).toBe('due');
    expect(state('10:15')).toBe('later');
    expect(nextSlot(slots, '10:01:00')?.time).toBe('10:00');
    expect(slotsFor(d, SCHEDULE, runLog, '09:30:00').find((s) => s.time === '09:15')!.state).toBe('due'); // exactly 15 min: not yet missed
  });

  it('uses only the rows dated for the day', () => {
    expect(scheduleFor('2026-11-12', SCHEDULE)).toEqual([]); // before the schedule
    expect(scheduleFor('2026-11-16', SCHEDULE).every((s) => s.run_date === '2026-11-16')).toBe(true);
  });

  it('reads the two Alexa queries a schedule row names', () => {
    expect(alexaQueriesIn('Alexa, 2 queries: "What\'s the time?" then "What\'s the weather in Warangal?"')).toEqual([1, 2]);
    expect(alexaQueriesIn('Alexa, 2 queries: "Play the news (stop after ~1 min)" then "Stop"')).toEqual([5, 6]);
    expect(alexaQueriesIn('Alexa, 2 queries: "What\'s the temperature outside?" then "Who wrote the Ramayana?"')).toEqual([13, 14]);
    expect(alexaQueriesIn('2 Alexa voice queries')).toEqual([]);
  });

  it('logs a plug slot as one row per plug and an Alexa slot with its named queries', () => {
    const plug = at('weekday', '09:15');
    const o = { date: '2026-11-16', time: '09:15:07', operator: 'u1', lastQuery: null };
    expect(scheduledEventValues(plug, o).device_codes).toEqual(['TAPO']);
    expect(scheduledEventValues(plug, { ...o, index: 1 }).device_codes).toEqual(['WIPRO']);
    const alexa = { ...at('weekday', '09:45'), description: 'Alexa, 2 queries: "Tell me a joke" then "What\'s 25 times 4?"' };
    expect(scheduledEventValues(alexa, o).alexa_query_no).toBe(7);
    expect(scheduledEventValues(alexa, { ...o, index: 1 }).alexa_query_no).toBe(8);
  });

  it('finds the schedule row of an event added on the Run log page', () => {
    const id = (t: string) => at('weekday', t).id;
    expect(nearestScheduleRow(SCHEDULE, '2026-11-16', '09:16:40')).toBe(id('09:15'));
    expect(nearestScheduleRow(SCHEDULE, '2026-11-16', '09:24:00')).toBe(id('09:30')); // closer to 09:30 than 09:15
    expect(nearestScheduleRow(SCHEDULE, '2026-11-16', '20:10:00')).toBeNull(); // evening: nothing within an hour
    expect(nearestScheduleRow(SCHEDULE, '2026-11-22', '10:00:00')).toBeNull(); // Sunday
  });

  it('pre-fills a Log it row from the schedule', () => {
    const v = scheduledEventValues(at('weekday', '09:15'), { date: '2026-11-16', time: '09:15:07', operator: 'u1', lastQuery: 4 });
    expect(v).toMatchObject({ event_date: '2026-11-16', start_time: '09:15:07', device_codes: ['TAPO'], method: 'App (mobile data)', scripted: true, operator_id: 'u1', alexa_query_no: null });
    expect(scheduledEventValues(at('weekday', '09:45'), { date: '2026-11-16', time: '09:45:00', operator: 'u1', lastQuery: 4 }).alexa_query_no).toBe(5);
    const smoke = scheduledEventValues(at('weekday', '11:00'), { date: '2026-11-18', time: '11:02:00', operator: 'u1', lastQuery: null, smokeTest: true });
    expect(smoke).toMatchObject({ device_codes: ['SMOKE1', 'SMOKE2'], activity_key: 'SMOKE_TEST' });
  });
});

describe('14-day run progress', () => {
  const run = { start: '2026-11-16T09:00', days: 14, target: 30 };

  it('numbers the days of the run', () => {
    expect(runDay(run, '2026-11-16')).toBe(1);
    expect(runDay(run, '2026-11-29')).toBe(14);
    expect(runDay(run, '2026-11-30')).toBeNull();
    expect(runDay({ ...run, start: null }, '2026-11-16')).toBeNull();
  });

  it('counts planned, logged and missed per day and per activity type', () => {
    const d1 = '2026-11-16';
    const runLog = [
      row(d1, at('weekday', '09:00'), '09:00:12'),
      row(d1, at('weekday', '09:15'), '09:15:30'),
      row(d1, at('weekday', '09:45'), '09:45:10', { alexa_query_no: 1 }),
      row(d1, at('weekday', '09:45'), '09:45:40', { alexa_query_no: 2 }),
      row(d1, at('weekday', '09:00'), '13:52:41', { scripted: false, schedule_id: null, activity_key: null, notes: 'reboot' }),
    ];
    const { days, activities } = runProgress(run, SCHEDULE, runLog, '2026-11-17', '08:00:00');
    expect(days).toHaveLength(14);
    expect(days[0]).toMatchObject({ day: 1, planned: 32, logged: 2, missed: 30, unscripted: 1 }); // PLUG: 1 of 2 plugs = not complete
    expect(days[1]).toMatchObject({ planned: 32, logged: 0, missed: 0, open: 32 });
    const by = (k: string) => activities.find((a) => a.key === k)!;
    // 10 weekdays x 5 PLUG slots + 2 Saturdays x 2
    // PLUG is one row per plug: 2 per slot
    expect(by('PLUG')).toMatchObject({ logged: 1, plannedSoFar: 10, plannedTotal: 108, status: 'behind' });
    // ALEXA: 2 rows per slot, 5 slots on 10 weekdays
    expect(by('ALEXA')).toMatchObject({ logged: 2, plannedTotal: 100 });
    // LIGHTS_ON is planned only 10 times: the target of 30 cannot be reached
    expect(by('LIGHTS_ON')).toMatchObject({ plannedTotal: 10, status: 'cannot_reach' });
    expect(by('SMOKE_TEST')).toMatchObject({ plannedTotal: 2, target: null, status: 'no_target' });
  });
});

describe('correction_summary.csv', () => {
  it('reads the start time from dumpcap and dated file names', () => {
    expect(startFromFilename('ben_00003_20261116100000.pcapng')).toBe('2026-11-16T10:00:00');
    expect(startFromFilename('2026-11-16_10-00.pcapng')).toBe('2026-11-16T10:00:00');
    expect(startFromFilename('capture.pcapng')).toBeNull();
  });

  it('parses rows, converts the IST start to UTC and reports bad lines', () => {
    const csv = [
      'file,duration_min,packets,exchanges_used,exchanges_per_min,max_gap_s,offset_min_ms,offset_max_ms,drift_ppm,residual_median_ms,residual_max_ms,status,warnings',
      'C:\\captures\\ben_00001_20261116090000.pcapng,60.0,18234,58,0.97,75.2,-1.8,2.3,4.1,0.4,1.9,PASS,',
      'bad name.pcapng,60,1,1,1,1,1,1,1,1,1,PASS,',
    ].join('\n');
    const p = parseCorrectionSummary(csv, 'Asia/Kolkata');
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({ filename: 'ben_00001_20261116090000.pcapng', started_at: '2026-11-16T03:30:00.000Z', stopped_at: '2026-11-16T04:30:00.000Z', packets: '18234', status: 'PASS' });
    expect(p.problems[0]).toMatch(/Line 3/);
    expect(parseCorrectionSummary('file,packets\nx,1', 'Asia/Kolkata').problems[0]).toMatch(/Missing columns/);
  });
});

describe('forms', () => {
  it('accepts HH:MM and HH:MM:SS times', () => {
    const f = { name: 't', label: 'Start time', type: 'time' as const, required: true };
    expect(fromFormValue(f, '09:30')).toBe('09:30:00');
    expect(fromFormValue(f, '09:30:12')).toBe('09:30:12');
    expect(basicErrors([f], { t: '9.30' }).t).toMatch(/HH:MM:SS/);
    expect(basicErrors([f], { t: '' }).t).toMatch(/required/);
  });
});

describe('frontend key safety', () => {
  it('refuses secret / service-role keys in the browser config', () => {
    const fakeJwt = (role: string) => `x.${btoa(JSON.stringify({ role }))}.y`;
    expect(() => checkPublicKey(fakeJwt('service_role'))).toThrow(ConfigError);
    expect(() => checkPublicKey('sb_secret_abc')).toThrow(ConfigError);
    expect(() => checkPublicKey('sb_publishable_abc')).not.toThrow();
  });
});
