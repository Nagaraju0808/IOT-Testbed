#!/usr/bin/env node
/**
 * Verify a full JSON backup downloaded from Exports › Full backup export.
 *
 *   node scripts/verify-backup.mjs iot-testbed-backup_2026-10-20-10-00.json [expected-sha256]
 *
 * Checks: file SHA-256 (optionally against the value recorded in the app),
 * format/version, that every expected table is present, that the stated
 * row counts match the data, that ids and record codes are unique, and
 * that the audit log is present. Exit code 0 = OK, 1 = problem.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const EXPECTED_TABLES = [
  'devices', 'daily_reports', 'config_changes', 'captures', 'attack_runs', 'impact_measurements', 'clock_checks', 'problems', 'decisions',
  'milestones', 'validation_exceptions', 'attachments', 'backup_records', 'team_members', 'app_settings', 'research_phases', 'metric_definitions',
  'validation_rules', 'validation_rule_versions', 'validation_runs', 'validation_results', 'capture_devices', 'run_sources', 'run_configs',
  'decision_members', 'decision_configs', 'decision_runs', 'report_configs', 'report_captures', 'report_runs', 'report_problems',
  'report_decisions', 'device_changes', 'record_relabels', 'audit_log',
];

export function verifyBackup(buffer, expectedSha) {
  const problems = [];
  const sha = createHash('sha256').update(buffer).digest('hex');
  if (expectedSha && expectedSha.toLowerCase() !== sha) problems.push(`SHA-256 mismatch: file is ${sha}, expected ${expectedSha}`);
  let doc;
  try {
    doc = JSON.parse(buffer.toString('utf8'));
  } catch (e) {
    return { ok: false, sha, problems: [`Not valid JSON: ${e.message}`], counts: {} };
  }
  if (doc.format !== 'iot-testbed-log-backup') problems.push('Unknown format (expected "iot-testbed-log-backup").');
  if (doc.version !== 1) problems.push(`Unsupported version ${doc.version}.`);
  const data = doc.data ?? {};
  const counts = {};
  for (const t of EXPECTED_TABLES) {
    if (!Array.isArray(data[t])) {
      problems.push(`Missing table: ${t}`);
      continue;
    }
    counts[t] = data[t].length;
    if (doc.row_counts?.[t] !== data[t].length) problems.push(`${t}: row_counts says ${doc.row_counts?.[t]}, data has ${data[t].length}`);
    const ids = data[t].map((r) => r.id).filter((x) => x !== undefined);
    if (new Set(ids).size !== ids.length) problems.push(`${t}: duplicate ids`);
    const codes = data[t].map((r) => r.code).filter(Boolean);
    if (new Set(codes).size !== codes.length) problems.push(`${t}: duplicate record codes`);
  }
  return { ok: problems.length === 0, sha, problems, counts, exportedAt: doc.exported_at, exportedBy: doc.exported_by };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const [file, expected] = process.argv.slice(2);
  if (!file) {
    console.error('Usage: node scripts/verify-backup.mjs <backup.json> [expected-sha256]');
    process.exit(1);
  }
  const r = verifyBackup(readFileSync(file), expected);
  console.log(`File SHA-256: ${r.sha}`);
  if (r.exportedAt) console.log(`Exported ${r.exportedAt} by ${r.exportedBy}`);
  console.log(`Rows: ${Object.values(r.counts).reduce((a, b) => a + b, 0)} across ${Object.keys(r.counts).length} tables`);
  if (r.ok) console.log('OK — backup structure, row counts and unique identifiers verified.');
  else {
    console.error('PROBLEMS:');
    for (const p of r.problems) console.error(` - ${p}`);
    process.exit(1);
  }
}
