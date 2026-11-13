import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, errorOf, USERS, type Db } from './harness';

let db: Db;
async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  return (await db.query<T>(sql, params)).rows[0];
}

beforeAll(async () => {
  db = await createTestDb();
  await db.asUser(USERS.lead);
  await db.query(`insert into device_map (code, device) values
    ('TAPO', 'TP-Link Tapo P110 plug'), ('WIPRO', 'Wipro 16A DSP1160 plug'), ('CAM', 'Qubo camera'), ('ECHO', 'Amazon Echo Pop'),
    ('LIGHTS', 'Lab lights'), ('PI', 'Raspberry Pi 4')`);
}, 60_000);

describe('activity schedule', () => {
  it('has removed the weekly template (kept in Trash with a reason)', async () => {
    await db.asUser(USERS.studentA);
    const t = await one<{ live: number; removed: number; reason: string }>(
      `select count(*) filter (where deleted_at is null)::int live, count(*) filter (where deleted_at is not null)::int removed, max(delete_reason) reason
       from activity_schedule where run_date is null`);
    expect(t).toMatchObject({ live: 0, removed: 36 });
    expect(t.reason).toMatch(/Weekly template removed/);
    const first = await one<{ code: string; device_codes: string[] }>(
      `select code, device_codes from activity_schedule where run_date = '2026-11-16' and activity_key = 'PLUG' order by planned_time limit 1`);
    expect(first.code).toMatch(/^SCH-\d{3}$/);
    expect(first.device_codes).toEqual(['TAPO', 'WIPRO']);
  });

  it('refuses an edit without a reason and keeps the old value with the reason', async () => {
    await db.asUser(USERS.studentB);
    const r = await one<{ id: string }>(`select id from activity_schedule where run_date = '2026-11-14' and planned_time = '10:10'`);
    expect(await errorOf(db.query(`update activity_schedule set planned_time = '10:05' where id = $1`, [r.id]))).toMatch(/requires a reason/);
    await db.query(`update activity_schedule set planned_time = '10:05', change_reason = 'Lab opens later on Saturday' where id = $1`, [r.id]);
    const h = await one<{ old_value: string; new_value: string; reason: string }>(
      `select old_value, new_value, reason from record_relabels where record_id = $1 and field = 'planned_time'`, [r.id]);
    expect(h).toEqual({ old_value: '10:10:00', new_value: '10:05:00', reason: 'Lab opens later on Saturday' });
    const row = await one<{ change_reason: string | null }>('select change_reason from activity_schedule where id = $1', [r.id]);
    expect(row.change_reason).toBeNull();
  });

  it('has the dated schedule of the 13-27 Nov run, one row per planned activity', async () => {
    await db.asUser(USERS.lead);
    const per = (await db.query<{ d: string; n: number }>(
      `select run_date::text d, count(*)::int n from activity_schedule where run_date is not null and activity_key <> 'CAM' or (activity_key = 'CAM' and run_date <> '2026-11-15') group by 1 order by 1`)).rows;
    expect(per.filter((r) => r.d !== '2026-11-15').reduce((t, r) => t + r.n, 0)).toBe(340);
    expect(per.find((r) => r.d === '2026-11-13')?.n).toBe(1); // capture starts 16:30: Lights OFF only
    expect(per.find((r) => r.d === '2026-11-16')?.n).toBe(31);
    expect(per.find((r) => r.d === '2026-11-27')?.n).toBe(37);

    const smoke = await one<{ n: number }>(`select count(*)::int n from activity_schedule where activity_key = 'SMOKE_TEST'`);
    expect(smoke.n).toBe(2);
    // the day type always follows the date; a row without a date is refused
    const d = await one<{ day_type: string }>(
      `insert into activity_schedule (day_type, run_date, planned_time, activity_key, description, device_codes, method) values ('weekday', '2026-11-15', '10:00', 'CAM', 'x', '{CAM}', 'app_mobile_data') returning day_type`);
    expect(d.day_type).toBe('sunday');
    expect(await errorOf(db.query(
      `insert into activity_schedule (day_type, planned_time, activity_key, description, device_codes, method) values ('weekday', '10:00', 'CAM', 'x', '{CAM}', 'app_mobile_data')`,
    ))).toMatch(/activity_schedule_dated/);
    const s = await one<{ v: unknown }>(`select value v from app_settings where key = 'benign_run.start'`);
    expect(s.v).toBe('2026-11-13T16:30');
  });

  it('checks device codes for app users', async () => {
    await db.asUser(USERS.lead);
    expect(await errorOf(db.query(
      `insert into activity_schedule (day_type, run_date, planned_time, activity_key, description, device_codes, method) values ('sunday', '2026-11-22', '10:00', 'X', 'x', '{NOPE}', 'voice')`,
    ))).toMatch(/Unknown device code "NOPE"/);
    const s = await one<{ r: { code: string } }>(`select save_record('activity_schedule', null, $1::jsonb) as r`, [
      JSON.stringify({ run_date: '2026-11-22', planned_time: '10:00', activity_key: 'TEST', description: 'Test', device_codes: ['PI'], method: 'in_person' }),
    ]);
    expect(s.r.code).toMatch(/^SCH-/);
  });
});

