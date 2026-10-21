import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, errorOf, USERS, type Db } from './harness';

let db: Db;

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query<T>(sql, params);
  return r.rows[0];
}

async function newDevice(name: string, extra = '') {
  return one<{ id: string; code: string }>(
    `insert into devices (category, name, make_model, role, firmware_version ${extra ? ',' + extra.split('=')[0] : ''})
     values ('Microcontroller', $1, 'ESP32-WROOM', 'sensor node', '1.0' ${extra ? ",'" + extra.split('=')[1] + "'" : ''})
     returning id, code`,
    [name],
  );
}

beforeAll(async () => {
  db = await createTestDb();
}, 60_000);

describe('authentication and authorisation (RLS)', () => {
  it('lets an unrelated authenticated identity see nothing and write nothing', async () => {
    await db.asUser(USERS.lead);
    await newDevice('Visible device');

    await db.asUser(USERS.outsider);
    for (const t of [
      'devices', 'daily_reports', 'captures', 'attack_runs', 'config_changes', 'impact_measurements',
      'clock_checks', 'problems', 'decisions', 'milestones', 'audit_log', 'team_members', 'device_changes',
      'app_settings', 'validation_rules', 'research_phases', 'attachments', 'backup_records',
    ]) {
      const r = await db.query(`select count(*)::int as n from ${t}`);
      expect((r.rows[0] as { n: number }).n, `outsider row count on ${t}`).toBe(0);
    }
    const err = await errorOf(db.query(`insert into devices (category, name) values ('x', 'outsider device')`));
    expect(err).toMatch(/row-level security/);
    expect(await errorOf(db.query(`select log_event('export', 'devices', '{}')`))).toMatch(/Not authorised/);
  });

  it('denies the anon role entirely', async () => {
    await db.exec('reset role');
    await db.exec('set role anon');
    expect(await errorOf(db.query('select * from devices'))).toMatch(/permission denied/);
    expect(await errorOf(db.query('select * from audit_log'))).toMatch(/permission denied/);
  });

  it('gives all three members equal rights over each other’s records', async () => {
    await db.asUser(USERS.lead);
    const d = await newDevice('Lead device');
    await db.asUser(USERS.studentB);
    await db.query(`update devices set notes = 'edited by B' where id = $1`, [d.id]);
    await db.asUser(USERS.studentA);
    const row = await one<{ notes: string; created_by: string; updated_by: string }>(
      'select notes, created_by, updated_by from devices where id = $1', [d.id]);
    expect(row.notes).toBe('edited by B');
    expect(row.created_by).toBe(USERS.lead);
    expect(row.updated_by).toBe(USERS.studentB);
  });

  it('does not let members change team membership or call internal helpers', async () => {
    await db.asUser(USERS.lead);
    expect(await errorOf(db.query(`update team_members set active = false where user_id = $1`, [USERS.studentA])))
      .toMatch(/permission denied/);
    expect(await errorOf(db.query(
      `insert into team_members (user_id, display_name, initials, role_label) values ($1, 'x', 'X', 'student_researcher')`,
      [USERS.outsider]))).toMatch(/permission denied/);
    expect(await errorOf(db.query(`select require_relabel('captures', gen_random_uuid(), 'f', 'a', 'b', 'r')`)))
      .toMatch(/permission denied/);
    expect(await errorOf(db.query(`select next_code('DEV')`))).toMatch(/permission denied/);
    expect(await errorOf(db.query(`select purge_audit_before(now())`))).toMatch(/permission denied/);
  });

  it('limits the team to three active members', async () => {
    await db.asAdmin();
    expect(await errorOf(db.query(
      `insert into team_members (user_id, display_name, initials, role_label) values ($1, 'Fourth', 'F', 'student_researcher')`,
      [USERS.outsider]))).toMatch(/limited to three/);
  });
});

