export type EventType = 'E1' | 'E2' | 'E3' | 'E4';

export interface EventSpec {
  key: EventType;
  name: string;
  short: string;
  action: string;
  baselineMin: number;
  outageMin: number;
  replugWaitMin: number;
  recoveryMin: number;
  totalMin: number;
}

export const EVENT_SPECS: Record<EventType, EventSpec> = {
  E1: {
    key: 'E1',
    name: 'E1 internet cut',
    short: 'Internet cut',
    action: "Unplug the cable in the Pi's USB Ethernet adapter",
    baselineMin: 10,
    outageMin: 2,
    replugWaitMin: 0,
    recoveryMin: 25,
    totalMin: 37,
  },
  E2: {
    key: 'E2',
    name: 'E2 router reboot',
    short: 'Router reboot',
    action: 'Switch the router off at the socket',
    baselineMin: 10,
    outageMin: 2,
    replugWaitMin: 0,
    recoveryMin: 25,
    totalMin: 37,
  },
  E3: {
    key: 'E3',
    name: 'E3 IoT devices off',
    short: 'IoT devices off',
    action: 'Switch off Board A (IoT devices and ESP32s)',
    baselineMin: 10,
    outageMin: 2,
    replugWaitMin: 0,
    recoveryMin: 25,
    totalMin: 37,
  },
  E4: {
    key: 'E4',
    name: 'E4 full power cut',
    short: 'Full power cut',
    action:
      'Switch off Board A, the router wall switch and the Pi wall switch together (two people, within 5s); power on at +12, replug USB adapter at +14 (unplug, wait 5s, plug back in; verify ip -br addr shows eth1 and ping -c3 8.8.8.8)',
    baselineMin: 10,
    outageMin: 2,
    replugWaitMin: 2,
    recoveryMin: 25,
    totalMin: 39,
  },
};

export interface MainRunDay {
  date: string;
  label: string;
  title: string;
  isIdle: boolean;
  note: string;
  defaultCaptureFile: string;
}

export const MAIN_RUN_DAYS: MainRunDay[] = [
  {
    date: '2026-11-28',
    label: 'Sat 28 Nov',
    title: 'Day 1 · Sat 28 Nov (Events 1–5)',
    isIdle: false,
    note: 'The capture started at 16:30 and runs continuously until Wednesday evening. Do not press Ctrl+C at 23:45. Before 20:20, the Pi must show eth1 and a working ping. E4 at 21:52 needs two people at the Pi, and the replug is at 21:56.',
    defaultCaptureFile: 'C:\\main_run\\main_day1.pcapng',
  },
  {
    date: '2026-11-29',
    label: 'Sun 29 Nov',
    title: 'Day 2 · Sun 29 Nov (Events 6–14)',
    isIdle: false,
    note: 'Long gaps (15–35 min extra quiet time, seed 20261129). Start a NEW capture file at about 09:50.',
    defaultCaptureFile: 'C:\\main_run\\main_day2.pcapng',
  },
  {
    date: '2026-11-30',
    label: 'Mon 30 Nov',
    title: 'Day 3 · Mon 30 Nov (13 events)',
    isIdle: false,
    note: '13 events (3 E1, 3 E2, 4 E3, 3 E4), ends about 17:59.',
    defaultCaptureFile: 'C:\\main_run\\main_day3.pcapng',
  },
  {
    date: '2026-12-01',
    label: 'Tue 1 Dec',
    title: 'Day 4 · Tue 1 Dec (13 events)',
    isIdle: false,
    note: '13 events (3 E1, 3 E2, 3 E3, 4 E4), ends about 18:01.',
    defaultCaptureFile: 'C:\\main_run\\main_day4.pcapng',
  },
  {
    date: '2026-12-02',
    label: 'Wed 2 Dec',
    title: 'Idle Day · Wed 2 Dec (No events)',
    isIdle: true,
    note: 'Idle day only, 09:00 to 18:00. Nothing switched off, unplugged or triggered, no laptop on testbed Wi-Fi. Battery-sensor test must NOT happen during this capture.',
    defaultCaptureFile: 'C:\\main_run\\main_idle_day5.pcapng',
  },
];

export interface PlannedEvent {
  id: string;
  date: string;
  seq: number;
  type: EventType;
  baseline: string;
  action: string;
  backOn: string;
  replug: string | null;
  recoveryEnd: string;
}

