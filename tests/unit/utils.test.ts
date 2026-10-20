import { describe, expect, it } from 'vitest';
import { DEFAULT_NAMING, ensureUnique, generateFilename, missingTokens, validateFilename } from '@/utils/filename';
import { csvCell, parseCsv, toCsv } from '@/utils/csv';
import { evaluateOffset, parseChronyTracking, toMs } from '@/utils/clock';
import { formatDuration, hoursBetween, isoToLocalInput, localInputToIso, todayInTz, weekStart, daysBetween } from '@/utils/time';
import { parseSha256Input, sha256OfBlob, CHUNK_SIZE } from '@/utils/sha256';
import { createHash } from 'node:crypto';

describe('capture filename generation', () => {
  it('produces the documented example', () => {
    expect(generateFilename({ date: '2026-10-20', trafficClass: 'attack', phaseToken: 'PB', category: 'SYN', intensity: 'medium', run: 3 }))
      .toBe('2026-10-20_ATK_SYN_med_run03.pcapng');
  });

  it('builds benign names with the phase token and sanitises input', () => {
    expect(generateFilename({ date: '2026-10-17', trafficClass: 'benign', phaseToken: 'PA', run: 11 }))
      .toBe('2026-10-17_BEN_PA_run11.pcapng');
    expect(generateFilename({ date: '2026-10-20', trafficClass: 'attack', phaseToken: 'PB', category: 'syn/../x', intensity: 'pulsing', run: 1 }))
      .toBe('2026-10-20_ATK_SYNX_pulse_run01.pcapng');
  });

  it('reports missing tokens', () => {
    expect(missingTokens({ date: '2026-10-20', trafficClass: 'attack', phaseToken: 'PB' })).toEqual(['category', 'intensity', 'run']);
    expect(missingTokens({ date: '2026-10-20', trafficClass: 'benign', phaseToken: 'PB', run: 2 })).toEqual([]);
  });

  it('validates names against the convention and traffic class', () => {
    expect(validateFilename('2026-10-20_ATK_SYN_med_run03.pcapng', 'attack').valid).toBe(true);
    expect(validateFilename('2026-10-20_ATK_SYN_med_run03.pcapng', 'benign').valid).toBe(false);
    expect(validateFilename('capture final.pcapng', null).valid).toBe(false);
    expect(validateFilename('2026-10-20_ATK_SYN_extreme_run03.pcapng', 'attack').valid).toBe(false);
    expect(validateFilename('2026-10-20_BEN_PA_run05.pcap', 'benign').valid).toBe(true);
  });

  it('handles duplicates by bumping the run number', () => {
    const input = { date: '2026-10-20', trafficClass: 'attack' as const, phaseToken: 'PB', category: 'SYN', intensity: 'medium' as const, run: 3 };
    const r = ensureUnique(input, ['2026-10-20_ATK_SYN_med_run03.pcapng', '2026-10-20_atk_syn_med_run04.PCAPNG']);
    expect(r).toEqual({ filename: '2026-10-20_ATK_SYN_med_run05.pcapng', run: 5, adjusted: true });
    expect(ensureUnique(input, []).adjusted).toBe(false);
  });

  it('falls back to a suffix when the pattern has no run token', () => {
    const cfg = { ...DEFAULT_NAMING, benignPattern: '{date}_BEN_{phase}' };
    const r = ensureUnique({ date: '2026-10-20', trafficClass: 'benign', phaseToken: 'PA' }, ['2026-10-20_BEN_PA.pcapng'], cfg);
    expect(r.filename).toBe('2026-10-20_BEN_PA-2.pcapng');
  });
});

describe('CSV escaping', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(0)).toBe('0');
    expect(csvCell(false)).toBe('false');
  });

  it('neutralises spreadsheet formulas but keeps real numbers', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell('+1+2')).toBe("'+1+2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('-2.5')).toBe('-2.5');
    expect(csvCell(-2.5)).toBe('-2.5');
  });

  it('round-trips through a parser', () => {
    const rows = [{ a: 'x,y', b: 'he said "ok"\nthen left', c: 3 }];
    const csv = toCsv(rows, [
      { header: 'a', value: (r) => r.a },
      { header: 'b', value: (r) => r.b },
      { header: 'c', value: (r) => r.c },
    ]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(parseCsv(csv)).toEqual([['a', 'b', 'c'], ['x,y', 'he said "ok"\nthen left', '3']]);
  });
});