describe('record attribution and codes', () => {
  it('sets creator from the session and ignores spoofed values', async () => {
    await db.asUser(USERS.studentA);
    const r = await one<{ code: string; created_by: string }>(
      `insert into devices (category, name, created_by, code) values ('Router', 'Spoof test', $1, 'DEV-999') returning code, created_by`,
      [USERS.lead]);
    expect(r.created_by).toBe(USERS.studentA);
    expect(r.code).toMatch(/^DEV-\d{3}$/);
    expect(r.code).not.toBe('DEV-999');
  });

  it('keeps id, code and creation data immutable', async () => {
    await db.asUser(USERS.lead);
    const d = await newDevice('Immutable test');
    await db.asUser(USERS.studentB);
    await db.query(`update devices set code = 'DEV-000', created_by = $2, notes = 'x' where id = $1`, [d.id, USERS.studentB]);
    const row = await one<{ code: string; created_by: string }>('select code, created_by from devices where id = $1', [d.id]);
    expect(row.code).toBe(d.code);
    expect(row.created_by).toBe(USERS.lead);
  });
});

describe('soft delete, trash and restore', () => {
  it('moves records to trash, blocks hard delete and edits, restores with audit', async () => {
    await db.asUser(USERS.lead);
    const d = await newDevice('Trash test');
    expect(await errorOf(db.query('delete from devices where id = $1', [d.id]))).toMatch(/permission denied/);

    await db.asUser(USERS.studentA);
    await db.query(`update devices set deleted_at = now(), delete_reason = 'duplicate' where id = $1`, [d.id]);
    let row = await one<{ deleted_by: string; deleted_at: string }>('select deleted_by, deleted_at from devices where id = $1', [d.id]);
    expect(row.deleted_by).toBe(USERS.studentA);
    expect(row.deleted_at).not.toBeNull();

    expect(await errorOf(db.query(`update devices set notes = 'edit in trash' where id = $1`, [d.id]))).toMatch(/in Trash/);

    await db.asUser(USERS.studentB);
    await db.query('update devices set deleted_at = null where id = $1', [d.id]);
    row = await one('select deleted_by, deleted_at from devices where id = $1', [d.id]);
    expect(row.deleted_at).toBeNull();

    const audit = await db.query<{ action: string; actor_id: string }>(
      `select action, actor_id from audit_log where table_name = 'devices' and record_id = $1 order by id`, [d.id]);
    expect(audit.rows.map((a) => a.action)).toEqual(['create', 'delete', 'restore']);
    expect(audit.rows.map((a) => a.actor_id)).toEqual([USERS.lead, USERS.studentA, USERS.studentB]);
  });
});

describe('audit log is append-only', () => {
  it('rejects writes from members and updates from anyone', async () => {
    await db.asUser(USERS.lead);
    expect(await errorOf(db.query(`insert into audit_log (action, table_name) values ('create', 'x')`))).toMatch(/permission denied/);
    expect(await errorOf(db.query(`update audit_log set actor_id = null`))).toMatch(/permission denied/);
    expect(await errorOf(db.query(`delete from audit_log`))).toMatch(/permission denied/);
    await db.asAdmin();
    expect(await errorOf(db.query(`update audit_log set actor_id = null`))).toMatch(/append-only/);
    expect(await errorOf(db.query(`delete from audit_log`))).toMatch(/append-only/);
  });

  it('records export events through log_event', async () => {
    await db.asUser(USERS.studentB);
    await db.query(`select log_event('export', 'devices', '{"format":"csv","rows":3}')`);
    const r = await one<{ actor_id: string; details: { format: string } }>(
      `select actor_id, details from audit_log where action = 'export' order by id desc limit 1`);
    expect(r.actor_id).toBe(USERS.studentB);
    expect(r.details.format).toBe('csv');
  });
});

describe('device inventory history', () => {
  it('stores previous/new values for tracked changes, with an optional reason', async () => {
    await db.asUser(USERS.lead);
    const d = await newDevice('History device');
    await db.query(`update devices set role = 'broker' where id = $1`, [d.id]); // no reason needed
    const noReason = await one<{ reason: string }>(
      `select reason from device_changes where device_id = $1 and field = 'role' order by id desc limit 1`, [d.id]);
    expect(noReason.reason).toBe('Edited');

    await db.asUser(USERS.studentA);
    await db.query(`update devices set firmware_version = '1.1', change_reason = 'OTA update' where id = $1`, [d.id]);
    const h = await db.query<{ field: string; old_value: string; new_value: string; reason: string; changed_by: string }>(
      `select field, old_value, new_value, reason, changed_by from device_changes where device_id = $1 order by id`, [d.id]);
    const fw = h.rows.filter((r) => r.field === 'firmware_version');
    expect(fw).toHaveLength(2); // initial registration + update
    expect(fw[1]).toMatchObject({ old_value: '1.0', new_value: '1.1', reason: 'OTA update', changed_by: USERS.studentA });
    const after = await one<{ change_reason: string | null }>('select change_reason from devices where id = $1', [d.id]);
    expect(after.change_reason).toBeNull();
  });

  it('prevents duplicate S.No values but allows identical items (e.g. three ESP32 DevKit V1)', async () => {
    await db.asUser(USERS.lead);
    await db.query(`insert into devices (serial_no, category, name, make_model) values (901, 'Board', 'Microcontroller', 'ESP32 DevKit V1')`);
    await db.query(`insert into devices (serial_no, category, name, make_model) values (902, 'Board', 'Microcontroller', 'ESP32 DevKit V1')`);
    expect(await errorOf(db.query(`insert into devices (serial_no, category, name) values (901, 'Board', 'Other')`))).toMatch(/duplicate key/);
  });

  it('validates quantity', async () => {
    await db.asUser(USERS.lead);
    expect(await errorOf(db.query(`insert into devices (category, name, quantity) values ('x', 'Zero qty', 0)`))).toMatch(/check constraint/);
  });
});

