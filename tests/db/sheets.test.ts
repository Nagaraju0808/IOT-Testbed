import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, errorOf, USERS, type Db } from './harness';

let db: Db;
async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  return (await db.query<T>(sql, params)).rows[0];
}

beforeAll(async () => {
  db = await createTestDb();
  await db.asUser(USERS.lead);
  await db.query(`insert into device_map (code, device, role) values ('CAM', 'Qubo Smart 360° 3MP camera', 'Target'), ('ECHO', 'Amazon Echo Pop', 'Target')`);
}, 60_000);

describe('run log', () => {
  it('generates event IDs, fills the device name from the map and rejects unknown codes', async () => {
    await db.asUser(USERS.lead);
    const r = await one<{ code: string; device_name: string; created_by: string }>(
      `insert into run_log (event_date, start_time, end_time, device_code, action, method, scripted, operator_id)
       values ('2026-10-21', '09:30:12', '09:35:20', 'CAM', 'Live view', 'App (mobile data)', true, auth.uid())
       returning code, device_name, created_by`);
    expect(r.code).toBe('E0001');
    expect(r.device_name).toBe('Qubo Smart 360° 3MP camera');
    expect(r.created_by).toBe(USERS.lead);
    expect(await errorOf(db.query(
      `insert into run_log (event_date, start_time, device_code, action) values ('2026-10-21', '10:00', 'NOPE', 'Other')`))).toMatch(/Unknown device code/);
    expect(await errorOf(db.query(
      `insert into run_log (event_date, start_time, end_time, device_code, action) values ('2026-10-21', '10:00', '09:00', 'CAM', 'Live view')`))).toMatch(/run_log_times/);
    const second = await one<{ code: string }>(
      `insert into run_log (event_date, start_time, device_code, action, alexa_query_no) values ('2026-10-21', '10:00:05', 'ECHO', 'Voice query', 1) returning code`);
    expect(second.code).toBe('E0002');
  });

  it('lets any member edit, keeps the old values in the history, and never hard-deletes', async () => {
    await db.asUser(USERS.lead);
    const r = await one<{ id: string }>(`insert into run_log (event_date, start_time, device_code, action) values ('2026-10-21', '11:00', 'CAM', 'Live view') returning id`);
    await db.asUser(USERS.studentB);
    await db.query(`update run_log set device_code = 'ECHO', notes = 'wrong device first' where id = $1`, [r.id]);
    const row = await one<{ device_name: string; updated_by: string }>('select device_name, updated_by from run_log where id = $1', [r.id]);
    expect(row).toEqual({ device_name: 'Amazon Echo Pop', updated_by: USERS.studentB });
    const audit = await one<{ changes: Record<string, { old: string; new: string }> }>(
      `select changes from audit_log where table_name = 'run_log' and record_id = $1 and action = 'update'`, [r.id]);
    expect(audit.changes.device_code).toEqual({ old: 'CAM', new: 'ECHO' });
    expect(await errorOf(db.query('delete from run_log where id = $1', [r.id]))).toMatch(/permission denied/);
  });

  it('saves through save_record and ignores client-supplied event IDs', async () => {
    await db.asUser(USERS.studentB);
    const r = await one<{ r: { code: string } }>(`select save_record('run_log', null, $1::jsonb) as r`, [
      JSON.stringify({ event_date: '2026-10-21', start_time: '12:00:00', device_code: 'ECHO', action: 'Voice query', alexa_query_no: 2, code: 'E9999' }),
    ]);
    expect(r.r.code).not.toBe('E9999');
  });
});

describe('device map', () => {
  it('keeps codes unique, valid and immutable; save_record accepts the chosen code', async () => {
    await db.asUser(USERS.lead);
    expect(await errorOf(db.query(`insert into device_map (code, device) values ('CAM', 'Another camera')`))).toMatch(/duplicate key/);
    expect(await errorOf(db.query(`insert into device_map (code, device) values ('bad code', 'x')`))).toMatch(/check constraint/);
    const m = await one<{ id: string }>(`select id from device_map where code = 'ECHO'`);
    await db.query(`update device_map set code = 'ALEXA', notes = 'n' where id = $1`, [m.id]);
    expect((await one<{ code: string }>('select code from device_map where id = $1', [m.id])).code).toBe('ECHO');
    const s = await one<{ r: { code: string } }>(`select save_record('device_map', null, '{"code":"LIGHTS","device":"Lab lights"}'::jsonb) as r`);
    expect(s.r.code).toBe('LIGHTS');
  });
});

describe('daily checklist', () => {
  it('allows one checklist per date with Done / Not done / Issue values', async () => {
    await db.asUser(USERS.studentA);
    await db.query(`insert into daily_checklist (day_no, check_date, capture_running, unknown_device) values (1, '2026-10-21', 'done', 'no')`);
    expect(await errorOf(db.query(`insert into daily_checklist (check_date) values ('2026-10-21')`))).toMatch(/duplicate key/);
    expect(await errorOf(db.query(`insert into daily_checklist (check_date, drops_zero) values ('2026-10-22', 'maybe')`))).toMatch(/check constraint/);
  });
});

describe('access', () => {
  it('blocks outsiders and anon from the new tables', async () => {
    await db.asUser(USERS.outsider);
    for (const t of ['device_map', 'run_log', 'daily_checklist']) {
      expect((await one<{ n: number }>(`select count(*)::int n from ${t}`)).n).toBe(0);
    }
    expect(await errorOf(db.query(`insert into device_map (code, device) values ('X', 'x')`))).toMatch(/row-level security/);
    await db.exec('reset role');
    await db.exec('set role anon');
    expect(await errorOf(db.query('select * from run_log'))).toMatch(/permission denied/);
  });
});
