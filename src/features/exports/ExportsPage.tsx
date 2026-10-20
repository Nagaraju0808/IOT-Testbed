import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Card, PageHeader } from '@/components/ui/Layout';
import { ErrorState, LoadingBlock, Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/hooks/useAuth';
import { useRefreshAll } from '@/hooks/useData';
import { listPlain, listRows } from '@/services/api';
import { exportCsv, exportJson, exportMarkdown, downloadFile, stamp } from '@/services/exports';
import { logEvent } from '@/services/api';
import { useValidation } from '@/features/validation/useValidation';
import { sha256OfBlob } from '@/utils/sha256';
import { addDays, dateInTz, formatDateTime, todayInTz, weekStart } from '@/utils/time';
import { buildMethodologyDigest, buildWeeklyReport, type DigestInput } from './digest';

/** Tables included in the full JSON backup export. */
export const BACKUP_TABLES = {
  soft: ['devices', 'daily_reports', 'config_changes', 'captures', 'attack_runs', 'impact_measurements', 'clock_checks', 'problems', 'decisions', 'milestones', 'validation_exceptions', 'attachments', 'backup_records'],
  plain: [
    'team_members', 'app_settings', 'research_phases', 'metric_definitions', 'validation_rules', 'validation_rule_versions', 'validation_runs', 'validation_results',
    'capture_devices', 'run_sources', 'run_configs', 'decision_members', 'decision_configs', 'decision_runs',
    'report_configs', 'report_captures', 'report_runs', 'report_problems', 'report_decisions',
    'device_changes', 'record_relabels', 'audit_log',
  ],
};

const TABLE_EXPORTS: [string, string][] = [
  ['devices', 'Device inventory'],
  ['device_changes', 'Device change history'],
  ['daily_reports', 'Daily reports'],
  ['config_changes', 'Configuration changes'],
  ['captures', 'Capture metadata'],
  ['attack_runs', 'Attack runs'],
  ['run_sources', 'Run source nodes'],
  ['impact_measurements', 'Device impact'],
  ['clock_checks', 'Clock sync checks'],
  ['problems', 'Problems'],
  ['decisions', 'Decisions'],
  ['milestones', 'Schedule'],
  ['validation_exceptions', 'Validation exceptions'],
  ['audit_log', 'Audit log'],
];
const SOFT = new Set(BACKUP_TABLES.soft);

export function ExportsPage() {
  const v = useValidation();
  const { member } = useAuth();
  const toast = useToast();
  const refresh = useRefreshAll();
  const [params] = useSearchParams();
  const lk = v.lk;
  const today = todayInTz(lk.tz);
  const [from, setFrom] = useState(params.get('digest') ? addDays(today, -27) : weekStart(today));
  const [to, setTo] = useState(today);
  const [includeTrash, setIncludeTrash] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [backupInfo, setBackupInfo] = useState<{ file: string; sha: string; counts: Record<string, number> } | null>(null);

  if (v.isLoading) return <LoadingBlock />;
  if (v.error) return <ErrorState error={v.error} onRetry={() => refresh()} />;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
      toast.success('Export downloaded and recorded in the audit log');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const digestInput = (): DigestInput => ({
    from,
    to,
    tz: lk.tz,
    generatedAt: formatDateTime(new Date().toISOString(), lk.tz),
    generatedBy: member?.display_name ?? 'unknown',
    phases: lk.phases,
    configs: lk.configs,
    decisions: lk.decisions,
    runs: lk.runs,
    captures: lk.captures,
    impacts: v.impacts,
    clockChecks: v.clockChecks,
    problems: lk.problems,
    reports: v.reports,
    findings: v.findings,
    exceptions: v.exceptions,
    dateOf: (iso) => dateInTz(iso, lk.tz),
    name: { member: lk.memberName, device: lk.deviceName, metric: (k) => lk.metricByKey.get(k)?.label ?? k, phase: lk.phaseLabel },
  });

  const exportTable = (table: string, fmt: 'csv' | 'json') =>
    run(`${table}-${fmt}`, async () => {
      const rows = SOFT.has(table)
        ? await listRows<Record<string, unknown>>(table, { includeDeleted: includeTrash, orderBy: 'created_at', ascending: true })
        : await listPlain<Record<string, unknown>>(table, {});
      if (fmt === 'csv') await exportCsv(table, table, rows, undefined, { include_trash: includeTrash });
      else await exportJson(table, table, { table, exported_at: new Date().toISOString(), include_trash: includeTrash, rows }, rows.length, { include_trash: includeTrash });
    });

  const fullBackup = () =>
    run('backup', async () => {
      const data: Record<string, unknown[]> = {};
      for (const t of BACKUP_TABLES.soft) data[t] = await listRows(t, { includeDeleted: true, orderBy: 'created_at', ascending: true });
      for (const t of BACKUP_TABLES.plain) data[t] = await listPlain(t, {});
      const counts = Object.fromEntries(Object.entries(data).map(([k, rows]) => [k, rows.length]));
      const body = JSON.stringify({ format: 'iot-testbed-log-backup', version: 1, exported_at: new Date().toISOString(), exported_by: member?.display_name, row_counts: counts, data }, null, 2);
      const file = `iot-testbed-backup_${stamp()}.json`;
      const sha = await sha256OfBlob(new Blob([body]));
      await logEvent('backup', '*', { file, sha256: sha, row_counts: counts });
      downloadFile(file, body, 'application/json');
      setBackupInfo({ file, sha, counts });
    });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow="Values come straight from the database · every export is audited" title="Exports & research reporting">
        Exports use your signed-in session, so they contain exactly the records the team can see.
      </PageHeader>

      <Card title="Reports for a date range">
        <div className="flex flex-wrap items-end gap-3">
          <TextField wrapClass="w-40" label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <TextField wrapClass="w-40" label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <Button variant="primary" icon="file" loading={busy === 'digest'} onClick={() => run('digest', () => exportMarkdown(`methodology_digest_${from}_${to}`, 'decisions', buildMethodologyDigest(digestInput()), { from, to }))}>
            Methodology digest (.md)
          </Button>
          <Button icon="file" loading={busy === 'weekly'} onClick={() => run('weekly', () => exportMarkdown(`weekly_report_${from}_${to}`, 'daily_reports', buildWeeklyReport(digestInput()), { from, to }))}>
            Weekly activity report (.md)
          </Button>
          <Button
            icon="export"
            loading={busy === 'meta'}
            onClick={() =>
              run('meta', async () => {
                const inR = (d: string) => d >= from && d <= to;
                const caps = lk.captures.filter((c) => inR(dateInTz(c.started_at, lk.tz)));
                const runs = lk.runs.filter((r) => inR(r.experiment_date));
                const ids = new Set(runs.map((r) => r.id));
                await exportJson(`experiment_metadata_${from}_${to}`, 'captures', {
                  exported_at: new Date().toISOString(), from, to, phases: lk.phases, captures: caps, attack_runs: runs,
                  run_sources: v.runSources.filter((s) => ids.has(s.run_id)),
                  impact_measurements: v.impacts.filter((i) => i.run_id && ids.has(i.run_id)),
                }, caps.length + runs.length, { from, to });
              })
            }
          >
            Capture + run metadata (.json)
          </Button>
        </div>
        <p className="text-xs text-muted">The digest includes phases, configuration changes, decisions marked for the digest, experiment counts, capture checksums, impact, clock checks, open problems, findings and documented exceptions.</p>
      </Card>

      <Card title="Table exports">
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={includeTrash} onChange={(e) => setIncludeTrash(e.target.checked)} className="accent-[#2EE6C8]" /> Include records in Trash
        </label>
        <ul className="grid gap-2 sm:grid-cols-2">
          {TABLE_EXPORTS.map(([t, label]) => (
            <li key={t} className="flex items-center gap-2 rounded-xl border border-line bg-panel px-3 py-2">
              <span className="flex-1 text-sm">{label}</span>
              <Button size="sm" loading={busy === `${t}-csv`} onClick={() => exportTable(t, 'csv')}>
                CSV
              </Button>
              <Button size="sm" loading={busy === `${t}-json`} onClick={() => exportTable(t, 'json')}>
                JSON
              </Button>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Full backup export (JSON)">
        <p className="text-sm text-ink-2">
          Every table including Trash, link tables, history and the audit log, with row counts and a SHA-256 of the file. Record the backup on the Backups page after you copy it to the restricted backup folder.
        </p>
        <div>
          <Button variant="primary" icon="backup" loading={busy === 'backup'} onClick={fullBackup}>
            Download full backup
          </Button>
        </div>
        {backupInfo && (
          <Notice tone="success" title={backupInfo.file}>
            <span className="break-all font-mono text-[12px]">SHA-256 {backupInfo.sha}</span>
            <br />
            {Object.values(backupInfo.counts).reduce((a, b) => a + b, 0)} rows across {Object.keys(backupInfo.counts).length} tables. Verify later with <code>node scripts/verify-backup.mjs {backupInfo.file}</code>.
          </Notice>
        )}
      </Card>
    </div>
  );
}
