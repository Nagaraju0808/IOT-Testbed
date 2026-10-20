import { StatusBadge } from '@/components/ui/Badge';
import { Mono } from '@/components/ui/Layout';
import { CONFIG_CATEGORIES, VERIFICATION } from '@/features/options';
import type { ResourceDef } from '@/features/resources/types';
import type { ConfigChange } from '@/types/db';
import { formatDateTime } from '@/utils/time';

const catLabel = (v: string) => CONFIG_CATEGORIES.find((c) => c.value === v)?.label ?? v;

export const configDef: ResourceDef<ConfigChange> = {
  table: 'config_changes',
  title: 'Configuration changes',
  singular: 'Configuration change',
  path: '/config',
  icon: 'config',
  eyebrow: 'Every change to the testbed, for reproducibility',
  orderBy: 'changed_at',
  dateField: 'changed_at',
  memberField: 'responsible_id',
  describe: (c) => `${c.code} · ${catLabel(c.category)}`,
  statusOf: (c) => c.verification,
  search: (c, lk) => [c.system_name, lk.deviceName(c.device_id), c.previous_config, c.new_config, c.reason, c.notes, catLabel(c.category)].join(' '),
  filters: [
    { name: 'category', label: 'Category', options: () => CONFIG_CATEGORIES },
    { name: 'verification', label: 'Verification', options: () => VERIFICATION },
  ],
  fields: [
    { name: 'changed_at', label: 'Date and time of change', type: 'datetime', required: true, initial: () => new Date().toISOString(), help: 'Entered and shown in the team timezone.' },
    { name: 'timezone', label: 'Timezone', type: 'text', required: true, initial: (lk) => lk.tz, help: 'IANA timezone the change was recorded in.' },
    { name: 'category', label: 'Category', type: 'select', required: true, options: CONFIG_CATEGORIES, initial: () => 'network' },
    { name: 'device_id', label: 'Affected device', type: 'device', help: 'Or name the system below.' },
    { name: 'system_name', label: 'Affected system (if not a device)', type: 'text', placeholder: 'e.g. Capture laptop, Mosquitto broker' },
    { name: 'previous_config', label: 'Previous configuration', type: 'textarea', mono: true, rows: 4 },
    { name: 'new_config', label: 'New configuration', type: 'textarea', mono: true, rows: 4, required: true },
    { name: 'reason', label: 'Reason for the change', type: 'textarea', required: true, rows: 2 },
    { name: 'responsible_id', label: 'Person responsible', type: 'member', required: true, initial: (lk) => lk.me },
    { name: 'related_capture_id', label: 'Related capture', type: 'ref', refTable: 'captures' },
    { name: 'related_run_id', label: 'Related attack run', type: 'ref', refTable: 'attack_runs' },
    { name: 'verification', label: 'Verification result', type: 'select', required: true, options: VERIFICATION, initial: () => 'pending' },
    { name: 'verification_notes', label: 'How it was verified', type: 'textarea', rows: 2 },
    { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
  ],
  validate: (v): Record<string, string> => (!v.device_id && !v.system_name ? { system_name: 'Choose the affected device or name the affected system.' } : {}),
  columns: (lk) => [
    { key: 'code', header: 'ID', render: (c) => <Mono className="text-muted">{c.code}</Mono>, sortValue: (c) => c.code, hideOnMobile: true },
    { key: 'when', header: 'When', render: (c) => formatDateTime(c.changed_at, c.timezone || lk.tz), sortValue: (c) => c.changed_at },
    {
      key: 'what',
      header: 'Change',
      primary: true,
      render: (c) => (
        <span className="flex flex-col">
          <span className="font-medium">{c.device_id ? lk.deviceName(c.device_id) : c.system_name}</span>
          <span className="line-clamp-2 font-mono text-[12px] text-ink-3">{c.new_config}</span>
        </span>
      ),
    },
    { key: 'cat', header: 'Category', render: (c) => catLabel(c.category), sortValue: (c) => c.category },
    { key: 'who', header: 'Responsible', render: (c) => lk.memberName(c.responsible_id), sortValue: (c) => lk.memberName(c.responsible_id) },
    { key: 'ver', header: 'Verification', render: (c) => <StatusBadge value={c.verification} />, sortValue: (c) => c.verification },
  ],
};