type EventRowTuple = [
  date: string,
  seq: number,
  type: EventType,
  baseline: string,
  action: string,
  backOn: string,
  replug: string | null,
  recoveryEnd: string,
];

const RAW_PLANNED_EVENTS: EventRowTuple[] = [
  // Sat 28 Nov (2026-11-28)
  ['2026-11-28', 1, 'E2', '20:20', '20:30', '20:32', null, '20:57'],
  ['2026-11-28', 2, 'E1', '20:58', '21:08', '21:10', null, '21:35'],
  ['2026-11-28', 3, 'E4', '21:42', '21:52', '21:54', '21:56', '22:21'],
  ['2026-11-28', 4, 'E3', '22:24', '22:34', '22:36', null, '23:01'],
  ['2026-11-28', 5, 'E3', '23:08', '23:18', '23:20', null, '23:45'],

  // Sun 29 Nov (2026-11-29)
  ['2026-11-29', 6, 'E2', '10:00', '10:10', '10:12', null, '10:37'],
  ['2026-11-29', 7, 'E1', '10:52', '11:02', '11:04', null, '11:29'],
  ['2026-11-29', 8, 'E3', '11:57', '12:07', '12:09', null, '12:34'],
  ['2026-11-29', 9, 'E2', '12:58', '13:08', '13:10', null, '13:35'],
  ['2026-11-29', 10, 'E1', '13:55', '14:05', '14:07', null, '14:32'],
  ['2026-11-29', 11, 'E4', '14:48', '14:58', '15:00', '15:02', '15:27'],
  ['2026-11-29', 12, 'E4', '15:54', '16:04', '16:06', '16:08', '16:33'],
  ['2026-11-29', 13, 'E1', '16:57', '17:07', '17:09', null, '17:34'],
  ['2026-11-29', 14, 'E2', '17:54', '18:04', '18:06', null, '18:31'],

  // Mon 30 Nov (2026-11-30)
  ['2026-11-30', 1, 'E3', '09:00', '09:10', '09:12', null, '09:37'],
  ['2026-11-30', 2, 'E4', '09:41', '09:51', '09:53', '09:55', '10:20'],
  ['2026-11-30', 3, 'E3', '10:24', '10:34', '10:36', null, '11:01'],
  ['2026-11-30', 4, 'E2', '11:04', '11:14', '11:16', null, '11:41'],
  ['2026-11-30', 5, 'E4', '11:44', '11:54', '11:56', '11:58', '12:23'],
  ['2026-11-30', 6, 'E1', '12:31', '12:41', '12:43', null, '13:08'],
  ['2026-11-30', 7, 'E3', '13:16', '13:26', '13:28', null, '13:53'],
  ['2026-11-30', 8, 'E3', '13:57', '14:07', '14:09', null, '14:34'],
  ['2026-11-30', 9, 'E2', '14:41', '14:51', '14:53', null, '15:18'],
  ['2026-11-30', 10, 'E2', '15:23', '15:33', '15:35', null, '16:00'],
  ['2026-11-30', 11, 'E4', '16:03', '16:13', '16:15', '16:17', '16:42'],
  ['2026-11-30', 12, 'E1', '16:42', '16:52', '16:54', null, '17:19'],
  ['2026-11-30', 13, 'E1', '17:22', '17:32', '17:34', null, '17:59'],

  // Tue 1 Dec (2026-12-01)
  ['2026-12-01', 1, 'E2', '09:00', '09:10', '09:12', null, '09:37'],
  ['2026-12-01', 2, 'E1', '09:45', '09:55', '09:57', null, '10:22'],
  ['2026-12-01', 3, 'E3', '10:27', '10:37', '10:39', null, '11:04'],
  ['2026-12-01', 4, 'E3', '11:09', '11:19', '11:21', null, '11:46'],
  ['2026-12-01', 5, 'E2', '11:48', '11:58', '12:00', null, '12:25'],
  ['2026-12-01', 6, 'E1', '12:25', '12:35', '12:37', null, '13:02'],
  ['2026-12-01', 7, 'E3', '13:05', '13:15', '13:17', null, '13:42'],
  ['2026-12-01', 8, 'E4', '13:43', '13:53', '13:55', '13:57', '14:22'],
  ['2026-12-01', 9, 'E2', '14:30', '14:40', '14:42', null, '15:07'],
  ['2026-12-01', 10, 'E4', '15:10', '15:20', '15:22', '15:24', '15:49'],
  ['2026-12-01', 11, 'E4', '15:57', '16:07', '16:09', '16:11', '16:36'],
  ['2026-12-01', 12, 'E4', '16:39', '16:49', '16:51', '16:53', '17:18'],
  ['2026-12-01', 13, 'E1', '17:24', '17:34', '17:36', null, '18:01'],
];

