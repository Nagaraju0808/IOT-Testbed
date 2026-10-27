/**
 * Page definitions for the four editable sheets. Columns and CSV headers
 * follow the spreadsheets' column order.
 */
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Mono } from '@/components/ui/Layout';
import { ACTION_OPTIONS, CHECK_OPTIONS, DEVICE_STATUS, METHOD_OPTIONS, SCRIPTED, YES_NO } from '@/features/options';
import type { ResourceDef } from '@/features/resources/types';
import type { ChecklistEntry, Device, DeviceMapEntry, RunLogEntry } from '@/types/db';
import { formatDate, isoToLocalInput } from '@/utils/time';
import { ALEXA_QUERIES, CHECKS } from './data';
import { CodeContext, SlotContext } from './context';

/** YYYY-MM-DD -> DD-MM-YYYY (the sheets' date format). */
export const sheetDate = (d: string | null | undefined) => (d ? d.split('-').reverse().join('-') : '');
const nowTime = (tz: string) => isoToLocalInput(new Date().toISOString(), tz).slice(11, 16) + ':' + String(new Date().getSeconds()).padStart(2, '0');
const today = (tz: string) => new Date().toLocaleDateString('en-CA', { timeZone: tz });

/* -------------------------------------------------------- Device Tracker */

export const deviceDef: ResourceDef<Device> = {
  table: 'devices',
  title: 'Device Tracker',
  singular: 'Device',
  path: '/devices',
  icon: 'device',
  eyebrow: 'IoT DDoS Testbed — Device Tracker',
  orderBy: 'serial_no',
  ascending: true,
  describe: (d) => d.name,
  search: (d) => [d.serial_no, d.category, d.name, d.make_model, d.role, d.firmware_version, d.ip_identifier, d.mac_identifier, d.notes].join(' '),
  filters: [
    { name: 'recorded_status', label: 'Status', options: () => DEVICE_STATUS },
  ],
  fields: [
    { name: 'serial_no', label: 'S.No', type: 'integer', min: 1, help: 'Must be unique.' },
    { name: 'category', label: 'Category', type: 'text', required: true, placeholder: 'e.g. Laptop, Camera, Board' },
    { name: 'name', label: 'Item / Device', type: 'text', required: true },
    { name: 'make_model', label: 'Make / Model', type: 'text' },
    { name: 'quantity', label: 'Qty', type: 'integer', required: true, min: 1, max: 1000, initial: () => 1 },
    { name: 'role', label: 'Role in testbed', type: 'text' },
    { name: 'firmware_version', label: 'Firmware', type: 'text', mono: true },
    { name: 'ip_identifier', label: 'IP last4', type: 'text', mono: true },
    { name: 'mac_identifier', label: 'MAC last4', type: 'text', mono: true },
    { name: 'recorded_status', label: 'Status', type: 'select', required: true, options: DEVICE_STATUS, initial: () => 'unknown' },
    { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
  ],
  columns: () => [
    { key: 'sno', header: 'S.No', className: 'text-right', render: (d) => <Mono className="text-muted">{d.serial_no ?? '—'}</Mono>, sortValue: (d) => d.serial_no, hideOnMobile: true },
    { key: 'cat', header: 'Category', render: (d) => d.category, sortValue: (d) => d.category },
    {
      key: 'name',
      header: 'Item / Device',
      primary: true,
      render: (d) => (
        <span className="flex flex-col">
          <span className="font-medium">{d.name}</span>
          <span className="text-[13px] text-muted">{d.make_model}</span>
        </span>
      ),
      sortValue: (d) => d.name.toLowerCase(),
    },
    { key: 'qty', header: 'Qty', className: 'text-right', render: (d) => <Mono>{d.quantity}</Mono>, sortValue: (d) => d.quantity },
    { key: 'role', header: 'Role in testbed', render: (d) => d.role ?? '—', sortValue: (d) => d.role ?? '' },
    { key: 'fw', header: 'Firmware', render: (d) => <Mono className="break-all">{d.firmware_version ?? '—'}</Mono>, hideOnMobile: true },
    { key: 'ip', header: 'IP last4', className: 'text-right', render: (d) => <Mono>{d.ip_identifier ?? '—'}</Mono> },
    { key: 'mac', header: 'MAC last4', className: 'text-right', render: (d) => <Mono>{d.mac_identifier ?? '—'}</Mono> },
    { key: 'status', header: 'Status', render: (d) => <StatusBadge value={d.recorded_status} />, sortValue: (d) => d.recorded_status },
    { key: 'notes', header: 'Notes', render: (d) => <span className="line-clamp-2 text-ink-3">{d.notes ?? ''}</span>, hideOnMobile: true },
  ],
  csv: () => [
    { header: 'S.No', value: (d) => d.serial_no },
    { header: 'Category', value: (d) => d.category },
    { header: 'Item / Device', value: (d) => d.name },
    { header: 'Make / Model', value: (d) => d.make_model },
    { header: 'Qty', value: (d) => d.quantity },
    { header: 'Role in testbed', value: (d) => d.role },
    { header: 'Firmware', value: (d) => d.firmware_version },
    { header: 'IP last4', value: (d) => d.ip_identifier },
    { header: 'MAC last4', value: (d) => d.mac_identifier },
    { header: 'Status', value: (d) => DEVICE_STATUS.find((s) => s.value === d.recorded_status)?.label },
    { header: 'Notes', value: (d) => d.notes },
  ],
};

/* ------------------------------------------------------------ Device map */

export const deviceMapDef: ResourceDef<DeviceMapEntry> = {
  table: 'device_map',
  title: 'Device Map',
  singular: 'Device code',
  path: '/device-map',
  icon: 'config',
  eyebrow: 'Which device is which · codes used in the Run log',
  orderBy: 'created_at',
  ascending: true,
  describe: (d) => `${d.code} · ${d.device}`,
  aside: (d) => <CodeContext row={d} />,
  search: (d) => [d.code, d.device, d.ip, d.mac, d.role, d.firmware, d.notes].join(' '),
  filters: [{ name: 'role', label: 'Role', options: (lk) => [...new Set(lk.deviceMap.map((d) => d.role).filter(Boolean) as string[])].sort().map((r) => ({ value: r, label: r })) }],
  fields: [
    { name: 'device', label: 'Device', type: 'text', required: true },
    {
      name: 'code',
      label: 'Code',
      type: 'text',
      required: true,
      mono: true,
      fixedAfterCreate: true,
      help: 'Short code used in the Run log, e.g. CAM, ECHO, ESP1. Capital letters/digits. Cannot be changed later.',
    },
    { name: 'ip', label: 'IP', type: 'text', mono: true },
    { name: 'mac', label: 'MAC', type: 'text', mono: true },
    { name: 'role', label: 'Role', type: 'text', placeholder: 'Infrastructure, Target, Benign-only, DIY node, EXCLUDED…' },
    { name: 'firmware', label: 'Firmware', type: 'text', mono: true },
    { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
  ],
  validate: (v, lk, original) => {
    const e: Record<string, string> = {};
    const code = String(v.code ?? '');
    if (!original) {
      if (!/^[A-Z0-9_-]{1,16}$/.test(code)) e.code = 'Use 1–16 capital letters, digits, - or _.';
      else if (lk.deviceByCode.has(code)) e.code = 'This code is already used.';
    }
    return e;
  },
  columns: () => [
    { key: 'device', header: 'Device', primary: true, render: (d) => <span className="font-medium">{d.device}</span>, sortValue: (d) => d.device },
    { key: 'code', header: 'Code', render: (d) => <span className="font-mono text-[13px] font-medium">{d.code}</span>, sortValue: (d) => d.code },
    { key: 'ip', header: 'IP', className: 'text-right', render: (d) => <Mono>{d.ip ?? '—'}</Mono> },
    { key: 'mac', header: 'MAC', render: (d) => <Mono className="text-muted">{d.mac ?? ''}</Mono>, hideOnMobile: true },
    { key: 'role', header: 'Role', render: (d) => (d.role === 'EXCLUDED' ? <Badge tone="danger">EXCLUDED</Badge> : d.role ?? ''), sortValue: (d) => d.role ?? '' },
    { key: 'fw', header: 'Firmware', className: 'text-right', render: (d) => <Mono>{d.firmware ?? '—'}</Mono>, hideOnMobile: true },
    { key: 'notes', header: 'Notes', render: (d) => <span className="line-clamp-2 text-ink-3">{d.notes ?? ''}</span>, hideOnMobile: true },
  ],
  csv: () => [
    { header: 'Device', value: (d) => d.device },
    { header: 'Code', value: (d) => d.code },
    { header: 'IP', value: (d) => d.ip },
    { header: 'MAC', value: (d) => d.mac },
    { header: 'Role', value: (d) => d.role },
    { header: 'Firmware', value: (d) => d.firmware },
    { header: 'Notes', value: (d) => d.notes },
  ],
};

/* --------------------------------------------------------------- Run log */

const queryLabel = (n: number | null) => {
  const q = ALEXA_QUERIES.find((x) => x.no === n);
  return q ? `#${q.no} — ${q.query}` : '';
};

export const runLogDef: ResourceDef<RunLogEntry> = {
  table: 'run_log',
  title: 'Run Log',
  singular: 'Event',
  path: '/run-log',
  icon: 'report',
  eyebrow: 'One row per event · ground truth for dataset labels',
  intro: 'Log the ACTUAL start and end time (24-hour, HH:MM:SS from a phone with automatic network time). Unscripted events too: set Scripted? = No.',
  orderBy: 'event_date',
  sort: (a, b) => b.event_date.localeCompare(a.event_date) || b.start_time.localeCompare(a.start_time),
  dateField: 'event_date',
  memberField: 'operator_id',
  describe: (r) => `${r.code} · ${r.device_code} · ${r.action}`,
  aside: (r) => <SlotContext row={r} />,
  search: (r) => [r.device_code, r.device_name, r.action, r.method, r.notes].join(' '),
  filters: [
    { name: 'device_code', label: 'Device', options: (lk) => lk.deviceMap.map((d) => ({ value: d.code, label: `${d.code} — ${d.device}` })) },
    { name: 'action', label: 'Action', options: () => ACTION_OPTIONS },
    { name: 'scripted', label: 'Scripted?', options: () => SCRIPTED },
  ],
  fields: [
    { name: 'event_date', label: 'Date', type: 'date', required: true, initial: (lk) => today(lk.tz) },
    { name: 'start_time', label: 'Start time', type: 'time', required: true, initial: (lk) => nowTime(lk.tz) },
    { name: 'end_time', label: 'End time', type: 'time' },
    { name: 'device_code', label: 'Device code', type: 'ref', refTable: 'device_map', required: true, help: 'The device name is filled in from the Device map.' },
    { name: 'action', label: 'Action', type: 'select', required: true, options: ACTION_OPTIONS },
    { name: 'method', label: 'Method', type: 'select', options: METHOD_OPTIONS },
    { name: 'scripted', label: 'Scripted?', type: 'select', options: SCRIPTED, initial: () => 'true' },
    {
      name: 'alexa_query_no',
      label: 'Query # (Alexa)',
      type: 'select',
      options: ALEXA_QUERIES.map((q) => ({ value: String(q.no), label: `#${q.no} — ${q.query}` })),
      showIf: (v) => v.device_code === 'ECHO' || v.action === 'Voice query',
    },
    { name: 'operator_id', label: 'Operator', type: 'member', required: true, initial: (lk) => lk.me },
    { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
  ],
  validate: (v): Record<string, string> => (v.end_time && v.start_time && String(v.end_time) < String(v.start_time) ? { end_time: 'End time cannot be before the start time.' } : {}),
  columns: (lk) => [
    { key: 'id', header: 'Event ID', render: (r) => <Mono className="text-muted">{r.code}</Mono>, sortValue: (r) => r.code },
    { key: 'date', header: 'Date', render: (r) => <Mono className="whitespace-nowrap">{r.event_date}</Mono>, sortValue: (r) => r.event_date },
    { key: 'start', header: 'Start', render: (r) => <Mono>{r.start_time.slice(0, 8)}</Mono>, sortValue: (r) => `${r.event_date} ${r.start_time}` },
    { key: 'end', header: 'End', render: (r) => <Mono>{r.end_time?.slice(0, 8) ?? ''}</Mono> },
    {
      key: 'device',
      header: 'Device',
      primary: true,
      render: (r) => (
        <span className="flex flex-col">
          <span>
            <span className="mr-2 font-mono text-[13px] font-medium">{r.device_code}</span><span>{r.action}</span>
          </span>
          <span className="text-xs text-muted">{r.device_name}</span>
        </span>
      ),
      sortValue: (r) => r.device_code,
    },
    { key: 'method', header: 'Method', render: (r) => <span className="whitespace-nowrap">{r.method ?? ''}</span>, hideOnMobile: true },
    { key: 'scripted', header: 'Scripted?', render: (r) => (r.scripted === null ? '' : r.scripted ? 'Yes' : <Badge tone="amber">No</Badge>) },
    { key: 'q', header: 'Query #', render: (r) => (r.alexa_query_no ? <span title={queryLabel(r.alexa_query_no)}>#{r.alexa_query_no}</span> : ''), hideOnMobile: true },
    { key: 'op', header: 'Operator', render: (r) => lk.memberName(r.operator_id), hideOnMobile: true },
    { key: 'notes', header: 'Notes', render: (r) => <span className="line-clamp-2 text-ink-3">{r.notes ?? ''}</span>, hideOnMobile: true },
  ],
  csv: (lk) => [
    { header: 'Event ID', value: (r) => r.code },
    { header: 'Date (DD-MM-YYYY)', value: (r) => sheetDate(r.event_date) },
    { header: 'Start time', value: (r) => r.start_time?.slice(0, 8) },
    { header: 'End time', value: (r) => r.end_time?.slice(0, 8) },
    { header: 'Device code', value: (r) => r.device_code },
    { header: 'Device name', value: (r) => r.device_name },
    { header: 'Action', value: (r) => r.action },
    { header: 'Method', value: (r) => r.method },
    { header: 'Scripted?', value: (r) => (r.scripted === null ? '' : r.scripted ? 'Yes' : 'No') },
    { header: 'Query # (Alexa)', value: (r) => r.alexa_query_no },
    { header: 'Operator', value: (r) => (r.operator_id ? lk.memberName(r.operator_id) : '') },
    { header: 'Notes', value: (r) => r.notes },
  ],
};

/* ------------------------------------------------------- Daily checklist */

export const CHECK_KEYS = CHECKS.filter((c) => c.kind === 'check').map((c) => c.key) as (keyof ChecklistEntry)[];

/** "Checks done" column: number of checks marked Done (out of 8). */
export function checksDone(c: ChecklistEntry): number {
  return CHECK_KEYS.filter((k) => c[k] === 'done').length;
}

export function checklistDef(rowsPerDay: Map<string, number>): ResourceDef<ChecklistEntry> {
  const rowsFor = (c: ChecklistEntry) => rowsPerDay.get(c.check_date) ?? 0;
  return {
    table: 'daily_checklist',
    title: 'Daily Checklist',
    singular: 'Day',
    path: '/checklist',
    icon: 'validation',
    eyebrow: 'Evidence to save every day',
    orderBy: 'check_date',
    dateField: 'check_date',
    describe: (c) => `Day ${c.day_no ?? '—'} · ${formatDate(c.check_date)}`,
    search: (c) => [c.day_no, c.check_date, c.issues_notes].join(' '),
    fields: [
      { name: 'day_no', label: 'Day', type: 'integer', min: 1 },
      { name: 'check_date', label: 'Date', type: 'date', required: true, initial: (lk) => today(lk.tz) },
      ...CHECKS.map((c) => ({ name: c.key, label: c.label, type: 'select' as const, options: c.kind === 'yesno' ? YES_NO : CHECK_OPTIONS })),
      { name: 'issues_notes', label: 'Issues / notes', type: 'textarea' as const, rows: 3 },
    ],
    overviewExtra: (c) => (
      <p className="border-t border-line pt-4 text-sm text-ink-2">
        Run log rows that day: <b>{rowsFor(c)}</b> · Checks done: <b>{checksDone(c)} / {CHECK_KEYS.length}</b>
      </p>
    ),
    columns: () => [
      { key: 'day', header: 'Day', render: (c) => c.day_no ?? '—', sortValue: (c) => c.day_no },
      { key: 'date', header: 'Date', primary: true, render: (c) => <Mono className="whitespace-nowrap font-medium">{c.check_date}</Mono>, sortValue: (c) => c.check_date },
      {
        key: 'done',
        header: 'Checks done',
        render: (c) => {
          const n = checksDone(c);
          return <Badge tone={n === CHECK_KEYS.length ? 'accent' : n === 0 ? 'neutral' : 'amber'}>{n} / {CHECK_KEYS.length}</Badge>;
        },
        sortValue: (c) => checksDone(c),
      },
      {
        key: 'issues',
        header: 'Issues',
        render: (c) => {
          const n = CHECK_KEYS.filter((k) => c[k] === 'issue').length;
          return n ? <Badge tone="danger">{n} issue{n > 1 ? 's' : ''}</Badge> : '';
        },
      },
      { key: 'unknown', header: 'Unknown device?', render: (c) => (c.unknown_device === 'yes' ? <Badge tone="danger">Yes</Badge> : c.unknown_device === 'no' ? 'No' : '') },
      { key: 'rows', header: 'Run log rows', className: 'text-right', render: (c) => <Mono>{rowsFor(c)}</Mono>, sortValue: (c) => rowsFor(c) },
      { key: 'notes', header: 'Issues / notes', render: (c) => <span className="line-clamp-2 text-ink-3">{c.issues_notes ?? ''}</span>, hideOnMobile: true },
    ],
    csv: () => [
      { header: 'Day', value: (c) => c.day_no },
      { header: 'Date', value: (c) => sheetDate(c.check_date) },
      ...CHECKS.map((k) => ({
        header: k.label,
        value: (c: ChecklistEntry) => {
          const v = c[k.key as keyof ChecklistEntry] as string | null;
          return [...CHECK_OPTIONS, ...YES_NO].find((o) => o.value === v)?.label ?? '';
        },
      })),
      { header: 'Run log rows today', value: (c) => rowsFor(c) },
      { header: 'Checks done', value: (c) => checksDone(c) },
      { header: 'Issues / notes', value: (c) => c.issues_notes },
    ],
  };
}