describe('daily reports (one shared team report per date)', () => {
  it('allows one report per date, editable and submittable by any member, and computes hours', async () => {
    await db.asUser(USERS.studentA);
    const r = await one<{ id: string; total_hours: string }>(
      `insert into daily_reports (report_date, start_time, end_time, break_minutes)
       values ('2026-10-20', '09:00', '15:30', 30) returning id, total_hours`);
    expect(Number(r.total_hours)).toBe(6);

    // no member can create a second report for the same date
    await db.asUser(USERS.lead);
    expect(await errorOf(db.query(`insert into daily_reports (report_date) values ('2026-10-20')`))).toMatch(/duplicate key/);

    // the lead edits Student A's report; Student B submits it
    await db.query(`update daily_reports set work_done = 'Baseline capture', next_step = 'SYN low' where id = $1`, [r.id]);
    await db.asUser(USERS.studentB);
    await db.query(`update daily_reports set status = 'submitted' where id = $1`, [r.id]);
    const s = await one<{ created_by: string; updated_by: string; submitted_by: string }>(
      'select created_by, updated_by, submitted_by from daily_reports where id = $1', [r.id]);
    expect(s).toEqual({ created_by: USERS.studentA, updated_by: USERS.studentB, submitted_by: USERS.studentB });

    // a trashed report frees the date; restoring it would then conflict
    await db.query(`update daily_reports set deleted_at = now() where id = $1`, [r.id]);
    await db.query(`insert into daily_reports (report_date) values ('2026-10-20')`);
    expect(await errorOf(db.query(`update daily_reports set deleted_at = null where id = $1`, [r.id]))).toMatch(/duplicate key/);
  });

  it('handles overnight sessions', async () => {
    await db.asUser(USERS.studentB);
    const r = await one<{ total_hours: string }>(
      `insert into daily_reports (report_date, start_time, end_time)
       values ('2026-10-21', '22:00', '01:30') returning total_hours`);
    expect(Number(r.total_hours)).toBe(3.5);
  });

  it('requires core sections before submission and clears submission on reopen', async () => {
    await db.asUser(USERS.lead);
    const r = await one<{ id: string }>(`insert into daily_reports (report_date) values ('2026-10-22') returning id`);
    expect(await errorOf(db.query(`update daily_reports set status = 'submitted' where id = $1`, [r.id]))).toMatch(/report_submitted_complete/);
    await db.query(
      `update daily_reports set status = 'submitted', start_time = '09:00', end_time = '17:00',
       work_done = 'Captured baseline', next_step = 'Repeat' where id = $1`, [r.id]);
    let s = await one<{ submitted_at: string | null; submitted_by: string | null }>('select submitted_at, submitted_by from daily_reports where id = $1', [r.id]);
    expect(s.submitted_at).not.toBeNull();
    expect(s.submitted_by).toBe(USERS.lead);
    await db.query(`update daily_reports set status = 'draft' where id = $1`, [r.id]);
    s = await one('select submitted_at, submitted_by from daily_reports where id = $1', [r.id]);
    expect(s).toEqual({ submitted_at: null, submitted_by: null });
  });
});

