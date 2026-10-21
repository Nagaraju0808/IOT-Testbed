/**
 * Reference content copied from "Benign_Activity_Schedule_and_Run_Log.xlsx"
 * (tabs: How to use, Weekly schedule, Alexa queries, Lists, Daily checklist).
 * To change the schedule, the Alexa list or the drop-down choices, edit this
 * file and push — Vercel redeploys automatically.
 */

/** "Lists" tab, column A — choices for Run log › Action. */
export const ACTIONS = [
  'Live view',
  'Plug ON',
  'Plug OFF',
  'Voice query',
  'Door open',
  'Door close',
  'Walk past (motion)',
  'Object moved (distance)',
  'Smoke test button',
  'Lights ON',
  'Lights OFF',
  'Power cut',
  'Power restored',
  'Reboot',
  'Firmware update',
  'Device re-paired',
  'Network change',
  'Person in lab (unscripted)',
  'Correction',
  'Other',
];

/** "Lists" tab, column B — choices for Run log › Method. */
export const METHODS = ['App (mobile data)', 'Voice', 'Physical', 'Script (Pi)', 'Automatic', 'Other'];

/** "Lists" tab, column D — values for the daily checklist checks. */
export const CHECK_VALUES = [
  { value: 'done', label: 'Done' },
  { value: 'not_done', label: 'Not done' },
  { value: 'issue', label: 'Issue' },
];

/** "Daily checklist" tab columns (C–K). `kind` yesno = column I (Yes/No). */
export const CHECKS: { key: string; label: string; kind: 'check' | 'yesno' }[] = [
  { key: 'capture_running', label: 'Capture running (dumpcap)', kind: 'check' },
  { key: 'drops_zero', label: 'Drops = 0 (all files)', kind: 'check' },
  { key: 'chrony_am', label: 'Pi chronyc tracking saved (AM)', kind: 'check' },
  { key: 'chrony_pm', label: 'Pi chronyc tracking saved (PM)', kind: 'check' },
  { key: 'stripchart_saved', label: 'Monitor stripchart saved', kind: 'check' },
  { key: 'dnsmasq_saved', label: 'dnsmasq leases + log saved', kind: 'check' },
  { key: 'unknown_device', label: 'Unknown device in .240–.250?', kind: 'yesno' },
  { key: 'telemetry_ok', label: 'Pi telemetry log OK', kind: 'check' },
  { key: 'backup_copied', label: 'Backup copied', kind: 'check' },
];

/** "Daily checklist" tab, Commands section. */
export const CHECKLIST_COMMANDS = [
  'Pi:  chronyc tracking > ~/evidence/chrony_$(date +%F_%H%M).txt',
  'Pi:  cp /var/lib/misc/dnsmasq.leases ~/evidence/leases_$(date +%F).txt ; journalctl -u dnsmasq --since today > ~/evidence/dhcp_$(date +%F).txt',
  'Monitor:  w32tm /stripchart /computer:192.168.0.50 /samples:30 /period:10 /dataonly > C:\\captures\\evidence\\stripchart_<date>.txt',
  'Monitor:  python correct_timestamps.py C:\\captures\\<today>*.pcapng --out C:\\captures\\corrected   (check every file says [OK])',
];

/** "Alexa queries" tab. */
export const ALEXA_QUERIES: { no: number; query: string; type: string }[] = [
  { no: 1, query: "Alexa, what's the time?", type: 'Info' },
  { no: 2, query: "Alexa, what's the weather in Warangal?", type: 'Info' },
  { no: 3, query: 'Alexa, set a timer for one minute.', type: 'Timer' },
  { no: 4, query: 'Alexa, cancel the timer.', type: 'Timer' },
  { no: 5, query: 'Alexa, play the news.', type: 'Streaming' },
  { no: 6, query: 'Alexa, stop.', type: 'Control' },
  { no: 7, query: 'Alexa, tell me a joke.', type: 'Info' },
  { no: 8, query: "Alexa, what's 25 times 4?", type: 'Info' },
  { no: 9, query: 'Alexa, play relaxing music.', type: 'Streaming' },
  { no: 10, query: 'Alexa, stop.', type: 'Control' },
  { no: 11, query: "Alexa, what's the date today?", type: 'Info' },
  { no: 12, query: 'Alexa, how far is Hyderabad?', type: 'Info' },
];
export const ALEXA_NOTE = "After #12, start again at #1. Streaming queries: let play ~1 min, then the next query is 'stop'.";

/** Next query numbers to read, continuing after the last one logged (wraps after #12). */
export function nextAlexaQueries(lastLogged: number | null, count = 2): number[] {
  const n = ALEXA_QUERIES.length;
  const start = lastLogged && lastLogged >= 1 && lastLogged <= n ? lastLogged : 0;
  return Array.from({ length: count }, (_, i) => ((start + i) % n) + 1);
}

