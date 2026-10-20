import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Mono } from '@/components/ui/Layout';
import { BENIGN_BG, INTENSITIES, RUN_STATUS } from '@/features/options';
import type { ResourceDef } from '@/features/resources/types';
import type { AttackRun } from '@/types/db';
import { formatDate } from '@/utils/time';
import { RunRelated } from './RunRelated';

const ALLOWED_NEXT: Record<string, string[]> = {
  planned: ['planned', 'executed', 'failed'],
  executed: ['executed', 'validated', 'failed'],
  failed: ['failed'],
  validated: ['validated', 'executed'],
};

export const runDef: ResourceDef<AttackRun> = {
  table: 'attack_runs',
  title: 'Attack runs',
  singular: 'Attack run',
  path: '/runs',
  icon: 'run',
  eyebrow: 'Records of controlled experiments in the isolated testbed',
  intro: 'This is a record-keeping tool only. It cannot start, schedule or send any traffic.',
  orderBy: 'experiment_date',
  dateField: 'experiment_date',
  memberField: 'responsible_id',
  describe: (r) => `${r.code} · ${r.attack_type} · ${r.intensity}`,
  statusOf: (r) => r.status,
  search: (r, lk) => [r.attack_type, r.protocol, r.tool_name, r.tool_version, r.target_service, lk.deviceName(r.target_device_id), r.observations, r.outcome, r.notes].join(' '),
  filters: [
    { name: 'status', label: 'Status', options: () => RUN_STATUS },
    { name: 'intensity', label: 'Intensity', options: () => INTENSITIES },
    { name: 'phase_code', label: 'Phase', options: (lk) => lk.phases.map((p) => ({ value: p.code, label: p.label })) },
  ],
  // Mirrors tg_run_rules: once a run has left "planned", its conditions need a reason to change.
  reasonRequired: (original) => original.status !== 'planned',
  fields: [
    { name: 'experiment_date', label: 'Experiment date', type: 'date', required: true, section: 'Planned settings', initial: (lk) => new Date().toLocaleDateString('en-CA', { timeZone: lk.tz }) },
    { name: 'run_number', label: 'Run number', type: 'integer', min: 1, help: 'Used in capture filenames (run03).' },
    { name: 'status', label: 'Status', type: 'select', required: true, options: RUN_STATUS, initial: () => 'planned', guarded: true },
    {
      name: 'phase_code',
      label: 'Research phase',
      type: 'select',
      required: true,
      guarded: true,
      options: (lk) => lk.phases.filter((p) => p.allows_attack).map((p) => ({ value: p.code, label: p.label })),
      initial: (lk) => lk.phases.find((p) => p.allows_attack)?.code,
      help: 'Only phases configured to allow attack experiments are listed.',
    },
    { name: 'attack_type', label: 'Attack classification', type: 'text', required: true, guarded: true, placeholder: 'e.g. SYN flood, UDP flood, MQTT publish flood' },
    { name: 'protocol', label: 'Network protocol', type: 'text', guarded: true, placeholder: 'e.g. TCP, UDP, MQTT' },
    { name: 'intensity', label: 'Intensity tier', type: 'select', required: true, options: INTENSITIES, guarded: true, initial: () => 'low' },
    { name: 'tool_name', label: 'Tool name', type: 'text', guarded: true, placeholder: 'e.g. hping3' },
    { name: 'tool_version', label: 'Tool version', type: 'text', mono: true, guarded: true },
    { name: 'target_device_id', label: 'Target device', type: 'device', guarded: true },
    { name: 'target_service', label: 'Target service', type: 'text', guarded: true, placeholder: 'e.g. Mosquitto :1883' },
    { name: 'planned_start', label: 'Planned start', type: 'datetime' },
    {
      name: 'sources',
      label: 'Source nodes',
      type: 'links',
      link: 'run_sources',
      refTable: 'devices',
      help: 'Select every node that generated attack traffic.',
    },
    { name: 'configs', label: 'Experimental configuration references', type: 'links', link: 'run_configs', refTable: 'config_changes' },
    { name: 'planned_settings', label: 'Planned settings', type: 'textarea', mono: true, guarded: true, help: 'Rate, duration, packet size, pulse pattern… as planned.' },

    { name: 'started_at', label: 'Actual start', type: 'datetime', guarded: true, section: 'Execution and observations', required: (v) => v.status === 'executed' || v.status === 'validated' },
    { name: 'ended_at', label: 'Actual end', type: 'datetime', guarded: true },
    { name: 'capture_id', label: 'Associated packet capture', type: 'ref', refTable: 'captures', guarded: true },
    {
      name: 'isolation_confirmed',
      label: 'I confirm the testbed was isolated from the internet for this run',
      type: 'boolean',
      guarded: true,
      wide: true,
      help: 'Your name and the time are stored with the confirmation.',
    },
    { name: 'benign_background', label: 'Benign background traffic', type: 'select', required: true, options: BENIGN_BG, initial: () => 'unknown', guarded: true },
    { name: 'responsible_id', label: 'Responsible member', type: 'member', required: true, initial: (lk) => lk.me },
    { name: 'observations', label: 'Actual observations', type: 'textarea', help: 'What actually happened (kept separate from the planned settings).' },
    { name: 'outcome', label: 'Outcome', type: 'textarea', rows: 2 },
    { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
  ],
  validate: (v, _lk, original) => {
    const e: Record<string, string> = {};
    if (original && !ALLOWED_NEXT[original.status]?.includes(v.status as string)) {
      e.status = `A ${original.status} run cannot become ${v.status}.`;
    }
    if (!original && v.status === 'validated') e.status = 'A new run cannot start as validated. Record it as executed first.';
    if (v.started_at && v.ended_at && String(v.ended_at) <= String(v.started_at)) e.ended_at = 'End must be after start.';
    return e;
  },
  columns: (lk) => [
    { key: 'code', header: 'Run', render: (r) => <Mono className="text-muted">{r.code}</Mono>, sortValue: (r) => r.code, hideOnMobile: true },
    { key: 'date', header: 'Date', render: (r) => formatDate(r.experiment_date), sortValue: (r) => r.experiment_date },
    {
      key: 'attack',
      header: 'Attack',
      primary: true,
      render: (r) => (
        <span className="flex flex-col">
          <span className="font-medium">{r.attack_type}</span>
          <span className="text-xs text-muted">{[r.protocol, r.tool_name && `${r.tool_name} ${r.tool_version ?? ''}`].filter(Boolean).join(' · ')}</span>
        </span>
      ),
      sortValue: (r) => r.attack_type,
    },
    { key: 'int', header: 'Intensity', render: (r) => <StatusBadge value={r.intensity} />, sortValue: (r) => r.intensity },
    { key: 'phase', header: 'Phase', render: (r) => lk.phaseLabel(r.phase_code), hideOnMobile: true },
    {
      key: 'checks',
      header: 'Checks',
      render: (r) => (
        <span className="flex flex-wrap gap-1">
          <Badge tone={r.isolation_confirmed ? 'accent' : 'danger'}>{r.isolation_confirmed ? 'Isolated ✓' : 'Isolation ?'}</Badge>
          <Badge tone={r.benign_background === 'running' ? 'accent' : 'amber'}>Benign {r.benign_background === 'running' ? '✓' : '?'}</Badge>
          <Badge tone={r.capture_id ? 'accent' : 'amber'}>{r.capture_id ? 'Capture ✓' : 'No capture'}</Badge>
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge value={r.status} />, sortValue: (r) => r.status },
  ],
  related: (r, lk) => <RunRelated run={r} lk={lk} />,
};
