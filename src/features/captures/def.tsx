import { StatusBadge } from '@/components/ui/Badge';
import { Mono } from '@/components/ui/Layout';
import { CAPTURE_VALIDATION, INTENSITIES, ISOLATION, TRAFFIC } from '@/features/options';
import type { ResourceDef } from '@/features/resources/types';
import type { Capture } from '@/types/db';
import { formatBytes, shortHash } from '@/utils/sha256';
import { formatDateTime, formatDuration } from '@/utils/time';
import { CaptureRelated } from './CaptureRelated';
import { ChecksumTool } from './ChecksumTool';

export const CHECKSUM_STATUS = [
  { value: 'pending', label: 'Pending (no checksum yet)' },
  { value: 'recorded', label: 'Recorded manually (not verified by the app)' },
  { value: 'verified', label: 'Verified from file contents' },
  { value: 'mismatch', label: 'Mismatch' },
];

export const captureDef: ResourceDef<Capture> = {
  table: 'captures',
  title: 'Capture log',
  singular: 'Capture',
  path: '/captures',
  icon: 'capture',
  eyebrow: 'One entry per PCAP · files stay on the SSD',
  orderBy: 'started_at',
  dateField: 'started_at',
  memberField: 'responsible_id',
  customForm: true,
  describe: (c) => c.filename,
  statusOf: (c) => c.traffic_class,
  search: (c) => [c.filename, c.original_filename, c.category, c.storage_location, c.sha256, c.notes, c.network_conditions].join(' '),
  filters: [
    { name: 'phase_code', label: 'Phase', options: (lk) => lk.phases.map((p) => ({ value: p.code, label: p.label })) },
    { name: 'traffic_class', label: 'Traffic', options: () => TRAFFIC },
    { name: 'checksum_status', label: 'Checksum', options: () => CHECKSUM_STATUS },
    { name: 'validation_status', label: 'Validation', options: () => CAPTURE_VALIDATION },
    {
      name: 'device',
      label: 'Device',
      options: (lk) => lk.devices.map((d) => ({ value: d.id, label: d.name })),
      // filled in by CapturesPage, which knows the capture_devices links
      test: (row, value) => ((row.__devices as string[] | undefined) ?? []).includes(value),
    },
  ],
  // Used for the read-only overview; editing uses CaptureForm.
  fields: [
    { name: 'filename', label: 'Filename', type: 'text', mono: true, wide: true },
    { name: 'original_filename', label: 'Original filename', type: 'text', mono: true },
    { name: 'traffic_class', label: 'Traffic classification', type: 'select', options: TRAFFIC },
    { name: 'phase_code', label: 'Research phase', type: 'phase' },
    { name: 'category', label: 'Protocol / category', type: 'text' },
    { name: 'intensity', label: 'Intensity', type: 'select', options: INTENSITIES },
    { name: 'run_number', label: 'Run number', type: 'integer' },
    { name: 'started_at', label: 'Start', type: 'datetime' },
    { name: 'stopped_at', label: 'Stop', type: 'datetime' },
    { name: 'devices', label: 'Devices active during capture', type: 'links', link: 'capture_devices', refTable: 'devices' },
    { name: 'network_conditions', label: 'Network conditions', type: 'textarea' },
    { name: 'isolation_status', label: 'Isolation status', type: 'select', options: ISOLATION },
    { name: 'dropped_packets', label: 'Dropped packets', type: 'integer' },
    { name: 'storage_location', label: 'Storage location', type: 'text', mono: true },
    { name: 'responsible_id', label: 'Responsible member', type: 'member' },
    { name: 'validation_status', label: 'Validation status', type: 'select', options: CAPTURE_VALIDATION },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  columns: (lk) => [
    {
      key: 'file',
      header: `File · start`,
      primary: true,
      render: (c) => (
        <span className="flex min-w-0 flex-col">
          <Mono className="break-all font-medium">{c.filename}</Mono>
          <span className="text-xs text-muted">
            {formatDateTime(c.started_at, c.timezone || lk.tz)} · {formatDuration(c.duration_seconds)} · {lk.memberName(c.responsible_id)}
          </span>
        </span>
      ),
      sortValue: (c) => c.started_at,
    },
    {
      key: 'phase',
      header: 'Phase',
      render: (c) => (
        <span className="flex flex-wrap gap-1">
          <StatusBadge value={c.traffic_class} title={lk.phaseLabel(c.phase_code)} />
          <span className="text-xs text-muted">{lk.phaseByCode.get(c.phase_code)?.filename_token ?? c.phase_code}</span>
        </span>
      ),
      sortValue: (c) => `${c.phase_code}${c.traffic_class}`,
    },
    { key: 'drop', header: 'Dropped', render: (c) => <Mono>{c.dropped_packets ?? 'n/a'}</Mono>, sortValue: (c) => c.dropped_packets, hideOnMobile: true },
    { key: 'size', header: 'Size', render: (c) => <Mono className="text-muted">{formatBytes(c.file_size_bytes)}</Mono>, sortValue: (c) => c.file_size_bytes, hideOnMobile: true },
    {
      key: 'sha',
      header: 'SHA-256',
      render: (c) => (
        <span className="flex flex-col items-start gap-0.5">
          <Mono className="text-muted">{shortHash(c.sha256)}</Mono>
          <StatusBadge value={c.checksum_status} />
        </span>
      ),
      sortValue: (c) => c.checksum_status,
    },
  ],
  overviewExtra: (c, lk) => (
    <div className="flex flex-col gap-4 border-t border-line pt-5">
      <h3 className="font-display text-[15px] font-semibold">Integrity</h3>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <dt className="lbl">Duration</dt>
          <dd className="mt-1 font-mono text-sm">{formatDuration(c.duration_seconds)}</dd>
        </div>
        <div>
          <dt className="lbl">File size</dt>
          <dd className="mt-1 font-mono text-sm">{c.file_size_bytes != null ? `${formatBytes(c.file_size_bytes)} (${c.file_size_bytes.toLocaleString()} B)` : 'Unknown'}</dd>
        </div>
        <div>
          <dt className="lbl">File presence</dt>
          <dd className="mt-1 text-sm">
            <StatusBadge value={c.file_presence === 'verified' ? 'verified' : c.file_presence === 'missing' ? 'mismatch' : 'unknown'} />{' '}
            <span className="text-muted">
              {c.file_presence === 'verified'
                ? `file read on ${formatDateTime(c.file_presence_checked_at, lk.tz)}`
                : c.file_presence === 'missing'
                  ? 'reported missing'
                  : 'not verified — the storage path alone does not prove the file exists'}
            </span>
          </dd>
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <dt className="lbl">SHA-256</dt>
          <dd className="mt-1 break-all font-mono text-[13px]">{c.sha256 ?? '— none —'}</dd>
          <dd className="mt-1 text-xs text-muted">
            <StatusBadge value={c.checksum_status} /> {c.checksum_method && `· ${c.checksum_method}`}{' '}
            {c.checksum_checked_at && `· ${formatDateTime(c.checksum_checked_at, lk.tz)} by ${lk.memberName(c.checksum_checked_by)}`}
          </dd>
        </div>
      </dl>
      {!c.deleted_at && <ChecksumTool capture={c} />}
    </div>
  ),
  related: (c, lk) => <CaptureRelated capture={c} lk={lk} />,
};
