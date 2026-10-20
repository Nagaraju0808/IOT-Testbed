import { Link } from 'react-router-dom';
import { StatusBadge } from '@/components/ui/Badge';
import { Mono } from '@/components/ui/Layout';
import type { ResourceDef } from '@/features/resources/types';
import { DEVICE_STATUS } from '@/features/options';
import type { Device } from '@/types/db';
import { formatDateTime } from '@/utils/time';
import { DeviceRelated } from './DeviceRelated';

export const deviceDef: ResourceDef<Device> = {
  table: 'devices',
  title: 'Devices',
  singular: 'Device',
  path: '/devices',
  icon: 'device',
  eyebrow: 'Inventory · recorded status, not live monitoring',
  intro: 'Status values are what a team member last recorded. This app does not ping or monitor devices.',
  orderBy: 'name',
  ascending: true,
  describe: (d) => d.name,
  statusOf: (d) => d.recorded_status,
  search: (d) => [d.name, d.category, d.make_model, d.role, d.firmware_version, d.ip_identifier, d.mac_identifier, d.notes].join(' '),
  filters: [
    { name: 'category', label: 'Category', options: (lk) => [...new Set(lk.devices.map((d) => d.category))].sort().map((c) => ({ value: c, label: c })) },
    { name: 'recorded_status', label: 'Recorded status', options: () => DEVICE_STATUS },
  ],
  fields: [
    { name: 'category', label: 'Category', type: 'text', required: true, placeholder: 'e.g. Microcontroller, Router, SBC' },
    { name: 'name', label: 'Item name', type: 'text', required: true, placeholder: 'e.g. ESP32 #1 · DHT11 + LDR' },
    { name: 'make_model', label: 'Make and model', type: 'text' },
    { name: 'quantity', label: 'Quantity', type: 'integer', required: true, min: 1, max: 1000, initial: () => 1 },
    { name: 'role', label: 'Role', type: 'text', guarded: true, placeholder: 'e.g. MQTT broker, attack source node' },
    { name: 'firmware_version', label: 'Firmware version', type: 'text', mono: true, guarded: true },
    {
      name: 'ip_identifier',
      label: 'IP address or approved last-4 identifier',
      type: 'text',
      mono: true,
      guarded: true,
      help: 'Store only what the team approved (e.g. …:A3F1).',
    },
    { name: 'mac_identifier', label: 'MAC address or approved last-4 identifier', type: 'text', mono: true, guarded: true },
    {
      name: 'recorded_status',
      label: 'Recorded status',
      type: 'select',
      required: true,
      options: DEVICE_STATUS,
      initial: () => 'unknown',
      help: 'What you observed. Not a live connectivity check.',
    },
    { name: 'acquired_on', label: 'Acquisition / registration date', type: 'date' },
    {
      name: 'metric_capabilities',
      label: 'Impact metrics this device can provide',
      type: 'tags',
      wide: true,
      help: 'Comma-separated metric keys, e.g. cpu_utilization, ram_utilization, power_draw. Leave empty if unknown.',
    },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  validate: (v) => {
    const e: Record<string, string> = {};
    const q = v.quantity as number | null;
    if (q !== null && (q < 1 || !Number.isInteger(q))) e.quantity = 'Quantity must be a whole number of at least 1.';
    return e;
  },
  columns: (lk) => [
    { key: 'code', header: 'ID', render: (d) => <Mono className="text-muted">{d.code}</Mono>, sortValue: (d) => d.code, hideOnMobile: true },
    {
      key: 'name',
      header: 'Item',
      primary: true,
      render: (d) => (
        <span>
          <span className="font-medium">{d.name}</span>
          {d.quantity > 1 && <span className="ml-1.5 text-muted">×{d.quantity}</span>}
        </span>
      ),
      sortValue: (d) => d.name.toLowerCase(),
    },
    { key: 'category', header: 'Category', render: (d) => d.category, sortValue: (d) => d.category },
    { key: 'role', header: 'Role', render: (d) => d.role ?? '—', sortValue: (d) => d.role ?? '' },
    { key: 'fw', header: 'Firmware', render: (d) => <Mono>{d.firmware_version ?? '—'}</Mono>, hideOnMobile: true },
    { key: 'ip', header: 'IP', render: (d) => <Mono className="text-muted">{d.ip_identifier ?? '—'}</Mono>, sortValue: (d) => d.ip_identifier ?? '' },
    {
      key: 'status',
      header: 'Recorded status',
      render: (d) => (
        <span className="flex flex-col items-start gap-0.5">
          <StatusBadge value={d.recorded_status} />
          {d.status_recorded_at && <span className="text-[11px] text-muted">{formatDateTime(d.status_recorded_at, lk.tz, false)}</span>}
        </span>
      ),
      sortValue: (d) => d.recorded_status,
    },
  ],
  related: (d, lk) => <DeviceRelated device={d} lk={lk} />,
};

export function DeviceLink({ id, name }: { id: string; name: string }) {
  return (
    <Link to={`/devices/${id}`} className="no-underline">
      {name}
    </Link>
  );
}
