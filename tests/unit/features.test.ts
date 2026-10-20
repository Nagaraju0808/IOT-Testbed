import { describe, expect, it } from 'vitest';
import { buildMethodologyDigest, buildWeeklyReport, md, type DigestInput } from '@/features/exports/digest';
import { sectionStates, submitBlockers, type ReportDraft } from '@/features/reports/completeness';
import { checklistProgress, currentWeek, scheduleStats } from '@/features/schedule/progress';
import { basicErrors, changedFields, fromFormValue, toFormValue } from '@/features/resources/formValues';
import type { FieldDef } from '@/features/resources/types';
import { checkPublicKey, ConfigError } from '@/lib/env';
import type { Milestone } from '@/types/db';

const meta = (id: string, code: string) => ({
  id, code, created_at: '2026-10-01T00:00:00Z', created_by: null, updated_at: '2026-10-01T00:00:00Z', updated_by: null, deleted_at: null, deleted_by: null, delete_reason: null,
});

function digestInput(over: Partial<DigestInput> = {}): DigestInput {
  return {
    from: '2026-10-19', to: '2026-10-25', tz: 'Asia/Kolkata', generatedAt: 'now', generatedBy: 'Lead',
    phases: [{ code: 'A', label: 'Phase A', description: 'college', filename_token: 'PA', allows_attack: false, sort_order: 1 }],
    configs: [], decisions: [], runs: [], captures: [], impacts: [], clockChecks: [], problems: [], reports: [], findings: [], exceptions: [],
    dateOf: (iso) => iso.slice(0, 10),
    name: { member: () => 'M', device: () => 'D', metric: (k) => k, phase: (c) => c },
    ...over,
  };
}

describe('methodology digest', () => {
  it('states empty sections instead of inventing content', () => {
    const out = buildMethodologyDigest(digestInput());
    expect(out).toContain('# Methodology digest: 2026-10-19 to 2026-10-25');
    expect(out).toContain('_No decisions marked for the digest in this period._');
    expect(out).toContain('Captures: 0 (benign 0, attack 0)');
    expect(out.match(/_No records in this period._/g)!.length).toBeGreaterThan(4);
  });

  it('includes only in-range, non-deleted, digest-flagged decisions and escapes table cells', () => {
    const base = { decided_on: '2026-10-20', rationale: 'r', alternatives: '', evidence: '', methodology_impact: '', status: 'active' as const };
    const out = buildMethodologyDigest(digestInput({
      decisions: [
        { ...meta('1', 'DEC-001'), ...base, statement: 'Use 30 s pulses', include_in_digest: true },
        { ...meta('2', 'DEC-002'), ...base, statement: 'Hidden', include_in_digest: false },
        { ...meta('3', 'DEC-003'), ...base, statement: 'Deleted', include_in_digest: true, deleted_at: '2026-10-21' },
        { ...meta('4', 'DEC-004'), ...base, statement: 'Old', include_in_digest: true, decided_on: '2026-09-01' },
      ],
    }));
    expect(out).toContain('Use 30 s pulses');
    expect(out).not.toContain('Hidden');
    expect(out).not.toContain('Deleted');
    expect(out).not.toContain('Old');
    expect(md('a|b\nc')).toBe('a\\|b c');
  });

  it('weekly report sums only recorded hours', () => {
    const r = (id: string, date: string, hours: number | null) => ({
      ...meta(id, `RPT-${id}`), report_date: date, start_time: null, end_time: null, break_minutes: 0, total_hours: hours, work_done: 'w', objectives: '', outcomes: '',
      no_config_change: true, impact: '', problems_text: '', decisions_text: '', next_step: 'n', status: 'submitted' as const, submitted_at: null, submitted_by: null,
    });
    const out = buildWeeklyReport(digestInput({ reports: [r('1', '2026-10-20', 6.5), r('2', '2026-10-21', null), r('3', '2026-10-30', 8)] }));
    expect(out).toContain('Team reports: 2 (2 submitted), 6.5 recorded hours');
  });
});

describe('daily report completeness (shared team report)', () => {
  const empty: ReportDraft = {
    report_date: '2026-10-20', start_time: '', end_time: '', break_minutes: '0', work_done: '', objectives: '', outcomes: '', no_config_change: false,
    configs: [], captures: [], runs: [], impact: '', problems_text: '', problems: [], decisions_text: '', decisions: [], next_step: '',
  };
  it('lists what blocks submission', () => {
    expect(submitBlockers(empty)).toHaveLength(4);
    const ready = { ...empty, start_time: '09:00', end_time: '15:00', work_done: 'x', next_step: 'y', no_config_change: true };
    expect(submitBlockers(ready)).toEqual([]);
    expect(sectionStates(ready).filter((s) => s.done)).toHaveLength(6);
    expect(submitBlockers({ ...ready, break_minutes: '-5' })).toHaveLength(1);
  });
});

