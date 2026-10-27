/**
 * PREVIEW MODE — local development only.
 *
 * `npm run dev:preview` replaces the database with the in-memory sample
 * data below so the screens can be designed and checked without signing in.
 * It can never be active in a production build: `import.meta.env.DEV` is
 * false there, so this module is dropped from the bundle. Every screen shows
 * a "Preview data" notice while it is on.
 *
 * Sample data: the device codes are the team's real Device map; the run-log
 * rows follow the real weekly schedule but are invented (not real events).
 */
import { slotsFor } from '@/features/sheets/data';
import { todayInTz } from '@/utils/time';

export const PREVIEW = import.meta.env.DEV && import.meta.env.MODE === 'demo';

type Row = Record<string, unknown>;
const TZ = 'Asia/Kolkata';
const JAYASREE = 'ae87bb50-0b0a-456e-9a43-5a776e103a91';
const NAGARAJU = 'b1d2c3e4-0000-4000-8000-00000000000a';

const meta = (id: string, code: string, at = '2026-10-21T04:43:38Z', by = JAYASREE) => ({
  id, code, created_at: at, created_by: by, updated_at: at, updated_by: by, deleted_at: null, deleted_by: null, delete_reason: null,
});

const MAP: [string, string, string | null, string | null, string, string | null, string | null][] = [
  ['PI', 'Raspberry Pi 4 (gateway)', '192.168.0.50', '88:a2:9e:90:f9:47', 'Infrastructure', null, 'Time master, DHCP/DNS, NAT, MQTT broker'],
  ['AP', 'TP-Link Archer C6 (AP)', '192.168.0.223', 'ac:a7:f1:7b:95:77', 'Infrastructure', null, 'Access point mode'],
  ['SW', 'TP-Link ES208G switch', '192.168.0.176', 'd4:d6:df:06:5b:6f', 'Infrastructure', null, 'Mirror: ports 1,2,3,7 → 6'],
  ['MON', 'Monitor laptop Wi-Fi', '192.168.0.20', '40:d1:33:00:6d:29', 'Infrastructure', null, 'NTP only (firewall)'],
  ['MONCAP', 'Monitor laptop USB adapter', '(no IP)', 'd4:93:90:63:e7:62', 'Infrastructure', null, 'Capture port 6, silent'],
  ['CAM', 'Qubo Smart 360° 3MP camera', '192.168.0.129', '50:7b:91:cc:7b:9a', 'Target', null, null],
  ['ECHO', 'Amazon Echo Pop', '192.168.0.202', '4c:60:ad:28:0e:74', 'Target', null, null],
  ['TAPO', 'TP-Link Tapo P110 plug', '192.168.0.121', 'ac:a7:f1:b5:7c:55', 'Target', null, null],
  ['WIPRO', 'Wipro 16A DSP1160 plug', '192.168.0.212', '30:48:7d:c3:30:c2', 'Target + power meter', null, null],
  ['DOOR1', 'amiciSmart door sensor', '192.168.0.187', '00:33:7a:50:83:6e', 'Benign-only', null, null],
  ['DOOR2', 'Okos door sensor', '192.168.0.111', 'a0:92:08:fe:88:5a', 'Benign-only', null, null],
  ['SMOKE1', 'Ledgebit LT-AW76 smoke', '192.168.0.144', 'e4:ae:e4:51:86:aa', 'Benign-only', null, null],
  ['SMOKE2', 'Rocktech smoke', '192.168.0.238', 'e4:ae:e4:b5:00:a1', 'Benign-only', null, null],
  ['TEMP', 'amiciSmart temperature', '192.168.0.104', '50:8b:b9:07:43:c9', 'EXCLUDED', null, 'Excluded 16-10-2026: did not connect reliably. Keep unplugged.'],
  ['P06', 'WiFi motion sensor P06', null, null, 'EXCLUDED', null, 'Excluded 16-10-2026: did not connect reliably. Keep unplugged.'],
  ['ESP1', 'ESP32-01 (MQ, DHT11, LDR)', '192.168.0.51', '8c:94:df:90:26:60', 'DIY node', '1.3.1', null],
  ['ESP2', 'ESP32-02 (HC-SR04, LDR)', '192.168.0.52', '8c:94:df:90:51:d0', 'DIY node', '1.3.1', null],
  ['ESP3', 'ESP32-03 (MQ, DHT11, PIR)', '192.168.0.53', '8c:94:df:68:f4:64', 'DIY node', '1.3.1', null],
  ['LIGHTS', 'Lab lights', null, null, 'Environment', null, 'Affects LDR readings'],
  ['ALL', 'Whole testbed', null, null, '—', null, 'Power cuts, reboots, network changes'],
];