/** "Weekly schedule" tab: rows of [time, Mon, Tue, Wed, Thu, Fri, Sat, Sun]. */
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WK = (time: string, ...days: string[]) => ({ time, days });
const D5 = (x: string) => [x, x, x, x, x];
export const WEEKLY_SCHEDULE: { time: string; days: string[] }[] = [
  WK('08:00', ...D5('Lights ON'), 'Lights ON', ''),
  WK('09:00', ...D5('DOOR + MOTION'), '', 'IDLE (all day)'),
  WK('09:15', ...D5('PLUG'), '', ''),
  WK('09:30', ...D5('CAM 5 min'), '', ''),
  WK('10:00', ...D5('ALEXA ×2'), '', ''),
  WK('10:15', ...D5('PLUG'), '', ''),
  WK('11:00', '', '', '', '', '', 'CAM 5 min', ''),
  WK('11:15', ...D5('PLUG'), 'PLUG', ''),
  WK('11:30', 'DOOR + MOTION + DIST', 'DOOR + MOTION + DIST', 'DOOR + MOTION + DIST + SMOKE TEST', 'DOOR + MOTION + DIST', 'DOOR + MOTION + DIST', 'DOOR + MOTION', ''),
  WK('12:00', ...D5('ALEXA ×2'), 'ALEXA ×2', ''),
  WK('12:15', ...D5('PLUG'), '', ''),
  WK('13:00', ...D5('CAM 5 min'), '', ''),
  WK('13:15', ...D5('PLUG'), '', ''),
  WK('14:00', ...D5('DOOR + MOTION'), '', ''),
  WK('14:15', ...D5('PLUG'), '', ''),
  WK('15:00', ...D5('ALEXA ×2'), '', ''),
  WK('15:15', ...D5('PLUG'), '', ''),
  WK('16:00', '', '', '', '', '', 'ALEXA ×2', ''),
  WK('16:15', ...D5('PLUG'), 'PLUG', ''),
  WK('16:30', ...D5('DOOR + MOTION + DIST'), 'DOOR + MOTION', ''),
  WK('17:00', ...D5('CAM 5 min'), '', ''),
  WK('17:15', ...D5('PLUG'), '', ''),
  WK('18:00', ...D5('ALEXA ×2'), '', ''),
  WK('18:15', ...D5('PLUG'), '', ''),
  WK('19:00', ...D5('DOOR + MOTION'), '', ''),
  WK('19:15', ...D5('PLUG'), '', ''),
  WK('20:00', ...D5('ALEXA ×2'), '', ''),
  WK('21:55', ...D5('Lights OFF'), 'Lights OFF', ''),
  WK('22:00–08:00', ...D5('IDLE'), 'IDLE', ''),
];
export const SCHEDULE_NOTE = 'Repeat for both weeks. Times are targets — log the actual time in the Run log. Empty = idle (no interaction).';

/** "Weekly schedule" tab, Codes section. */
export const SCHEDULE_CODES: [string, string][] = [
  ['CAM 5 min', 'Open Qubo app on a phone using MOBILE DATA, live view 5 min, close. Log start and end.'],
  ['PLUG', 'Toggle Tapo ON→OFF (or OFF→ON), then Wipro the same way. One row per toggle. Plugs alternate state each hour.'],
  ['ALEXA ×2', "Read 2 queries from the 'Alexa queries' list in order, one per line in the log. Continue the list next time."],
  ['DOOR', 'Open and close each door sensor once (DOOR1, DOOR2). Log each.'],
  ['MOTION', "Walk past the ESP32-03 PIR sensor once. Log it with device code ESP3, action 'Walk past (motion)'."],
  ['DIST', 'Place and remove an object in front of the HC-SR04 (ESP32-02), ~30 cm, for ~10 s.'],
  ['SMOKE TEST', 'Wednesday only: press the test button on SMOKE1 and SMOKE2 once each.'],
  ['Lights', 'Log when lab lights go on/off (affects LDR readings).'],
  ['IDLE', 'No interaction. Log only unscripted events (power cut, reboot, visitor).'],
];

/** "How to use" tab (adapted to the website). */
export const HOW_TO_USE: [string, string][] = [
  ['Purpose', 'Plan every benign activity in advance and record exactly when it happened. The run log is the ground truth for event labels in the dataset.'],
  ['Times', 'Use 24-hour time (HH:MM:SS) from a phone with automatic network time ON. Record the time the action STARTS and ENDS.'],
  ['Pages', 'Device map → which device is which. Schedule → what to do when, and which Alexa queries to read. Run log → one row per event. Daily checklist → evidence to save every day. Device tracker → the full hardware inventory.'],
  ['Scripted events', 'Follow the Weekly schedule. Small delays are fine — always log the ACTUAL time, never the planned time.'],
  ['Unscripted events', "Log everything else too: power cut, router/Pi reboot, device firmware update, someone touching a device, visitors, lights on/off, Wi-Fi password change. Set 'Scripted?' = No."],
  ['Idle periods', '22:00–08:00 every day and all of Sunday: NO interaction. Do not enter the lab area near the sensors if possible; if you must, log it.'],
  ['Camera', 'Point the camera at a fixed scene with no people. View it only from a phone on MOBILE DATA (not the testbed Wi-Fi).'],
  ['Phones and laptops', 'No phone or laptop on the testbed Wi-Fi except registered lab devices. The monitor laptop is not used for browsing during capture.'],
  ['Corrections', "Run-log rows can be edited; the website keeps every old value in the row's History tab. For a wrong event you can also add a new row with Action = 'Correction' and explain in Notes."],
];

/** Weekday column (0 = Mon … 6 = Sun) for a YYYY-MM-DD date. */
export function weekdayIndex(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** Schedule slots for one day (non-empty cells only). */
export function slotsFor(date: string): { time: string; task: string }[] {
  const i = weekdayIndex(date);
  return WEEKLY_SCHEDULE.filter((r) => r.days[i]).map((r) => ({ time: r.time, task: r.days[i] }));
}