async function newCapture(fields: Partial<Record<string, string>> = {}) {
  const f = {
    filename: `2026-10-20_BEN_PB_run${Math.floor(Math.random() * 1e6)}.pcapng`,
    traffic_class: 'benign', phase_code: 'B', intensity: null as string | null,
    started_at: '2026-10-20T09:00:00+05:30', stopped_at: '2026-10-20T10:00:00+05:30', ...fields,
  };
  return one<{ id: string; duration_seconds: number }>(
    `insert into captures (filename, traffic_class, phase_code, intensity, started_at, stopped_at, responsible_id)
     values ($1, $2, $3, $4, $5, $6, auth.uid()) returning id, duration_seconds`,
    [f.filename, f.traffic_class, f.phase_code, f.intensity, f.started_at, f.stopped_at]);
}

describe('captures', () => {
  it('computes duration and enforces phase separation', async () => {
    await db.asUser(USERS.lead);
    const c = await newCapture();
    expect(c.duration_seconds).toBe(3600);
    expect(await errorOf(newCapture({ traffic_class: 'attack', phase_code: 'A', intensity: 'low' }))).toMatch(/benign-only/);
    expect(await errorOf(newCapture({ intensity: 'high' }))).toMatch(/capture_intensity_attack_only/);
  });

  it('rejects duplicate filenames and malformed checksums', async () => {
    await db.asUser(USERS.lead);
    await newCapture({ filename: 'dup_name.pcapng' });
    expect(await errorOf(newCapture({ filename: 'DUP_NAME.pcapng' }))).toMatch(/duplicate key/);
    const c = await newCapture();
    expect(await errorOf(db.query(`update captures set sha256 = 'abc', checksum_status = 'recorded' where id = $1`, [c.id]))).toMatch(/check constraint/);
    expect(await errorOf(db.query(`update captures set checksum_status = 'verified' where id = $1`, [c.id]))).toMatch(/capture_checksum_consistent/);
  });

  it('cannot be silently relabelled', async () => {
    await db.asUser(USERS.lead);
    const c = await newCapture();
    expect(await errorOf(db.query(`update captures set phase_code = 'A' where id = $1`, [c.id]))).toMatch(/requires a reason/);
    await db.asUser(USERS.studentA);
    await db.query(`update captures set phase_code = 'A', change_reason = 'Was recorded on college network' where id = $1`, [c.id]);
    const h = await one<{ old_value: string; new_value: string; changed_by: string }>(
      `select old_value, new_value, changed_by from record_relabels where record_id = $1`, [c.id]);
    expect(h).toMatchObject({ old_value: 'B', new_value: 'A', changed_by: USERS.studentA });
  });

  it('stamps who checked a checksum', async () => {
    await db.asUser(USERS.studentB);
    const c = await newCapture();
    await db.query(`update captures set sha256 = $2, checksum_status = 'verified', checksum_method = 'browser' where id = $1`,
      [c.id, 'a'.repeat(64)]);
    const r = await one<{ checksum_checked_by: string; checksum_checked_at: string }>(
      'select checksum_checked_by, checksum_checked_at from captures where id = $1', [c.id]);
    expect(r.checksum_checked_by).toBe(USERS.studentB);
    // replacing an existing checksum needs a reason
    expect(await errorOf(db.query(`update captures set sha256 = $2 where id = $1`, [c.id, 'b'.repeat(64)]))).toMatch(/requires a reason/);
  });
});