describe('run log for the benign run', () => {
  it('links a schedule row, stores several devices and fills the operator', async () => {
    await db.asUser(USERS.studentA);
    const sch = await one<{ id: string }>(`select id from activity_schedule where run_date = '2026-11-16' and planned_time = '11:35'`);
    const r = await one<{ code: string; device_code: string; device_codes: string[]; device_name: string; operator_id: string; activity_key: string; start_time: string }>(
      `insert into run_log (event_date, start_time, device_codes, action, method, scripted, schedule_id)
       values ('2026-11-16', '09:15:07', '{TAPO,WIPRO,TAPO}', 'Toggle Tapo plug, then Wipro plug (app)', 'App (mobile data)', true, $1)
       returning code, device_code, device_codes, device_name, operator_id, activity_key, start_time::text`, [sch.id]);
    expect(r.device_codes).toEqual(['TAPO', 'WIPRO']);
    expect(r.device_code).toBe('TAPO');
    expect(r.device_name).toBe('TP-Link Tapo P110 plug + Wipro 16A DSP1160 plug');
    expect(r.operator_id).toBe(USERS.studentA);
    expect(r.activity_key).toBe('PLUG');
    expect(r.start_time).toBe('09:15:07');
    expect(await errorOf(db.query(`insert into run_log (event_date, start_time, device_codes, action) values ('2026-11-16', '10:00', '{CAM,NOPE}', 'Live view')`))).toMatch(/Unknown device code "NOPE"/);
  });

  it('still accepts a single device_code and keeps the list in step on edit', async () => {
    await db.asUser(USERS.lead);
    const r = await one<{ id: string; device_codes: string[] }>(`insert into run_log (event_date, start_time, device_code, action) values ('2026-11-16', '10:00:01', 'CAM', 'Live view') returning id, device_codes`);
    expect(r.device_codes).toEqual(['CAM']);
    const u = await one<{ device_codes: string[]; device_name: string }>(`update run_log set device_code = 'ECHO' where id = $1 returning device_codes, device_name`, [r.id]);
    expect(u).toEqual({ device_codes: ['ECHO'], device_name: 'Amazon Echo Pop' });
  });

  it('requires a note for an unscripted event', async () => {
    await db.asUser(USERS.studentB);
    expect(await errorOf(db.query(`insert into run_log (event_date, start_time, device_codes, action, scripted) values ('2026-11-16', '13:52:41', '{PI}', 'Reboot', false)`))).toMatch(/run_log_unscripted_note/);
    await db.query(`insert into run_log (event_date, start_time, device_codes, action, scripted, notes) values ('2026-11-16', '13:52:41', '{PI}', 'Reboot', false, 'MQTT broker stopped')`);
  });
});

describe('daily checklist and run settings', () => {
  it('calculates day_no from benign_run.start', async () => {
    await db.asUser(USERS.lead);
    await db.query(`update app_settings set value = '"2026-11-16T09:00"' where key = 'benign_run.start'`);
    const c = await one<{ day_no: number }>(
      `insert into daily_checklist (check_date, day_no, monitor_wifi_off, files_pass, files_warn, files_skip, drops_count, backup_location, rain_plate_dried, soil_pot_ok)
       values ('2026-11-18', 9, 'done', 7, 1, 0, 0, 'External SSD', 'done', 'done') returning day_no`);
    expect(c.day_no).toBe(3);
  });
});

describe('captures from correction_summary.csv', () => {
  it('creates one capture per new file and updates existing ones by file name', async () => {
    await db.asUser(USERS.studentA);
    const rows = [
      { filename: 'ben_00001_20261116090000.pcapng', started_at: '2026-11-16T03:30:00Z', stopped_at: '2026-11-16T04:30:00Z', duration_min: '60.0', packets: '18234', exchanges_used: '58', exchanges_per_min: '0.97', max_gap_s: '75.2', offset_min_ms: '-1.8', offset_max_ms: '2.3', drift_ppm: '4.1', residual_median_ms: '0.4', residual_max_ms: '1.9', status: 'pass', warnings: '' },
    ];
    const a = await one<{ r: { created: number; updated: number } }>(`select import_correction_summary($1::jsonb) as r`, [JSON.stringify(rows)]);
    expect(a.r).toEqual({ created: 1, updated: 0 });
    rows[0].status = 'WARN';
    rows[0].warnings = 'max gap above 60 s';
    const b = await one<{ r: { created: number; updated: number } }>(`select import_correction_summary($1::jsonb) as r`, [JSON.stringify(rows)]);
    expect(b.r).toEqual({ created: 0, updated: 1 });
    const c = await one<{ code: string; correction_status: string; corr_packets: string; drift_ppm: string; traffic_class: string; responsible_id: string }>(
      `select code, correction_status, corr_packets::text, drift_ppm::text, traffic_class, responsible_id from captures where filename = 'ben_00001_20261116090000.pcapng'`);
    expect(c).toMatchObject({ correction_status: 'WARN', corr_packets: '18234', drift_ppm: '4.1', traffic_class: 'benign', responsible_id: USERS.studentA });
    expect(await errorOf(db.query(`select import_correction_summary('[{"filename":"unknown_name.pcapng"}]'::jsonb)`))).toMatch(/could not be read/);
  });

  it('blocks outsiders', async () => {
    await db.asUser(USERS.outsider);
    expect(await errorOf(db.query(`select import_correction_summary('[]'::jsonb)`))).toMatch(/Not authorised/);
    expect((await one<{ n: number }>('select count(*)::int n from activity_schedule')).n).toBe(0);
  });
});
