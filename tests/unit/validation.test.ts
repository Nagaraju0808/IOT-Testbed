import { describe, expect, it } from 'vitest';
import { runValidation, summarize, type ValidationInput } from '@/features/validation/engine';
import type { AttackRun, Capture, ValidationRule } from '@/types/db';

const meta = (id: string, code: string) => ({
  id, code, created_at: '2026-10-20T00:00:00Z', created_by: null, updated_at: '2026-10-20T00:00:00Z',
  updated_by: null, deleted_at: null, deleted_by: null, delete_reason: null,
});

function rule(key: string, params: Record<string, unknown> = {}, severity: ValidationRule['severity'] = 'warning'): ValidationRule {
  return { key, version: 1, enabled: true, severity, kind: 'methodology', title: key, description: 'd', resolution_hint: 'r', params, updated_at: '', updated_by: null };
}

function run(id: string, over: Partial<AttackRun> = {}): AttackRun {
  return {
    ...meta(id, `RUN-${id}`), run_number: 1, status: 'executed', experiment_date: '2026-10-20',
    planned_start: null, started_at: '2026-10-20T09:10:00Z', ended_at: '2026-10-20T09:40:00Z',
    attack_type: 'SYN flood', tool_name: 'hping3', tool_version: '3.0', protocol: 'TCP', target_device_id: null,
    target_service: 'mqtt', intensity: 'medium', phase_code: 'B', capture_id: 'c1', isolation_confirmed: true,
    isolation_confirmed_by: null, isolation_confirmed_at: null, benign_background: 'running', planned_settings: '',
    observations: '', outcome: null, responsible_id: 'u', notes: null, ...over,
  };
}

function capture(id: string, over: Partial<Capture> = {}): Capture {
  return {
    ...meta(id, `CAP-${id}`), filename: `${id}.pcapng`, original_filename: null,
    started_at: '2026-10-20T09:00:00Z', stopped_at: '2026-10-20T10:00:00Z', duration_seconds: 3600, timezone: 'Asia/Kolkata',
    traffic_class: 'attack', phase_code: 'B', category: 'SYN', intensity: 'medium', run_number: 1, network_conditions: null,
    isolation_status: 'isolated', dropped_packets: 0, storage_location: null, file_size_bytes: null, sha256: 'a'.repeat(64),
    checksum_status: 'verified', checksum_method: 'browser', checksum_checked_at: null, checksum_checked_by: null,
    file_presence: 'verified', file_presence_checked_at: null, responsible_id: 'u', validation_status: 'unreviewed', notes: null, ...over,
  };
}

function input(over: Partial<ValidationInput> = {}): ValidationInput {
  return {
    rules: [], exceptions: [], runs: [], runSources: [], captures: [], impacts: [], clockChecks: [],
    configs: [], reports: [], reportConfigs: [], clockThresholdMs: 2, now: new Date('2026-10-20T12:00:00Z'), ...over,
  };
}

