import { LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Layout';
import { Notice } from '@/components/ui/States';
import { ResourceDetailPage } from '@/features/resources/ResourceDetailPage';
import { ResourceListPage } from '@/features/resources/ResourceListPage';
import type { BackupRecord } from '@/types/db';
import { daysBetween, formatDateTime, todayInTz } from '@/utils/time';
import type { Lookups } from '@/hooks/useLookups';
import { backupDef } from './def';

function Procedure({ rows, lk }: { rows: BackupRecord[]; lk: Lookups }) {
  const latest = rows.filter((r) => !r.deleted_at && r.status === 'verified').sort((a, b) => b.performed_at.localeCompare(a.performed_at))[0];
  const age = latest ? daysBetween(latest.performed_at.slice(0, 10), todayInTz(lk.tz)) : null;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
      <Card title="Latest successful (verified) backup">
        {latest ? (
          <>
            <div className="font-display text-xl font-bold">{formatDateTime(latest.performed_at, lk.tz)}</div>
            <p className="text-sm text-ink-3">
              {latest.destination_label} · by {lk.memberName(latest.responsible_id)}
            </p>
            {age !== null && age > 7 && <Notice tone="warning">More than a week old. Take this week's backup.</Notice>}
          </>
        ) : (
          <Notice tone="warning">No verified backup has been recorded yet.</Notice>
        )}
      </Card>
      <Card title="Weekly procedure (manual)">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-2">
          <li>
            Download <b>Exports › Full backup export</b> (all tables, Trash, history and audit log, with SHA-256).
          </li>
          <li>Optionally take a database dump with <code>pg_dump</code> (docs/BACKUP.md).</li>
          <li>
            Run <code>node scripts/verify-backup.mjs &lt;file&gt;</code> to check the checksum and row counts.
          </li>
          <li>Copy the files to the restricted backup folder by hand.</li>
          <li>Record it here with status “Verified” and the verification notes.</li>
        </ol>
        <p className="text-xs text-muted">There is no automatic Google Drive integration. Copying to Drive is a manual step.</p>
        <LinkButton to="/exports" icon="backup" size="sm" className="self-start">
          Go to exports
        </LinkButton>
      </Card>
    </div>
  );
}

export const BackupsPage = () => <ResourceListPage def={backupDef} above={(rows, lk) => <Procedure rows={rows} lk={lk} />} />;
export const BackupDetailPage = () => <ResourceDetailPage def={backupDef} />;