describe('clock offsets', () => {
  it('converts units and applies the threshold to the absolute offset', () => {
    expect(toMs(2500, 'us')).toBe(2.5);
    expect(toMs(0.002, 's')).toBe(2);
    expect(toMs(null, 'ms')).toBeNull();
    expect(evaluateOffset(-2.5, 2)).toBe('exceeds_threshold');
    expect(evaluateOffset(2, 2)).toBe('within_threshold');
    expect(evaluateOffset(null, 2)).toBe('not_measured');
    expect(evaluateOffset(0.1, null)).toBe('no_threshold');
  });

  it('parses chronyc tracking output', () => {
    const out = `Reference ID    : C0A80101 (192.168.1.1)
Stratum         : 3
Ref time (UTC)  : Tue Oct 20 03:35:01 2026
System time     : 0.000812345 seconds slow of NTP time
Last offset     : +0.000012011 seconds
RMS offset      : 0.000045123 seconds
Frequency       : 1.234 ppm slow
Leap status     : Normal`;
    const p = parseChronyTracking(out);
    expect(p.systemTimeOffsetS).toBeCloseTo(-0.000812345, 12);
    expect(p.lastOffsetS).toBeCloseTo(0.000012011, 12);
    expect(p.stratum).toBe(3);
    expect(p.synchronised).toBe(true);
    expect(parseChronyTracking('Leap status     : Not synchronised').synchronised).toBe(false);
    expect(parseChronyTracking('garbage')).toEqual({});
  });
});

describe('time helpers', () => {
  it('converts wall-clock time in the team timezone to UTC and back', () => {
    expect(localInputToIso('2026-10-20T14:30', 'Asia/Kolkata')).toBe('2026-10-20T09:00:00.000Z');
    expect(isoToLocalInput('2026-10-20T09:00:00Z', 'Asia/Kolkata')).toBe('2026-10-20T14:30');
    expect(localInputToIso('2026-03-29T03:30', 'Europe/London')).toBe('2026-03-29T02:30:00.000Z');
    expect(localInputToIso('nonsense', 'Asia/Kolkata')).toBeNull();
    expect(todayInTz('Asia/Kolkata', new Date('2026-10-19T20:00:00Z'))).toBe('2026-10-20');
  });

  it('computes report hours like the database', () => {
    expect(hoursBetween('09:00', '15:30')).toBe(6.5);
    expect(hoursBetween('09:00', '15:30', 30)).toBe(6);
    expect(hoursBetween('22:00', '01:30')).toBe(3.5);
    expect(hoursBetween(null, '10:00')).toBeNull();
  });

  it('formats durations and weeks', () => {
    expect(formatDuration(1800)).toBe('30m');
    expect(formatDuration(5400)).toBe('1h 30m');
    expect(formatDuration(null)).toBe('—');
    expect(weekStart('2026-10-22')).toBe('2026-10-19');
    expect(daysBetween('2026-10-19', '2026-10-26')).toBe(7);
  });
});

describe('SHA-256 of file contents', () => {
  it('matches Node crypto for multi-chunk input', async () => {
    const bytes = new Uint8Array(CHUNK_SIZE + 12345);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31) % 256;
    const progress: number[] = [];
    const hash = await sha256OfBlob(new Blob([bytes]), (p) => progress.push(p.bytesRead));
    expect(hash).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(progress).toEqual([CHUNK_SIZE, bytes.length]);
  });

  it('parses pasted sha256sum lines', () => {
    const h = 'A'.repeat(64);
    expect(parseSha256Input(`${h}  2026-10-20_ATK_SYN_med_run03.pcapng`)).toEqual({
      hash: 'a'.repeat(64),
      filename: '2026-10-20_ATK_SYN_med_run03.pcapng',
    });
    expect(parseSha256Input('not a hash').hash).toBeNull();
  });
});