export const PLANNED_EVENTS: PlannedEvent[] = RAW_PLANNED_EVENTS.map(
  ([date, seq, type, baseline, action, backOn, replug, recoveryEnd]) => ({
    id: `${date}-${seq}`,
    date,
    seq,
    type,
    baseline,
    action,
    backOn,
    replug,
    recoveryEnd,
  }),
);

export const VISIBLE_DEVICES_8 = [
  'ESP32-01',
  'ESP32-02',
  'ESP32-03',
  'Qubo',
  'Echo',
  'Tapo P110',
  'Wipro plug',
  'Tapo hub',
] as const;

export type VisibleDevice = (typeof VISIBLE_DEVICES_8)[number];

export interface MorningChecklistItem {
  id: string;
  label: string;
  detail: string;
  phase: 'morning' | 'during' | 'eod';
}

export const MORNING_CHECKLIST_ITEMS: MorningChecklistItem[] = [
  {
    id: 'board-a-lamp',
    label: 'Board A lamp test',
    detail: 'Confirm Board A power indicator / lamp is on and stable.',
    phase: 'morning',
  },
  {
    id: 'devices-online',
    label: '8 visible devices online',
    detail: 'Verify ESP32-01, ESP32-02, ESP32-03, Qubo, Echo, Tapo P110, Wipro plug, and Tapo hub are online.',
    phase: 'morning',
  },
  {
    id: 'pi-network',
    label: 'Pi eth1 & ping check',
    detail: 'Run `ip -br addr` (shows eth1) and `ping -c3 8.8.8.8` on the Raspberry Pi.',
    phase: 'morning',
  },
  {
    id: 'clock-offsets',
    label: 'Clock offsets recorded',
    detail: 'Record `chronyc tracking` (Pi) and `w32tm /stripchart /computer:192.168.0.50 /samples:3 /dataonly` (Monitor laptop).',
    phase: 'morning',
  },
  {
    id: 'dumpcap-start',
    label: 'Monitor Wi-Fi off & dumpcap started',
    detail: 'Disable Wi-Fi on monitor laptop and start `dumpcap` capture to the day’s .pcapng file.',
    phase: 'morning',
  },
  {
    id: 'event-actuals',
    label: 'Event actuals & notes logged',
    detail: 'Record actual baseline, action, back on, E4 replug, recovery end, and any anomalies.',
    phase: 'during',
  },
  {
    id: 'eod-dumpcap-backup',
    label: 'End-of-day dumpcap stop & lab drive copy',
    detail: 'Stop `dumpcap`, record dropped-packet count, and copy .pcapng to the lab drive.',
    phase: 'eod',
  },
];

export interface BatterySensorEntry {
  code: string;
  triggered: string;
  firstSeen: string;
  ip: string;
  packets: number;
  bytes: number;
}

export interface BatterySensorTestInfo {
  captureFile: string;
  window: string;
  packets: number;
  dropped: number;
  sensors: BatterySensorEntry[];
  note: string;
}

export const BATTERY_SENSOR_TEST: BatterySensorTestInfo = {
  captureFile: 'sensor_test_20261128.pcapng',
  window: '15:52:06 to 16:00:01',
  packets: 6047,
  dropped: 0,
  sensors: [
    { code: 'DOOR1', triggered: '15:53', firstSeen: '15:53:38', ip: '192.168.0.187', packets: 31, bytes: 3463 },
    { code: 'DOOR2', triggered: '15:55', firstSeen: '15:55:12', ip: '192.168.0.111', packets: 20, bytes: 1799 },
    { code: 'SMOKE1', triggered: '15:56', firstSeen: '15:56:29', ip: '192.168.0.144', packets: 25, bytes: 2753 },
    { code: 'SMOKE2', triggered: '15:57', firstSeen: '15:57:28', ip: '192.168.0.238', packets: 48, bytes: 5875 },
  ],
  note: 'Each sensor wakes up, sends a 4–8s burst (DNS/ARP, port 8886; SMOKE2 also 443) and goes silent. Rule 5 met; excluded from E1–E4.',
};