const DEVICES: [number, string, string, string, number, string, string, string, string][] = [
  [1, 'Laptop', 'Attacker system', 'Dell 15, AMD Ryzen 7-7730U, 16GB, 512GB SSD, Win 11', 1, 'Attacker (cabled to switch)', 'n/a', '248', '86CC'],
  [2, 'Laptop', 'Monitoring system', 'acer TravelLite, Intel i5-1334U, 16GB, 512GB SSD, Win 11', 1, 'Monitor (capture)', 'n/a', '106', 'E762'],
  [3, 'Laptop', 'Victim system', 'HP 15, AMD Ryzen 3 7320U, 8GB, 512GB SSD, Win 11', 1, 'Victim / benign user', 'n/a', '137', '9DA7'],
  [4, 'Camera', 'WiFi camera', 'Qubo Smart 360° 3MP (2K) CCTV', 1, 'Target', 'HCP01_03_02_02_SYSTEM', '247', '7B9A'],
  [5, 'Speaker', 'Smart speaker', 'Amazon Echo Pop (Alexa)', 1, 'Target', '13222531716', '231', '0E74'],
  [9, 'Door sensor', 'WiFi door/window', 'Okos Wi-Fi Door Window Sensor', 1, 'Benign-only', 'n/a', '111', '885A'],
  [13, 'Smart plug', 'WiFi plug + energy', 'TP-Link Tapo P110 (16A)', 1, 'Target + power meter', '1.4.3 Build 251223', '132', '7C55'],
  [14, 'Smart plug', 'WiFi plug + energy', 'Wipro 16A WiFi Plug (DSP1160)', 1, 'Target + power meter', 'n/a', '176', '30C2'],
  [18, 'Network', 'Router', 'TP-Link Archer AC1200 (Archer C6)', 1, 'Infrastructure (AP mode)', '1.14.30 Build 250729', '801', '9577'],
  [19, 'Network', 'Managed switch', 'TP-Link ES208G 8-port Gigabit', 1, 'Infrastructure (mirror)', '1.0.0 Build 20250808', '176', '5B6F'],
  [20, 'Board', 'Microcontroller', 'ESP32 DevKit V1', 1, 'DIY node', 'n/a', '51', '2660'],
  [24, 'Board', 'Single-board computer', 'Raspberry Pi 4 Model B', 1, 'Infrastructure (hub + broker)', 'a869839256', '200', 'F947'],
];

