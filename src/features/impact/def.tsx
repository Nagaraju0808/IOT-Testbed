import { StatusBadge } from '@/components/ui/Badge';
import { Mono } from '@/components/ui/Layout';
import { AVAILABILITY, CONDITION } from '@/features/options';
import type { ResourceDef } from '@/features/resources/types';
import type { ImpactMeasurement } from '@/types/db';
import { formatDateTime } from '@/utils/time';

export const impactDef: ResourceDef<ImpactMeasurement> = {
  table: 'impact_measurements',
  title: 'Device impact',
  singular: 'Impact measurement',
  path: '/impact',
  icon: 'impact',
  eyebrow: 'Only metrics the hardware actually provides',
  intro: 'Missing values are never zero: record a metric as “unavailable” or “not measured” instead.',
  orderBy: 'created_at',
  dateField: 'measured_from',
  memberField: 'responsible_id',
  describe: (m, lk) => `${lk.metricByKey.get(m.metric_key)?.label ?? m.metric_key} · ${lk.deviceName(m.device_id)}`,
  statusOf: (m) => m.condition,
  search: (m, lk) => [m.metric_key, lk.deviceName(m.device_id), m.method, m.notes, m.evidence, m.unit].join(' '),
  filters: [
    { name: 'condition', label: 'Condition', options: () => CONDITION },
    { name: 'availability', label: 'Availability', options: () => AVAILABILITY },
    { name: 'device_id', label: 'Device', options: (lk) => lk.devices.map((d) => ({ value: d.id, label: d.name })) },
    { name: 'metric_key', label: 'Metric', options: (lk) => lk.metrics.map((m) => ({ value: m.key, label: m.label })) },
  ],
  fields: [
    { name: 'device_id', label: 'Source device', type: 'device', required: true },
    {
      name: 'metric_key',
      label: 'Metric',
      type: 'select',
      required: true,
      options: (lk, v) => {
        const dev = v.device_id ? lk.deviceById.get(v.device_id as string) : undefined;
        const caps = dev?.metric_capabilities ?? [];
        return lk.metrics.map((m) => ({
          value: m.key,
          label: caps.length && !caps.includes(m.key) && m.key !== 'other' ? `${m.label} (not listed for this device)` : m.label,
        }));
      },
      help: 'Device capabilities are configured on the device record.',
    },
    { name: 'condition', label: 'Condition', type: 'select', required: true, options: CONDITION, initial: () => 'experimental' },
    { name: 'availability', label: 'Availability', type: 'select', required: true, options: AVAILABILITY, initial: () => 'measured' },
    { name: 'value', label: 'Value', type: 'number', required: (v) => v.availability === 'measured', showIf: (v) => v.availability === 'measured' },
    {
      name: 'unit',
      label: 'Unit',
      type: 'select',
      required: (v) => v.availability === 'measured',
      showIf: (v) => v.availability === 'measured',
      options: (lk, v) => {
        const units = lk.metricByKey.get(v.metric_key as string)?.allowed_units ?? [];
        const list = units.length ? units : ['ms', 's', '%', 'count', 'W', 'mW', 'MB', 'per_min', 'score'];
        return list.map((u) => ({ value: u, label: u }));
      },
    },
    { name: 'run_id', label: 'Attack run', type: 'ref', refTable: 'attack_runs', required: (v) => v.condition === 'experimental' && !v.capture_id },
    { name: 'capture_id', label: 'Capture', type: 'ref', refTable: 'captures' },
    { name: 'measured_from', label: 'Measurement start', type: 'datetime' },
    { name: 'measured_to', label: 'Measurement end', type: 'datetime' },
    { name: 'sampling_interval_s', label: 'Sampling interval (seconds)', type: 'number', min: 0 },
    { name: 'method', label: 'Measurement method', type: 'text', placeholder: 'e.g. mosquitto_sub timestamps, top -b -d 1, plug app export' },
    { name: 'responsible_id', label: 'Responsible member', type: 'member', required: true, initial: (lk) => lk.me },
    { name: 'evidence', label: 'Supporting evidence', type: 'textarea', rows: 2, help: 'File paths or references; attach screenshots in the Files tab.' },
    { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
  ],
  validate: (v, lk) => {
    const e: Record<string, string> = {};
    if (v.measured_from && v.measured_to && String(v.measured_to) <= String(v.measured_from)) e.measured_to = 'End must be after start.';
    if (v.availability === 'measured' && v.unit) {
      const allowed = lk.metricByKey.get(v.metric_key as string)?.allowed_units ?? [];
      if (allowed.length && !allowed.includes(v.unit as string)) e.unit = `Allowed units: ${allowed.join(', ')}`;
    }
    if (v.condition === 'experimental' && !v.run_id && !v.capture_id) e.run_id = 'Experimental observations must reference a run or capture.';
    return e;
  },
  columns: (lk) => [
    { key: 'code', header: 'ID', render: (m) => <Mono className="text-muted">{m.code}</Mono>, sortValue: (m) => m.code, hideOnMobile: true },
    { key: 'metric', header: 'Metric', primary: true, render: (m) => lk.metricByKey.get(m.metric_key)?.label ?? m.metric_key, sortValue: (m) => m.metric_key },
    { key: 'device', header: 'Device', render: (m) => lk.deviceName(m.device_id), sortValue: (m) => lk.deviceName(m.device_id) },
    {
      key: 'value',
      header: 'Value',
      render: (m) => (m.availability === 'measured' ? <Mono>{`${m.value} ${m.unit ?? ''}`}</Mono> : <StatusBadge value={m.availability} />),
      sortValue: (m) => m.value,
    },
    { key: 'cond', header: 'Condition', render: (m) => <StatusBadge value={m.condition} />, sortValue: (m) => m.condition },
    { key: 'run', header: 'Run', render: (m) => (m.run_id ? lk.runById.get(m.run_id)?.code ?? '—' : '—'), hideOnMobile: true },
    { key: 'when', header: 'Measured', render: (m) => formatDateTime(m.measured_from, lk.tz, false), sortValue: (m) => m.measured_from ?? '', hideOnMobile: true },
  ],
};
