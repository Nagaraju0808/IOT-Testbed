import { StatusBadge } from '@/components/ui/Badge';
import { Mono } from '@/components/ui/Layout';
import { OFFSET_UNITS, SERVICE_STATE, SYNC_SERVICES } from '@/features/options';
import type { ResourceDef } from '@/features/resources/types';
import type { ClockCheck } from '@/types/db';
import { formatOffsetMs } from '@/utils/clock';
import { formatDateTime } from '@/utils/time';
import type { Lookups } from '@/hooks/useLookups';

export const SYNC_STATUS_OPTIONS = [
  { value: 'within_threshold', label: 'Within threshold' },
  { value: 'exceeds_threshold', label: 'Exceeds threshold' },
  { value: 'not_measured', label: 'Not measured' },
  { value: 'no_threshold', label: 'No threshold set' },
];

export function machineName(c: ClockCheck, lk: Lookups) {
  return c.device_id ? lk.deviceName(c.device_id) : c.machine_label ?? '—';
}

export const clockDef: ResourceDef<ClockCheck> = {
  table: 'clock_checks',
  title: 'Clock sync checks',
  singular: 'Clock check',
  path: '/clock',
  icon: 'clock',
  eyebrow: 'Measured offsets only — entering a check never marks a machine synchronised',
  orderBy: 'checked_at',
  dateField: 'checked_at',
  memberField: 'responsible_id',
  customForm: true,
  describe: (c, lk) => `${machineName(c, lk)} · ${formatDateTime(c.checked_at, lk.tz, false)}`,
  statusOf: (c) => c.sync_status,
  search: (c, lk) => [machineName(c, lk), c.sync_service, c.verification_method, c.notes].join(' '),
  filters: [
    { name: 'sync_status', label: 'Result', options: () => SYNC_STATUS_OPTIONS },
    { name: 'sync_service', label: 'Service', options: () => SYNC_SERVICES },
  ],
  fields: [
    { name: 'device_id', label: 'Machine / device', type: 'device' },
    { name: 'machine_label', label: 'Machine name (if not in inventory)', type: 'text' },
    { name: 'checked_at', label: 'Checked at', type: 'datetime' },
    { name: 'sync_service', label: 'Synchronisation service', type: 'select', options: SYNC_SERVICES },
    { name: 'offset_value', label: 'Measured offset', type: 'number' },
    { name: 'offset_unit', label: 'Offset unit', type: 'select', options: OFFSET_UNITS },
    { name: 'threshold_ms', label: 'Threshold (ms)', type: 'number' },
    { name: 'sync_status', label: 'Result (derived from the measurement)', type: 'select', options: SYNC_STATUS_OPTIONS },
    { name: 'service_state', label: 'Service state reported by the tool', type: 'select', options: SERVICE_STATE },
    { name: 'verification_method', label: 'Verification method', type: 'text' },
    { name: 'responsible_id', label: 'Responsible member', type: 'member' },
    { name: 'raw_output', label: 'Raw tool output', type: 'textarea', mono: true },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  columns: (lk) => [
    { key: 'machine', header: 'Machine', primary: true, render: (c) => <span className="font-medium">{machineName(c, lk)}</span>, sortValue: (c) => machineName(c, lk) },
    { key: 'when', header: 'Checked', render: (c) => formatDateTime(c.checked_at, lk.tz), sortValue: (c) => c.checked_at },
    { key: 'svc', header: 'Service', render: (c) => c.sync_service, hideOnMobile: true },
    { key: 'off', header: 'Offset', render: (c) => <Mono>{formatOffsetMs(c.offset_ms)}</Mono>, sortValue: (c) => (c.offset_ms == null ? null : Math.abs(c.offset_ms)) },
    { key: 'thr', header: 'Threshold', render: (c) => <Mono className="text-muted">{c.threshold_ms != null ? `${c.threshold_ms} ms` : 'not set'}</Mono> },
    { key: 'res', header: 'Result', render: (c) => <StatusBadge value={c.sync_status} />, sortValue: (c) => c.sync_status },
  ],
};