/** Run-log rows for one scheduled slot, with realistic second offsets. */
function eventsForSlot(date: string, time: string, task: string, q: { n: number }, skip: Set<string>): Row[] {
  if (skip.has(`${date} ${time}`)) return [];
  const [h, m] = time.split(':').map(Number);
  let t = h * 3600 + m * 60 + 20 + ((h * 7 + m) % 50);
  const out: Row[] = [];
  const add = (device_code: string, action: string, method: string, dur = 0, alexa: number | null = null) => {
    const fmt = (s: number) => [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((v) => String(v).padStart(2, '0')).join(':');
    out.push({ event_date: date, start_time: fmt(t), end_time: dur ? fmt(t + dur) : fmt(t + 4), device_code, action, method, scripted: true, alexa_query_no: alexa, operator_id: h < 13 ? JAYASREE : NAGARAJU, notes: null });
    t += dur + 35;
  };
  if (task.startsWith('Lights ON')) add('LIGHTS', 'Lights ON', 'Physical');
  if (task.startsWith('Lights OFF')) add('LIGHTS', 'Lights OFF', 'Physical');
  if (task.startsWith('PLUG')) { const on = h % 2 === 0; add('TAPO', on ? 'Plug ON' : 'Plug OFF', 'App (mobile data)'); add('WIPRO', on ? 'Plug ON' : 'Plug OFF', 'App (mobile data)'); }
  if (task.includes('DOOR')) { add('DOOR1', 'Door open', 'Physical'); add('DOOR1', 'Door close', 'Physical'); add('DOOR2', 'Door open', 'Physical'); add('DOOR2', 'Door close', 'Physical'); }
  if (task.includes('MOTION')) add('ESP3', 'Walk past (motion)', 'Physical');
  if (task.includes('DIST')) add('ESP2', 'Object moved (distance)', 'Physical', 10);
  if (task.includes('SMOKE TEST')) { add('SMOKE1', 'Smoke test button', 'Physical'); add('SMOKE2', 'Smoke test button', 'Physical'); }
  if (task.startsWith('ALEXA')) { for (let i = 0; i < 2; i++) { add('ECHO', 'Voice query', 'Voice', 8, q.n); q.n = (q.n % 12) + 1; } }
  if (task.startsWith('CAM')) add('CAM', 'Live view', 'App (mobile data)', 300);
  if (task.startsWith('ECHO-APP')) { add('ECHO', 'Music play (app)', 'App (mobile data)', 120); add('ECHO', 'Music stop (app)', 'App (mobile data)'); }
  return out;
}

function buildRunLog(): Row[] {
  const today = todayInTz(TZ);
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const nowHm = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
  const q = { n: 3 };
  const skip = new Set([`${today} 11:15`]); // one missed slot, to show the gap honestly
  const rows: Row[] = [];
  for (const s of slotsFor(yesterday)) if (!s.time.includes('–')) rows.push(...eventsForSlot(yesterday, s.time, s.task, q, skip));
  for (const s of slotsFor(today)) if (!s.time.includes('–') && s.time <= nowHm) rows.push(...eventsForSlot(today, s.time, s.task, q, skip));
  rows.push({ event_date: yesterday, start_time: '13:52:41', end_time: '13:58:02', device_code: 'PI', action: 'Reboot', method: 'Physical', scripted: false, alexa_query_no: null, operator_id: NAGARAJU, notes: 'MQTT broker stopped answering; rebooted the Pi' });
  return rows.map((r, i) => ({ ...meta(`00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, `E${String(i + 1).padStart(4, '0')}`, `${r.event_date}T05:00:00Z`, r.operator_id as string), ...r, device_name: MAP.find((m) => m[0] === r.device_code)?.[1] ?? '' }));
}

function buildChecklist(): Row[] {
  const today = todayInTz(TZ);
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const all = (v: string) => ({ capture_running: v, drops_zero: v, chrony_am: v, chrony_pm: v, stripchart_saved: v, dnsmasq_saved: v, telemetry_ok: v, backup_copied: v });
  return [
    { ...meta('c0000000-0000-4000-8000-000000000001', 'DAY-001'), day_no: 1, check_date: yesterday, ...all('done'), drops_zero: 'issue', unknown_device: 'no', issues_notes: 'One file reported 12 dropped packets at 13:52 during the Pi reboot.' },
    { ...meta('c0000000-0000-4000-8000-000000000002', 'DAY-002'), day_no: 2, check_date: today, ...all(null as unknown as string), capture_running: 'done', drops_zero: 'done', chrony_am: 'done', unknown_device: 'no', issues_notes: null },
  ];
}

let store: Record<string, Row[]> | null = null;
/** Built on first use only, so a production build (where PREVIEW is false) drops all of it. */
function data(): Record<string, Row[]> {
  return (store ??= {
  team_members: [
    { user_id: JAYASREE, display_name: 'Jayasree', initials: 'JA', role_label: 'research_lead', email: null, active: true },
    { user_id: NAGARAJU, display_name: 'Nagaraju', initials: 'NA', role_label: 'student_researcher', email: null, active: true },
  ],
  app_settings: [{ key: 'app.timezone', value: TZ, description: '', updated_at: '', updated_by: null }],
  device_map: MAP.map(([code, device, ip, mac, role, firmware, notes], i) => ({ ...meta(`d0000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, code), device, ip, mac, role, firmware, notes })),
  devices: DEVICES.map(([serial_no, category, name, make_model, quantity, role, firmware_version, ip_identifier, mac_identifier], i) => ({
    ...meta(`e0000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, `DEV-${String(i + 1).padStart(3, '0')}`), serial_no, category, name, make_model, quantity, role, firmware_version, ip_identifier, mac_identifier, recorded_status: 'online', status_recorded_at: null, notes: null,
  })),
  run_log: buildRunLog(),
  daily_checklist: buildChecklist(),
  audit_log: [],
  device_changes: [],
  });
}

export const previewMember = () => data().team_members[0];

export interface PreviewQuery {
  includeDeleted?: boolean;
  onlyDeleted?: boolean;
  orderBy?: string;
  ascending?: boolean;
  eq?: Record<string, unknown>;
  gte?: Record<string, string>;
  lte?: Record<string, string>;
  inList?: Record<string, string[]>;
  limit?: number;
}

export function previewList<T>(table: string, o: PreviewQuery = {}, soft = true): T[] {
  if (table === 'audit_log' && o.eq?.record_id) return previewHistory(String(o.eq.record_id)) as T[];
  let rows = [...(data()[table] ?? [])];
  if (soft && o.onlyDeleted) rows = rows.filter((r) => r.deleted_at);
  else if (soft && !o.includeDeleted) rows = rows.filter((r) => !r.deleted_at);
  for (const [k, v] of Object.entries(o.eq ?? {})) rows = rows.filter((r) => r[k] === v);
  for (const [k, v] of Object.entries(o.gte ?? {})) rows = rows.filter((r) => String(r[k]) >= v);
  for (const [k, v] of Object.entries(o.lte ?? {})) rows = rows.filter((r) => String(r[k]) <= v);
  for (const [k, v] of Object.entries(o.inList ?? {})) rows = rows.filter((r) => v.includes(String(r[k])));
  if (o.orderBy) {
    const f = o.ascending ? 1 : -1;
    rows.sort((a, b) => (String(a[o.orderBy!] ?? '') < String(b[o.orderBy!] ?? '') ? -f : String(a[o.orderBy!] ?? '') > String(b[o.orderBy!] ?? '') ? f : 0));
  }
  return (o.limit ? rows.slice(0, o.limit) : rows) as T[];
}

/** A believable created + edited history for any preview record. */
function previewHistory(id: string): Row[] {
  const rec = Object.values(data()).flat().find((r) => r.id === id);
  if (!rec) return [];
  const at = String(rec.created_at);
  return [
    { id: 2, occurred_at: new Date(Date.parse(at) + 20 * 60000).toISOString(), actor_id: NAGARAJU, action: 'update', table_name: '', record_id: id, record_code: rec.code, changes: { notes: { old: null, new: 'Checked against the phone clock' } }, details: {} },
    { id: 1, occurred_at: at, actor_id: rec.created_by, action: 'create', table_name: '', record_id: id, record_code: rec.code, changes: {}, details: {} },
  ];
}

export function previewGet<T>(table: string, id: string): T | null {
  return ((data()[table] ?? []).find((r) => r.id === id) ?? null) as T | null;
}

export function previewSave<T>(table: string, id: string | null, values: Row): T {
  const rows = (data()[table] ??= []);
  const now = new Date().toISOString();
  if (id) {
    const r = rows.find((x) => x.id === id);
    if (!r) throw new Error('Record not found');
    Object.assign(r, values, { updated_at: now, updated_by: JAYASREE });
    if (table === 'run_log' && values.device_code) r.device_name = MAP.find((m) => m[0] === values.device_code)?.[1] ?? '';
    return r as T;
  }
  const n = rows.length + 1;
  const code = table === 'run_log' ? `E${String(n).padStart(4, '0')}` : (values.code as string) ?? `NEW-${n}`;
  const r: Row = { ...meta(crypto.randomUUID(), code, now), ...values, code };
  if (table === 'run_log') r.device_name = MAP.find((m) => m[0] === values.device_code)?.[1] ?? '';
  rows.push(r);
  return r as T;
}
