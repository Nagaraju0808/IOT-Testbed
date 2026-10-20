import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
// @ts-expect-error plain .mjs admin script without type declarations
import { EXPECTED_TABLES, verifyBackup } from '../../scripts/verify-backup.mjs';

function backup(mutate?: (d: Record<string, unknown[]>) => void) {
  const data: Record<string, unknown[]> = Object.fromEntries((EXPECTED_TABLES as string[]).map((t) => [t, []]));
  data.devices = [{ id: 'a', code: 'DEV-001' }, { id: 'b', code: 'DEV-002' }];
  data.audit_log = [{ id: 1 }, { id: 2 }];
  mutate?.(data);
  const row_counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
  return Buffer.from(JSON.stringify({ format: 'iot-testbed-log-backup', version: 1, exported_at: 'x', exported_by: 'y', row_counts, data }));
}

describe('backup verification script', () => {
  it('accepts a consistent backup and checks the expected SHA-256', () => {
    const buf = backup();
    const sha = createHash('sha256').update(buf).digest('hex');
    expect(verifyBackup(buf, sha).ok).toBe(true);
    expect(verifyBackup(buf, 'f'.repeat(64)).problems[0]).toMatch(/mismatch/);
  });

  it('detects missing tables, wrong counts and duplicate codes', () => {
    const missing = backup((d) => delete d.audit_log);
    expect(verifyBackup(missing).problems.join()).toMatch(/Missing table: audit_log/);
    const dup = backup((d) => d.devices.push({ id: 'c', code: 'DEV-001' }));
    expect(verifyBackup(dup).problems.join()).toMatch(/duplicate record codes/);
    const doc = JSON.parse(backup().toString());
    doc.row_counts.devices = 5;
    expect(verifyBackup(Buffer.from(JSON.stringify(doc))).problems.join()).toMatch(/row_counts says 5/);
    expect(verifyBackup(Buffer.from('not json')).ok).toBe(false);
  });
});
