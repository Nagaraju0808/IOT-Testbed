/**
 * Page definitions for the editable tables. Columns and CSV headers follow
 * the spreadsheets' column order.
 */
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Mono } from '@/components/ui/Layout';
import { ACTION_OPTIONS, CHECK_OPTIONS, DEVICE_STATUS, METHOD_OPTIONS, SCRIPTED, YES_NO } from '@/features/options';
import type { FieldDef, ResourceDef } from '@/features/resources/types';
import { scheduleLabel, type Lookups } from '@/hooks/useLookups';
import type { ActivitySchedule, ChecklistEntry, Device, DeviceMapEntry, RunLogEntry } from '@/types/db';
import { formatDate, todayInTz } from '@/utils/time';
import { ALEXA_QUERIES, CHECKS, SCHEDULE_METHODS } from './data';
import { CodeContext, SlotContext } from './context';

/** YYYY-MM-DD -> DD-MM-YYYY (the sheets' date format). */
export const sheetDate = (d: string | null | undefined) => (d ? d.split('-').reverse().join('-') : '');

/** Current wall-clock time in tz, HH:MM:SS. */
export const nowHms = (tz: string, at: Date = new Date()) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(at);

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
  search: (d) => [d.serial_no, d.map_code, d.category, d.name, d.make_model, d.role, d.firmware_version, d.ip_identifier, d.mac_identifier, d.notes].join(' '),
  filters: [
    { name: 'recorded_status', label: 'Status', options: () => DEVICE_STATUS },
  ],
  fields: [
    { name: 'serial_no', label: 'S.No', type: 'integer', min: 1, help: 'Must be unique.' },
    { name: 'category', label: 'Category', type: 'text', required: true, placeholder: 'e.g. Laptop, Camera, Board' },
    { name: 'name', label: 'Item / Device', type: 'text', required: true },
    { name: 'make_model', label: 'Make / Model', type: 'text' },
    { name: 'map_code', label: 'Device map code', type: 'ref', refTable: 'device_map', help: 'Links this device to its Device map row, so the two can be checked for the same IP and firmware.' },
    { name: 'quantity', label: 'Qty', type: 'integer', required: true, min: 1, max: 1000, initial: () => 1 },
    { name: 'role', label: 'Role in testbed', type: 'text' },
    { name: 'firmware_version', label: 'Firmware', type: 'text', mono: true },
    { name: 'ip_identifier', label: 'IP', type: 'text', mono: true },
    { name: 'mac_identifier', label: 'MAC', type: 'text', mono: true },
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
    { key: 'code', header: 'Code', render: (d) => <Mono className="font-medium">{d.map_code ?? ''}</Mono>, sortValue: (d) => d.map_code ?? '' },
    { key: 'qty', header: 'Qty', className: 'text-right', render: (d) => <Mono>{d.quantity}</Mono>, sortValue: (d) => d.quantity, hideOnMobile: true },
    { key: 'role', header: 'Role in testbed', render: (d) => d.role ?? '—', sortValue: (d) => d.role ?? '' },
    { key: 'fw', header: 'Firmware', render: (d) => <Mono className="break-all">{d.firmware_version ?? '—'}</Mono>, hideOnMobile: true },
    { key: 'ip', header: 'IP', className: 'text-right', render: (d) => <Mono>{d.ip_identifier ?? '—'}</Mono> },
    { key: 'mac', header: 'MAC', className: 'text-right', render: (d) => <Mono>{d.mac_identifier ?? '—'}</Mono>, hideOnMobile: true },
    { key: 'status', header: 'Status', render: (d) => <StatusBadge value={d.recorded_status} />, sortValue: (d) => d.recorded_status },
    { key: 'notes', header: 'Notes', render: (d) => <span className="line-clamp-2 text-ink-3">{d.notes ?? ''}</span>, hideOnMobile: true },
  ],
  csv: () => [
    { header: 'S.No', value: (d) => d.serial_no },
    { header: 'Category', value: (d) => d.category },
    { header: 'Item / Device', value: (d) => d.name },
    { header: 'Make / Model', value: (d) => d.make_model },
    { header: 'Device map code', value: (d) => d.map_code },
    { header: 'Qty', value: (d) => d.quantity },
    { header: 'Role in testbed', value: (d) => d.role },
    { header: 'Firmware', value: (d) => d.firmware_version },
    { header: 'IP', value: (d) => d.ip_identifier },
    { header: 'MAC', value: (d) => d.mac_identifier },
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

/* ------------------------------------------------------- Activity schedule */

const ACTIVE = [
  { value: 'true', label: 'Active' },
  { value: 'false', label: 'Not active' },
];
export const methodLabel = (m: string) => SCHEDULE_METHODS.find((x) => x.value === m)?.label ?? m;

export const scheduleDef: ResourceDef<ActivitySchedule> = {
  table: 'activity_schedule',
  title: 'Schedule',
  singular: 'Activity',
  path: '/schedule',
  icon: 'schedule',
  eyebrow: 'Planned activities of the benign run',
  orderBy: 'planned_time',
  ascending: true,
  reasonOnEdit: true,
  describe: (s) => scheduleLabel(s),
  search: (s) => [s.day_type, s.planned_time, s.activity_key, s.description, s.device_codes.join(' '), s.notes].join(' '),
  fields: [
    { name: 'run_date', label: 'Date', type: 'date', required: true, initial: (lk) => todayInTz(lk.tz) },
    { name: 'planned_time', label: 'Planned time', type: 'time', required: true },
    { name: 'activity_key', label: 'Activity key', type: 'text', required: true, mono: true, placeholder: 'PLUG, CAM, ALEXA…', help: 'Capital letters, digits and _. Events of the same key are counted together on the Progress page.' },
    { name: 'method', label: 'Method', type: 'select', required: true, options: SCHEDULE_METHODS },
    { name: 'description', label: 'What to do', type: 'text', required: true, wide: true },
    { name: 'device_codes', label: 'Devices', type: 'codes', required: true, wide: true, help: 'Codes from the Device map.' },
    { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
    { name: 'active', label: 'Active', type: 'select', required: true, options: ACTIVE, initial: () => 'true' },
    { name: 'sort_order', label: 'Sort order', type: 'integer', initial: () => 0 },
  ],
  validate: (v): Record<string, string> => (/^[A-Z0-9_]{1,32}$/.test(String(v.activity_key ?? '')) ? {} : { activity_key: 'Use capital letters, digits and _ (max 32).' }),
  columns: () => [
    { key: 'time', header: 'Time', render: (s) => <Mono>{s.planned_time.slice(0, 5)}</Mono>, sortValue: (s) => s.planned_time },
    { key: 'key', header: 'Activity', primary: true, render: (s) => <Mono className="font-medium">{s.activity_key}</Mono> },
    { key: 'desc', header: 'What to do', render: (s) => s.description },
    { key: 'dev', header: 'Devices', render: (s) => <Mono className="text-ink-3">{s.device_codes.join(' ')}</Mono> },
    { key: 'method', header: 'Method', render: (s) => methodLabel(s.method), hideOnMobile: true },
  ],
  csv: () => [
    { header: 'Code', value: (s) => s.code },
    { header: 'Date', value: (s) => s.run_date },
    { header: 'Planned time', value: (s) => s.planned_time.slice(0, 5) },
    { header: 'Activity key', value: (s) => s.activity_key },
    { header: 'Description', value: (s) => s.description },
    { header: 'Devices', value: (s) => s.device_codes.join(' ') },
    { header: 'Method', value: (s) => s.method },
    { header: 'Active', value: (s) => (s.active ? 'yes' : 'no') },
    { header: 'Notes', value: (s) => s.notes },
  ],
};

/* --------------------------------------------------------------- Run log */

const toMin = (t: string) => {
  const [h, m, s] = t.split(':').map(Number);
  return h * 60 + (m || 0) + (s || 0) / 60;
};

/** Planned activities of one date, in time order, for the Schedule row field. */
export function scheduleOptions(lk: Lookups, date: string, current: string | null) {
  const rows = lk.schedule
    .filter((s) => s.run_date === date && !s.deleted_at)
    .sort((a, b) => a.planned_time.localeCompare(b.planned_time) || a.sort_order - b.sort_order);
  const options = rows.map((s) => ({ value: s.id, label: `${s.planned_time.slice(0, 5)} · ${s.activity_key} · ${s.description}` }));
  // an event moved to another date keeps showing the row it is linked to
  const linked = current && !rows.some((s) => s.id === current) ? lk.scheduleById.get(current) : undefined;
  if (linked) options.unshift({ value: linked.id, label: `${linked.run_date} ${linked.planned_time.slice(0, 5)} · ${linked.activity_key} · ${linked.description}` });
  return options;
}

/**
 * The planned activity an event at `time` most likely belongs to: the closest
 * planned time on that date, within an hour (pure, unit-tested).
 */
export function nearestScheduleRow(schedule: ActivitySchedule[], date: string, time: string): string | null {
  if (!date || !/^\d{2}:\d{2}/.test(time)) return null;
  const t = toMin(time);
  let best: ActivitySchedule | null = null;
  for (const s of schedule) {
    if (s.run_date !== date || s.deleted_at || !s.active) continue;
    const d = Math.abs(toMin(s.planned_time) - t);
    if (d <= 60 && (!best || d < Math.abs(toMin(best.planned_time) - t))) best = s;
  }
  return best?.id ?? null;
}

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
  intro: 'Times are IST with seconds. Scripted activities are fastest to log from the Today page; unscripted events need a note.',
  orderBy: 'event_date',
  sort: (a, b) => b.event_date.localeCompare(a.event_date) || b.start_time.localeCompare(a.start_time),
  dateField: 'event_date',
  memberField: 'operator_id',
  describe: (r) => `${r.code} · ${r.device_codes.join(' + ')} · ${r.action}`,
  aside: (r) => <SlotContext row={r} />,
  search: (r) => [r.device_codes.join(' '), r.device_name, r.action, r.method, r.activity_key, r.notes].join(' '),
  filters: [
    {
      name: 'device_codes',
      label: 'Device',
      options: (lk) => lk.deviceMap.map((d) => ({ value: d.code, label: `${d.code} — ${d.device}` })),
      test: (row, v) => ((row.device_codes as string[] | null) ?? [String(row.device_code)]).includes(v),
    },
    { name: 'scripted', label: 'Scripted?', options: () => SCRIPTED },
    {
      name: 'activity_key',
      label: 'Activity',
      options: (lk) => [...new Set(lk.schedule.map((s) => s.activity_key)), 'SMOKE_TEST'].sort().map((k) => ({ value: k, label: k })),
    },
    { name: 'action', label: 'Action', options: () => ACTION_OPTIONS },
  ],
  fields: [
    { name: 'event_date', label: 'Date', type: 'date', required: true, initial: (lk) => todayInTz(lk.tz) },
    { name: 'start_time', label: 'Start time (IST)', type: 'time', required: true, initial: (lk) => nowHms(lk.tz) },
    { name: 'end_time', label: 'End time (IST)', type: 'time' },
    { name: 'device_codes', label: 'Devices', type: 'codes', required: true, wide: true, help: 'Every device involved. The names are filled in from the Device map.' },
    {
      name: 'action',
      label: 'Action',
      type: 'select',
      required: true,
      // a scheduled activity is logged with its description as the action
      options: (_lk, v) => (v.action && !ACTION_OPTIONS.some((o) => o.value === v.action) ? [{ value: String(v.action), label: String(v.action) }, ...ACTION_OPTIONS] : ACTION_OPTIONS),
    },
    { name: 'method', label: 'Method', type: 'select', options: METHOD_OPTIONS },
    { name: 'scripted', label: 'Scripted?', type: 'select', required: true, options: SCRIPTED, initial: () => 'true' },
    {
      name: 'schedule_id',
      label: 'Schedule row',
      type: 'select',
      wide: true,
      placeholder: '— none (unscripted) —',
      options: (lk, v) => scheduleOptions(lk, String(v.event_date ?? ''), v.schedule_id ? String(v.schedule_id) : null),
      suggest: (lk, v) => (v.scripted === 'false' ? null : nearestScheduleRow(lk.schedule, String(v.event_date ?? ''), String(v.start_time ?? ''))),
      help: "The planned activity of that date. Picked automatically: the one closest to the start time (change it if that's wrong). Empty for unscripted events.",
    },
    {
      name: 'alexa_query_no',
      label: 'Query # (Alexa)',
      type: 'select',
      options: ALEXA_QUERIES.map((q) => ({ value: String(q.no), label: `#${q.no} — ${q.query}` })),
      showIf: (v) => (Array.isArray(v.device_codes) && v.device_codes.includes('ECHO')) || v.action === 'Voice query',
    },
    { name: 'operator_id', label: 'Operator', type: 'member', required: true, initial: (lk) => lk.me },
    { name: 'notes', label: 'Notes', type: 'textarea', rows: 2, required: (v) => v.scripted === 'false', help: 'Required for an unscripted event: what happened and why.' },
  ],
  validate: (v): Record<string, string> => (v.end_time && v.start_time && String(v.end_time) < String(v.start_time) ? { end_time: 'End time cannot be before the start time.' } : {}),
  columns: (lk) => [
    { key: 'id', header: 'Event ID', render: (r) => <Mono className="text-muted">{r.code}</Mono>, sortValue: (r) => r.code, hideOnMobile: true },
    { key: 'date', header: 'Date', render: (r) => <Mono className="whitespace-nowrap">{r.event_date}</Mono>, sortValue: (r) => r.event_date },
    { key: 'start', header: 'Start', render: (r) => <Mono>{r.start_time.slice(0, 8)}</Mono>, sortValue: (r) => `${r.event_date} ${r.start_time}` },
    { key: 'end', header: 'End', render: (r) => <Mono>{r.end_time?.slice(0, 8) ?? ''}</Mono> },
    {
      key: 'device',
      header: 'Devices · action',
      primary: true,
      render: (r) => (
        <span className="flex flex-col">
          <span>
            <span className="mr-2 font-mono text-[13px] font-medium">{r.device_codes.join(' ')}</span>
            <span>{r.action}</span>
          </span>
          <span className="text-xs text-muted">{r.activity_key ?? r.device_name}</span>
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
  // for labelling: ISO dates, IST times with seconds, codes separated by spaces
  csv: (lk) => [
    { header: 'event_id', value: (r) => r.code },
    { header: 'date', value: (r) => r.event_date },
    { header: 'start_ist', value: (r) => r.start_time?.slice(0, 8) },
    { header: 'end_ist', value: (r) => r.end_time?.slice(0, 8) },
    { header: 'device_codes', value: (r) => r.device_codes.join(' ') },
    { header: 'action', value: (r) => r.action },
    { header: 'method', value: (r) => r.method },
    { header: 'scripted', value: (r) => (r.scripted === null ? '' : r.scripted ? 'yes' : 'no') },
    { header: 'activity_key', value: (r) => r.activity_key },
    { header: 'schedule_code', value: (r) => (r.schedule_id ? lk.scheduleById.get(r.schedule_id)?.code ?? '' : '') },
    { header: 'alexa_query_no', value: (r) => r.alexa_query_no },
    { header: 'operator', value: (r) => lk.memberName(r.operator_id) },
    { header: 'notes', value: (r) => r.notes },
  ],
};

/* ------------------------------------------------------- Daily checklist */

export const CHECK_KEYS = CHECKS.filter((c) => c.kind === 'check').map((c) => c.key) as (keyof ChecklistEntry)[];

/** "Checks done" column: number of checks marked Done. */
export function checksDone(c: ChecklistEntry): number {
  return CHECK_KEYS.filter((k) => c[k] === 'done').length;
}

/** Extra fields that belong right after a check. */
const CHECK_EXTRAS: Record<string, FieldDef[]> = {
  files_corrected: [
    { name: 'files_pass', label: 'Files PASS', type: 'integer', min: 0 },
    { name: 'files_warn', label: 'Files WARN', type: 'integer', min: 0 },
    { name: 'files_skip', label: 'Files SKIP', type: 'integer', min: 0 },
  ],
  drops_zero: [{ name: 'drops_count', label: 'Dropped packets (capinfos)', type: 'integer', min: 0 }],
  backup_copied: [{ name: 'backup_location', label: 'Backup copied to', type: 'text', placeholder: 'e.g. External SSD "TESTBED-2", folder 2026-11-16' }],
};

export function checklistDef(rowsPerDay: Map<string, number>): ResourceDef<ChecklistEntry> {
  const rowsFor = (c: ChecklistEntry) => rowsPerDay.get(c.check_date) ?? 0;
  const label = (v: string | null) => [...CHECK_OPTIONS, ...YES_NO].find((o) => o.value === v)?.label ?? '';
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
    search: (c) => [c.day_no, c.check_date, c.backup_location, c.issues_notes].join(' '),
    fields: [
      { name: 'check_date', label: 'Date', type: 'date', required: true, initial: (lk) => todayInTz(lk.tz) },
      { name: 'day_no', label: 'Day of the run', type: 'integer', min: 1, help: 'Calculated from the run start when it is set.' },
      ...CHECKS.flatMap((c): FieldDef[] => [
        { name: c.key, label: c.label, type: 'select', options: c.kind === 'yesno' ? YES_NO : CHECK_OPTIONS },
        ...(CHECK_EXTRAS[c.key] ?? []),
      ]),
      { name: 'issues_notes', label: 'Notes', type: 'textarea', rows: 3 },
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
      {
        key: 'files',
        header: 'PASS / WARN / SKIP',
        render: (c) => (c.files_pass ?? c.files_warn ?? c.files_skip) != null ? <Mono>{c.files_pass ?? 0} / {c.files_warn ?? 0} / {c.files_skip ?? 0}</Mono> : '',
        hideOnMobile: true,
      },
      { key: 'drops', header: 'Drops', className: 'text-right', render: (c) => (c.drops_count == null ? '' : <Mono className={c.drops_count ? 'text-negative' : ''}>{c.drops_count}</Mono>), hideOnMobile: true },
      { key: 'unknown', header: 'Unknown device?', render: (c) => (c.unknown_device === 'yes' ? <Badge tone="danger">Yes</Badge> : c.unknown_device === 'no' ? 'No' : '') },
      { key: 'rows', header: 'Run log rows', className: 'text-right', render: (c) => <Mono>{rowsFor(c)}</Mono>, sortValue: (c) => rowsFor(c) },
      { key: 'notes', header: 'Notes', render: (c) => <span className="line-clamp-2 text-ink-3">{c.issues_notes ?? ''}</span>, hideOnMobile: true },
    ],
    csv: () => [
      { header: 'Day', value: (c) => c.day_no },
      { header: 'Date', value: (c) => c.check_date },
      ...CHECKS.flatMap((k) => [
        { header: k.label, value: (c: ChecklistEntry) => label(c[k.key as keyof ChecklistEntry] as string | null) },
        ...(CHECK_EXTRAS[k.key] ?? []).map((f) => ({ header: f.label, value: (c: ChecklistEntry) => c[f.name as keyof ChecklistEntry] })),
      ]),
      { header: 'Run log rows that day', value: (c) => rowsFor(c) },
      { header: 'Checks done', value: (c) => checksDone(c) },
      { header: 'Notes', value: (c) => c.issues_notes },
    ],
  };
}
