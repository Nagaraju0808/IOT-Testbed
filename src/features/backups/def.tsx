import { StatusBadge } from '@/components/ui/Badge';
import { Mono } from '@/components/ui/Layout';
import { BACKUP_SCOPE, BACKUP_STATUS } from '@/features/options';
import type { ResourceDef } from '@/features/resources/types';
import type { BackupRecord } from '@/types/db';
import { shortHash } from '@/utils/sha256';
import { formatDateTime } from '@/utils/time';

export const backupDef: ResourceDef<BackupRecord> = {
  table: 'backup_records',
  title: 'Backups',
  singular: 'Backup record',
  path: '/backups',
  icon: 'backup',
  eyebrow: 'Weekly manual backup · record of each copy',
  orderBy: 'performed_at',
  dateField: 'performed_at',
  memberField: 'responsible_id',
  describe: (b, lk) => `${b.code} · ${formatDateTime(b.performed_at, lk.tz, false)}`,
  statusOf: (b) => b.status,
  search: (b) => [b.destination_label, b.file_names, b.method, b.sha256, b.notes].join(' '),
  filters: [{ name: 'status', label: 'Status', options: () => BACKUP_STATUS }],
  fields: [
    { name: 'performed_at', label: 'Backup taken at', type: 'datetime', required: true, initial: () => new Date().toISOString() },
    { name: 'scope', label: 'Scope', type: 'select', required: true, options: BACKUP_SCOPE, initial: () => 'full_json_export' },
    { name: 'method', label: 'Method', type: 'text', required: true, placeholder: 'e.g. Exports › Full backup export; pg_dump 16 --format=custom' },
    { name: 'destination_label', label: 'Destination (label, no links needed)', type: 'text', required: true, placeholder: 'e.g. Restricted Drive folder “IoT-Testbed-Backups”' },
    { name: 'file_names', label: 'File name(s)', type: 'textarea', mono: true, rows: 2 },
    { name: 'sha256', label: 'SHA-256 of the backup file', type: 'text', mono: true, wide: true, help: 'Shown after the full JSON export, or from `sha256sum`.' },
    { name: 'responsible_id', label: 'Responsible member', type: 'member', required: true, initial: (lk) => lk.me },
    { name: 'status', label: 'Status', type: 'select', required: true, options: BACKUP_STATUS, initial: () => 'created' },
    { name: 'verification_notes', label: 'Verification notes', type: 'textarea', rows: 2, required: (v) => v.status === 'verified', help: 'e.g. “verify-backup.mjs OK: checksum and row counts match”.' },
    { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
  ],
  validate: (v): Record<string, string> => (v.sha256 && !/^[0-9a-f]{64}$/.test(String(v.sha256)) ? { sha256: 'SHA-256 must be 64 lowercase hex characters.' } : {}),
  columns: (lk) => [
    { key: 'when', header: 'Taken', primary: true, render: (b) => <span className="font-medium">{formatDateTime(b.performed_at, lk.tz)}</span>, sortValue: (b) => b.performed_at },
    { key: 'scope', header: 'Scope', render: (b) => BACKUP_SCOPE.find((s) => s.value === b.scope)?.label ?? b.scope },
    { key: 'dest', header: 'Destination', render: (b) => b.destination_label, hideOnMobile: true },
    { key: 'sha', header: 'SHA-256', render: (b) => <Mono className="text-muted">{shortHash(b.sha256)}</Mono>, hideOnMobile: true },
    { key: 'who', header: 'By', render: (b) => lk.memberName(b.responsible_id) },
    { key: 'st', header: 'Status', render: (b) => <StatusBadge value={b.status} />, sortValue: (b) => b.status },
  ],
};