describe('attack runs and relationships', () => {
  it('links sources, configs and captures; enforces lifecycle and relabel rules', async () => {
    await db.asUser(USERS.lead);
    const cap = await newCapture({ traffic_class: 'attack', intensity: 'medium', filename: '2026-10-20_ATK_SYN_med_run03.pcapng' });
    const n1 = await newDevice('Source node 1');
    const n2 = await newDevice('Source node 2');
    expect(await errorOf(db.query(
      `insert into attack_runs (experiment_date, attack_type, intensity, phase_code, responsible_id)
       values ('2026-10-20', 'SYN flood', 'low', 'A', auth.uid())`))).toMatch(/benign-only/);

    const run = await one<{ id: string; code: string }>(
      `insert into attack_runs (experiment_date, attack_type, intensity, phase_code, capture_id, responsible_id, planned_settings)
       values ('2026-10-20', 'SYN flood', 'medium', 'B', $1, auth.uid(), '60s, 2 nodes') returning id, code`, [cap.id]);
    expect(run.code).toMatch(/^RUN-/);
    await db.query('insert into run_sources (run_id, device_id) values ($1, $2), ($1, $3)', [run.id, n1.id, n2.id]);
    const srcs = await one<{ n: number }>('select count(*)::int n from run_sources where run_id = $1', [run.id]);
    expect(srcs.n).toBe(2);

    // planned -> validated is not allowed
    expect(await errorOf(db.query(`update attack_runs set status = 'validated' where id = $1`, [run.id]))).toMatch(/Invalid status/);
    // executed requires a start time
    expect(await errorOf(db.query(`update attack_runs set status = 'executed' where id = $1`, [run.id]))).toMatch(/run_executed_has_times/);
    await db.query(
      `update attack_runs set status = 'executed', started_at = '2026-10-20T09:10:00+05:30', ended_at = '2026-10-20T09:40:00+05:30',
       isolation_confirmed = true, benign_background = 'running', observations = 'Broker CPU high' where id = $1`, [run.id]);
    const r = await one<{ isolation_confirmed_by: string }>('select isolation_confirmed_by from attack_runs where id = $1', [run.id]);
    expect(r.isolation_confirmed_by).toBe(USERS.lead);

    // after execution, conditions need a reason to change
    expect(await errorOf(db.query(`update attack_runs set intensity = 'high' where id = $1`, [run.id]))).toMatch(/requires a reason/);
    // observations (actual results) remain editable
    await db.query(`update attack_runs set observations = 'Broker CPU 78%' where id = $1`, [run.id]);
    // executed -> planned is not allowed
    expect(await errorOf(db.query(`update attack_runs set status = 'planned' where id = $1`, [run.id]))).toMatch(/Invalid status/);

    // links are audited against the parent
    const links = await one<{ n: number }>(
      `select count(*)::int n from audit_log where table_name = 'run_sources' and record_id = $1 and action = 'link'`, [run.id]);
    expect(links.n).toBe(2);
  });
});

describe('device impact', () => {
  it('never treats missing values as zero and validates units', async () => {
    await db.asUser(USERS.lead);
    const d = await newDevice('Impact device');
    const base = `insert into impact_measurements (device_id, metric_key, condition, availability, value, unit, responsible_id)
                  values ($1, $2, 'baseline', $3, $4, $5, auth.uid())`;
    expect(await errorOf(db.query(base, [d.id, 'cpu_utilization', 'measured', null, '%']))).toMatch(/impact_value_iff_measured/);
    expect(await errorOf(db.query(base, [d.id, 'cpu_utilization', 'unavailable', 0, null]))).toMatch(/impact_value_iff_measured/);
    expect(await errorOf(db.query(base, [d.id, 'cpu_utilization', 'measured', 42, 'W']))).toMatch(/not allowed/);
    await db.query(base, [d.id, 'cpu_utilization', 'measured', 42, '%']);
    await db.query(base, [d.id, 'power_draw', 'unavailable', null, null]);
    // experimental observations must reference a run or capture
    expect(await errorOf(db.query(
      `insert into impact_measurements (device_id, metric_key, condition, availability, responsible_id)
       values ($1, 'cpu_utilization', 'experimental', 'not_measured', auth.uid())`, [d.id]))).toMatch(/impact_experimental_link/);
  });
});

describe('clock synchronisation checks', () => {
  it('derives status only from measured offsets', async () => {
    await db.asUser(USERS.studentA);
    const q = `insert into clock_checks (machine_label, checked_at, sync_service, offset_value, offset_unit, threshold_ms, responsible_id)
               values ('Pi broker', now(), 'chrony', $1, $2, $3, auth.uid()) returning sync_status, offset_ms`;
    expect((await one<{ sync_status: string }>(q, [null, 'ms', 2])).sync_status).toBe('not_measured');
    expect((await one<{ sync_status: string }>(q, [0.8, 'ms', 2])).sync_status).toBe('within_threshold');
    expect((await one<{ sync_status: string }>(q, [-2500, 'us', 2])).sync_status).toBe('exceeds_threshold');
    expect((await one<{ sync_status: string }>(q, [0.0005, 's', null])).sync_status).toBe('no_threshold');
    // status cannot be forced by the client
    const r = await one<{ sync_status: string }>(
      `insert into clock_checks (machine_label, checked_at, sync_service, sync_status, responsible_id)
       values ('Laptop', now(), 'manual', 'within_threshold', auth.uid()) returning sync_status`);
    expect(r.sync_status).toBe('not_measured');
  });
});