describe('schedule statistics', () => {
  const ms = (over: Partial<Milestone>): Milestone => ({
    ...meta(Math.random().toString(), 'MS'), week_number: 1, title: 't', planned_activities: '', start_date: null, due_date: null, responsible_id: null,
    checklist: [], progress: 0, status: 'not_started', dependencies: '', risks: '', notes: '', completion_evidence: '', is_placeholder: false, ...over,
  });
  it('computes overdue, blocked, upcoming and overall progress', () => {
    const s = scheduleStats([
      ms({ status: 'completed', progress: 100, due_date: '2026-10-01' }),
      ms({ status: 'in_progress', progress: 50, due_date: '2026-10-10', week_number: 2 }),
      ms({ status: 'blocked', progress: 0, due_date: '2026-10-22', week_number: 3 }),
      ms({ deleted_at: '2026-10-01', status: 'blocked' }),
    ], '2026-10-20');
    expect(s.total).toBe(3);
    expect(s.overall).toBe(50);
    expect(s.overdue).toHaveLength(1);
    expect(s.blocked).toHaveLength(1);
    expect(s.upcoming).toHaveLength(1);
    expect(s.weeks[0].completed).toBe(true);
  });
  it('derives progress from the checklist and the current week from the start date', () => {
    expect(checklistProgress({ checklist: [{ text: 'a', done: true }, { text: 'b', done: false }, { text: 'c', done: true }], progress: 0 })).toBe(67);
    expect(currentWeek(null, '2026-10-20')).toBeNull();
    expect(currentWeek('2026-10-05', '2026-10-20')).toBe(3);
    expect(currentWeek('2026-10-25', '2026-10-20')).toBe(0);
    expect(currentWeek('2026-08-01', '2026-10-20')).toBe(9);
  });
});

describe('generic form value conversion', () => {
  const fields: FieldDef[] = [
    { name: 'when', label: 'When', type: 'datetime', required: true },
    { name: 'qty', label: 'Qty', type: 'integer', min: 1 },
    { name: 'tags', label: 'Tags', type: 'tags' },
    { name: 'val', label: 'Value', type: 'number', required: (v) => v.mode === 'm' },
    { name: 'mode', label: 'Mode', type: 'select' },
  ];
  it('round-trips datetimes in the team timezone and never turns empty into zero', () => {
    expect(toFormValue(fields[0], '2026-10-20T09:00:00Z', 'Asia/Kolkata')).toBe('2026-10-20T14:30');
    expect(fromFormValue(fields[0], '2026-10-20T14:30', 'Asia/Kolkata')).toBe('2026-10-20T09:00:00.000Z');
    expect(fromFormValue(fields[3], '', 'Asia/Kolkata')).toBeNull();
    expect(fromFormValue(fields[2], 'cpu_utilization, power_draw,', 'UTC')).toEqual(['cpu_utilization', 'power_draw']);
  });
  it('validates required, conditional and numeric fields', () => {
    const errs = basicErrors(fields, { when: '', qty: '0', tags: '', val: '', mode: 'm' }, 'UTC');
    expect(Object.keys(errs).sort()).toEqual(['qty', 'val', 'when']);
    expect(basicErrors(fields, { when: '2026-10-20T10:00', qty: '2', tags: '', val: '', mode: 'x' }, 'UTC')).toEqual({});
    expect(changedFields(fields, { when: 'a', qty: '1' }, { when: 'a', qty: '2' })).toEqual(['qty']);
  });
});

describe('frontend key safety', () => {
  it('refuses secret / service-role keys in the browser config', () => {
    const fakeJwt = (role: string) => `x.${btoa(JSON.stringify({ role }))}.y`;
    expect(() => checkPublicKey(fakeJwt('service_role'))).toThrow(ConfigError);
    expect(() => checkPublicKey('sb_secret_abc')).toThrow(ConfigError);
    expect(() => checkPublicKey(fakeJwt('anon'))).not.toThrow();
    expect(() => checkPublicKey('sb_publishable_abc')).not.toThrow();
  });
});
