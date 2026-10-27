import { describe, expect, it } from 'vitest';
import { csvCell, parseCsv, toCsv } from '@/utils/csv';
import { formatDuration, hoursBetween, isoToLocalInput, localInputToIso, todayInTz } from '@/utils/time';
import { checkPublicKey, ConfigError } from '@/lib/env';
import { ACTIONS, ALEXA_QUERIES, nextAlexaQueries, slotsFor, weekdayIndex, WEEKLY_SCHEDULE } from '@/features/sheets/data';
import { checksDone, sheetDate } from '@/features/sheets/defs';
import { basicErrors, fromFormValue } from '@/features/resources/formValues';
import type { ChecklistEntry } from '@/types/db';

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

describe('sheet reference data', () => {
  it('matches the spreadsheet lists', () => {
    expect(ACTIONS).toHaveLength(22);
    expect(ACTIONS).toContain('Music play (app)');
    expect(ACTIONS).toContain('Correction');
    expect(ALEXA_QUERIES).toHaveLength(12);
    expect(WEEKLY_SCHEDULE.every((r) => r.days.length === 7)).toBe(true);
  });

  it('continues the Alexa list after the last logged query and wraps after #12', () => {
    expect(nextAlexaQueries(null)).toEqual([1, 2]);
    expect(nextAlexaQueries(4)).toEqual([5, 6]);
    expect(nextAlexaQueries(11)).toEqual([12, 1]);
    expect(nextAlexaQueries(12)).toEqual([1, 2]);
  });

  it('returns the schedule slots for a given weekday', () => {
    expect(weekdayIndex('2026-10-21')).toBe(2); // Wednesday
    const wed = slotsFor('2026-10-21');
    expect(wed[0]).toEqual({ time: '09:00', task: 'Lights ON' });
    expect(wed.find((s) => s.time === '11:00')?.task).toContain('SMOKE TEST');
    expect(slotsFor('2026-10-24').map((s) => s.time)).toEqual(['10:00', '10:45', '11:15', '12:15', '17:00–09:00']); // Saturday: 4 app activities
    expect(slotsFor('2026-10-25').map((s) => s.task)).toEqual(['IDLE (all day)']); // Sunday
  });

  it('counts checks done (out of 8) like the sheet, ignoring the Yes/No column', () => {
    const c = { capture_running: 'done', drops_zero: 'done', chrony_am: 'issue', chrony_pm: null, stripchart_saved: 'not_done',
      dnsmasq_saved: 'done', unknown_device: 'yes', telemetry_ok: 'done', backup_copied: null } as unknown as ChecklistEntry;
    expect(checksDone(c)).toBe(4);
  });

  it('uses the sheet date format in CSV downloads', () => {
    expect(sheetDate('2026-10-20')).toBe('20-10-2026');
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