describe('problems, decisions, rules, schedule', () => {
  it('requires resolution details to resolve a problem', async () => {
    await db.asUser(USERS.lead);
    const p = await one<{ id: string }>(
      `insert into problems (title, responsible_id) values ('Mirror port duplicates', auth.uid()) returning id`);
    expect(await errorOf(db.query(`update problems set status = 'resolved' where id = $1`, [p.id]))).toMatch(/problem_resolution/);
    await db.query(`update problems set status = 'resolved', resolution = 'Disabled dup', resolved_on = '2026-10-20' where id = $1`, [p.id]);
  });

  it('versions validation rules when their parameters change', async () => {
    await db.asUser(USERS.studentB);
    await db.query(`update validation_rules set params = '{"min_source_nodes": 2}' where key = 'R01_MIN_SOURCE_NODES'`);
    const r = await one<{ version: number }>(`select version from validation_rules where key = 'R01_MIN_SOURCE_NODES'`);
    expect(r.version).toBe(2);
    const v = await one<{ n: number }>(`select count(*)::int n from validation_rule_versions where rule_key = 'R01_MIN_SOURCE_NODES'`);
    expect(v.n).toBe(2);
    expect(await errorOf(db.query(`update validation_rules set description = 'x' where key = 'R01_MIN_SOURCE_NODES'`))).toMatch(/permission denied/);
  });

  it('only marks milestones complete at 100%', async () => {
    await db.asUser(USERS.lead);
    expect(await errorOf(db.query(
      `insert into milestones (week_number, title, status, progress) values (1, 'Setup', 'completed', 50)`))).toMatch(/milestone_completed/);
    expect(await errorOf(db.query(`insert into milestones (week_number, title) values (9, 'Out of range')`))).toMatch(/check constraint/);
  });
});

describe('storage policies', () => {
  it('allows members to upload generated names only, and blocks outsiders', async () => {
    const name = `devices/${'0'.repeat(8)}-0000-4000-8000-${'0'.repeat(12)}/${'1'.repeat(8)}-1111-4111-8111-${'1'.repeat(12)}.png`;
    await db.asUser(USERS.lead);
    await db.query(`insert into storage.objects (bucket_id, name) values ('research-files', $1)`, [name]);
    expect(await errorOf(db.query(`insert into storage.objects (bucket_id, name) values ('research-files', '../etc/passwd')`))).toMatch(/row-level security/);
    await db.asUser(USERS.outsider);
    expect(await errorOf(db.query(`insert into storage.objects (bucket_id, name) values ('research-files', $1)`, [name.replace('.png', '.jpg')]))).toMatch(/row-level security/);
    const r = await one<{ n: number }>(`select count(*)::int n from storage.objects`);
    expect(r.n).toBe(0);
    await db.asAdmin();
    const b = await one<{ public: boolean }>(`select public from storage.buckets where id = 'research-files'`);
    expect(b.public).toBe(false);
  });
});