describe('methodology validation rules', () => {
  it('R01 reports "not configured" instead of guessing a minimum', () => {
    const f = runValidation(input({ rules: [rule('R01_MIN_SOURCE_NODES', { min_source_nodes: null })], runs: [run('1')] }));
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ notConfigured: true, severity: 'info' });
  });

  it('R01 flags runs with too few source nodes', () => {
    const f = runValidation(input({
      rules: [rule('R01_MIN_SOURCE_NODES', { min_source_nodes: 2 })],
      runs: [run('1'), run('2'), run('3', { status: 'planned' })],
      runSources: [{ run_id: '1', device_id: 'a' }, { run_id: '2', device_id: 'a' }, { run_id: '2', device_id: 'b' }],
    }));
    expect(f.map((x) => x.recordId)).toEqual(['1']);
    expect(f[0].message).toContain('1 source node');
  });

  it('R02 flags missing or absent benign background traffic', () => {
    const f = runValidation(input({
      rules: [rule('R02_BENIGN_BACKGROUND', { required: true })],
      runs: [run('1', { benign_background: 'unknown' }), run('2', { benign_background: 'not_running' }), run('3')],
    }));
    expect(f.map((x) => x.recordId).sort()).toEqual(['1', '2']);
  });

  it('R03 detects an all-high-intensity dataset and missing tiers', () => {
    const r = rule('R03_INTENSITY_BALANCE', { required_tiers: ['low', 'medium', 'high', 'pulsing'] });
    const f = runValidation(input({ rules: [r], runs: [run('1', { intensity: 'high' }), run('2', { intensity: 'high' })] }));
    expect(f).toHaveLength(1);
    expect(f[0].message).toMatch(/high intensity/);
    const g = runValidation(input({
      rules: [r],
      runs: ['low', 'medium', 'high', 'pulsing'].map((t, i) => run(String(i), { intensity: t as AttackRun['intensity'] })),
    }));
    expect(g).toHaveLength(0);
  });

  it('R04 and R05 flag isolation and capture links on executed runs only', () => {
    const f = runValidation(input({
      rules: [rule('R04_ISOLATION_CONFIRMED', { required: true }, 'error'), rule('R05_CAPTURE_LINK', {}, 'error')],
      runs: [run('1', { isolation_confirmed: false, capture_id: null }), run('2', { status: 'planned', isolation_confirmed: false, capture_id: null })],
      captures: [capture('c1')],
    }));
    expect(f.map((x) => x.ruleKey).sort()).toEqual(['R04_ISOLATION_CONFIRMED', 'R05_CAPTURE_LINK']);
    expect(f.every((x) => x.recordId === '1')).toBe(true);
  });

  it('R06 distinguishes pending, manually recorded and mismatched checksums', () => {
    const caps = [
      capture('p', { checksum_status: 'pending', sha256: null }),
      capture('r', { checksum_status: 'recorded' }),
      capture('m', { checksum_status: 'mismatch' }),
      capture('v'),
    ];
    const f = runValidation(input({ rules: [rule('R06_CHECKSUM', { accept_recorded: false })], captures: caps }));
    expect(f.map((x) => x.recordId).sort()).toEqual(['m', 'p', 'r']);
    const g = runValidation(input({ rules: [rule('R06_CHECKSUM', { accept_recorded: true })], captures: caps }));
    expect(g.map((x) => x.recordId).sort()).toEqual(['m', 'p']);
  });

  it('R07 uses only the latest check per machine and flags stale / missing thresholds', () => {
    const base = { ...meta('x', 'CLK'), device_id: null, sync_service: 'chrony', offset_unit: 'ms' as const, service_state: 'unknown' as const,
      verification_method: null, raw_output: null, responsible_id: 'u', notes: null };
    const checks = [
      { ...base, id: 'old', code: 'CLK-1', machine_label: 'Pi', checked_at: '2026-10-20T08:00:00Z', offset_value: 5, offset_ms: 5, threshold_ms: 2, sync_status: 'exceeds_threshold' as const },
      { ...base, id: 'new', code: 'CLK-2', machine_label: 'Pi', checked_at: '2026-10-20T11:00:00Z', offset_value: 0.4, offset_ms: 0.4, threshold_ms: 2, sync_status: 'within_threshold' as const },
      { ...base, id: 'lap', code: 'CLK-3', machine_label: 'Laptop', checked_at: '2026-10-18T11:00:00Z', offset_value: null, offset_ms: null, threshold_ms: 2, sync_status: 'not_measured' as const },
    ];
    const f = runValidation(input({ rules: [rule('R07_CLOCK_OFFSET', { max_age_hours: 24 })], clockChecks: checks }));
    expect(f.map((x) => x.id).sort()).toEqual(['R07_CLOCK_OFFSET:lap', 'R07_CLOCK_OFFSET:lap:stale']);
    const g = runValidation(input({ rules: [rule('R07_CLOCK_OFFSET', {})], clockChecks: [], clockThresholdMs: null }));
    expect(g[0].notConfigured).toBe(true);
  });

  it('R08 requires an impact record (even "unavailable") per executed run', () => {
    const f = runValidation(input({
      rules: [rule('R08_IMPACT_OBSERVATIONS', { required: true }, 'info')],
      runs: [run('1'), run('2')],
      impacts: [{ ...meta('i', 'IMP-1'), run_id: '2', capture_id: null, device_id: 'd', metric_key: 'power_draw', condition: 'experimental',
        availability: 'unavailable', value: null, unit: null, method: null, sampling_interval_s: null, measured_from: null, measured_to: null,
        responsible_id: 'u', evidence: null, notes: null }],
    }));
    expect(f.map((x) => x.recordId)).toEqual(['1']);
  });

  it('R09 detects capture/run timestamp and label conflicts', () => {
    const r = rule('R09_TIMESTAMP_CONFLICT', { tolerance_seconds: 60 }, 'error');
    const ok = runValidation(input({ rules: [r], runs: [run('1')], captures: [capture('c1')] }));
    expect(ok).toHaveLength(0);
    const bad = runValidation(input({
      rules: [r],
      runs: [run('1')],
      captures: [capture('c1', { started_at: '2026-10-20T09:20:00Z', stopped_at: '2026-10-20T09:30:00Z', traffic_class: 'benign', intensity: null })],
    }));
    expect(bad).toHaveLength(1);
    expect(bad[0].message).toMatch(/started after the run started/);
    expect(bad[0].message).toMatch(/stopped before the run ended/);
    expect(bad[0].message).toMatch(/labelled benign/);
  });

  it('marks findings with a documented exception as excepted and sorts them last', () => {
    const f = runValidation(input({
      rules: [rule('R04_ISOLATION_CONFIRMED', { required: true }, 'error')],
      runs: [run('1', { isolation_confirmed: false }), run('2', { isolation_confirmed: false })],
      exceptions: [{ ...meta('e', 'EXC-1'), rule_key: 'R04_ISOLATION_CONFIRMED', table_name: 'attack_runs', record_id: '1', reason: 'Physically unplugged; photo attached', responsible_id: 'u' }],
    }));
    expect(f.map((x) => [x.recordId, x.excepted])).toEqual([['2', false], ['1', true]]);
    expect(summarize(f)).toMatchObject({ errors: 1, excepted: 1 });
  });

  it('ignores disabled rules and records in Trash, and never mutates input', () => {
    const runs = [run('1', { isolation_confirmed: false }), run('2', { isolation_confirmed: false, deleted_at: '2026-10-20T00:00:00Z' })];
    const snapshot = JSON.stringify(runs);
    const disabled = { ...rule('R04_ISOLATION_CONFIRMED', {}, 'error'), enabled: false };
    expect(runValidation(input({ rules: [disabled], runs }))).toHaveLength(0);
    expect(runValidation(input({ rules: [rule('R04_ISOLATION_CONFIRMED', {}, 'error')], runs })).map((f) => f.recordId)).toEqual(['1']);
    expect(JSON.stringify(runs)).toBe(snapshot);
  });
});