describe('save_record RPC (atomic record + links)', () => {
  it('inserts a record with links and replaces links on update', async () => {
    await db.asUser(USERS.studentA);
    const n1 = await newDevice('RPC node 1');
    const n2 = await newDevice('RPC node 2');
    const n3 = await newDevice('RPC node 3');
    const row = await one<{ r: { id: string; code: string; created_by: string } }>(
      `select save_record('captures', null, $1::jsonb, $2::jsonb) as r`,
      [JSON.stringify({
        filename: '2026-10-20_BEN_PB_run77.pcapng', traffic_class: 'benign', phase_code: 'B',
        started_at: '2026-10-20T09:00:00Z', stopped_at: '2026-10-20T09:30:00Z', responsible_id: USERS.studentA,
        created_by: USERS.lead, // ignored
      }), JSON.stringify([{ table: 'capture_devices', ids: [n1.id, n2.id] }])]);
    expect(row.r.code).toMatch(/^CAP-/);
    expect(row.r.created_by).toBe(USERS.studentA);
    let links = await db.query<{ device_id: string }>('select device_id from capture_devices where capture_id = $1', [row.r.id]);
    expect(links.rows.map((l) => l.device_id).sort()).toEqual([n1.id, n2.id].sort());

    await db.query(`select save_record('captures', $1, '{"notes":"updated"}'::jsonb, $2::jsonb)`,
      [row.r.id, JSON.stringify([{ table: 'capture_devices', ids: [n2.id, n3.id] }])]);
    links = await db.query('select device_id from capture_devices where capture_id = $1', [row.r.id]);
    expect(links.rows.map((l) => l.device_id).sort()).toEqual([n2.id, n3.id].sort());
  });

  it('rolls back the record when a link fails', async () => {
    await db.asUser(USERS.lead);
    const before = await one<{ n: number }>('select count(*)::int n from captures');
    const err = await errorOf(db.query(`select save_record('captures', null, $1::jsonb, $2::jsonb)`, [
      JSON.stringify({ filename: 'rollback_test.pcapng', traffic_class: 'benign', phase_code: 'B',
        started_at: '2026-10-20T09:00:00Z', stopped_at: '2026-10-20T09:30:00Z', responsible_id: USERS.lead }),
      JSON.stringify([{ table: 'capture_devices', ids: ['99999999-9999-4999-8999-999999999999'] }])]));
    expect(err).toMatch(/foreign key/);
    const after = await one<{ n: number }>('select count(*)::int n from captures');
    expect(after.n).toBe(before.n);
  });

  it('respects RLS and table allow-lists', async () => {
    await db.asUser(USERS.outsider);
    expect(await errorOf(db.query(`select save_record('devices', null, '{"category":"x","name":"y"}'::jsonb)`))).toMatch(/permission denied|row-level security/);
    await db.asUser(USERS.lead);
    expect(await errorOf(db.query(`select save_record('audit_log', null, '{"action":"create"}'::jsonb)`))).toMatch(/not allowed/);
    expect(await errorOf(db.query(`select save_record('devices', null, '{"category":"x","name":"y2"}'::jsonb, '[{"table":"team_members","ids":[]}]'::jsonb)`))).toMatch(/not allowed/);
  });
});

describe('restore mode', () => {
  it('keeps original metadata only for trusted connections without a JWT user', async () => {
    await db.asAdmin();
    await db.exec(`set app.restore_mode = 'on'`);
    await db.query(`insert into devices (id, code, category, name, created_at, created_by)
                    values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'DEV-500', 'Restored', 'Restored device', '2026-01-01T00:00:00Z', $1)`, [USERS.lead]);
    const r = await one<{ code: string; created_at: Date }>(`select code, created_at from devices where code = 'DEV-500'`);
    expect(new Date(r.created_at).toISOString()).toBe('2026-01-01T00:00:00.000Z');
    const a = await one<{ n: number }>(`select count(*)::int n from audit_log where record_code = 'DEV-500'`);
    expect(a.n).toBe(0);

    // the same setting has no effect for an API user
    await db.asUser(USERS.lead);
    await db.exec(`set app.restore_mode = 'on'`);
    const d = await one<{ code: string }>(`insert into devices (category, name, code) values ('x', 'Not restored', 'DEV-501') returning code`);
    expect(d.code).not.toBe('DEV-501');
    await db.exec(`reset app.restore_mode`);
  });
});

describe('change reasons are never reused', () => {
  it('clears change_reason after each write and keeps it in the audit details', async () => {
    await db.asUser(USERS.lead);
    const c = await newCapture();
    await db.query(`update captures set category = 'SYN', change_reason = 'Category was missing' where id = $1`, [c.id]);
    const row = await one<{ change_reason: string | null }>('select change_reason from captures where id = $1', [c.id]);
    expect(row.change_reason).toBeNull();
    // a later relabel without a new reason must fail
    expect(await errorOf(db.query(`update captures set category = 'UDP' where id = $1`, [c.id]))).toMatch(/requires a reason/);
    const audit = await one<{ details: { reason?: string } }>(
      `select details from audit_log where record_id = $1 and action = 'update' order by id desc limit 1`, [c.id]);
    expect(audit.details.reason).toBe('Category was missing');

    const d = await newDevice('Reason device');
    await db.query(`update devices set role = 'broker', change_reason = 'Repurposed' where id = $1`, [d.id]);
    await db.query(`update devices set role = 'sensor' where id = $1`, [d.id]);
    const last = await one<{ reason: string }>(
      `select reason from device_changes where device_id = $1 and field = 'role' order by id desc limit 1`, [d.id]);
    expect(last.reason).toBe('Edited'); // the earlier reason "Repurposed" was not reused
  });
});
