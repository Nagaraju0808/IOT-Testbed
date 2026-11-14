/**
 * Reference content copied from "Benign_Activity_Schedule_and_Run_Log.xlsx"
 * (tabs: How to use, Alexa queries, Lists, Daily checklist). The activity
 * schedule itself lives in the database (activity_schedule) so it can only
 * change with a reason; SCHEDULE_SEED mirrors its seed for preview and tests.
 * To change the Alexa list or the drop-down choices, edit this file and
 * push — Vercel redeploys automatically.
 */

/** "Lists" tab, column A — choices for Run log › Action. */
export const ACTIONS = [
  'Live view',
  'Music play (app)',
  'Music stop (app)',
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
  'Visitor in lab',
  'Device touched by someone',
  'Device reacted on its own',
  'Wi-Fi change',
  'Correction',
  'Other',
];

/** Actions offered for an unscripted event (scripted = false). */
export const UNSCRIPTED_ACTIONS = [
  'Power cut',
  'Power restored',
  'Reboot',
  'Visitor in lab',
  'Device touched by someone',
  'Device reacted on its own',
  'Firmware update',
  'Wi-Fi change',
  'Network change',
  'Device re-paired',
  'Other',
];

/** "Lists" tab, column B — choices for Run log › Method. */
export const METHODS = ['In person', 'App (mobile data)', 'Voice', 'Physical', 'Script (Pi)', 'Automatic', 'Other'];

/** Schedule method -> the Run log method written when the activity is logged. */
export const SCHEDULE_METHODS: { value: string; label: string; runLog: string }[] = [
  { value: 'in_person', label: 'In person', runLog: 'In person' },
  { value: 'app_mobile_data', label: 'App on mobile data', runLog: 'App (mobile data)' },
  { value: 'voice', label: 'Voice', runLog: 'Voice' },
  { value: 'physical_switch', label: 'Physical switch', runLog: 'Physical' },
];

/** "Lists" tab, column D — values for the daily checklist checks. */
export const CHECK_VALUES = [
  { value: 'done', label: 'Done' },
  { value: 'not_done', label: 'Not done' },
  { value: 'issue', label: 'Issue' },
];

/**
 * Daily checklist items, in the order they are done. `kind` check =
 * Done / Not done / Issue, yesno = Yes / No.
 */
export const CHECKS: { key: string; label: string; kind: 'check' | 'yesno' }[] = [
  { key: 'monitor_wifi_off', label: 'Monitor Wi-Fi off during capture', kind: 'check' },
  { key: 'capture_running', label: 'Capture window still running (dumpcap)', kind: 'check' },
  { key: 'files_corrected', label: "Yesterday's files corrected, all PASS", kind: 'check' },
  { key: 'drops_zero', label: 'Drops = 0 (capinfos, all files)', kind: 'check' },
  { key: 'chrony_am', label: 'Pi chronyc tracking saved (AM)', kind: 'check' },
  { key: 'chrony_pm', label: 'Pi chronyc tracking saved (PM)', kind: 'check' },
  { key: 'stripchart_saved', label: 'Monitor stripchart saved', kind: 'check' },
  { key: 'dnsmasq_saved', label: 'dnsmasq leases + log saved', kind: 'check' },
  { key: 'telemetry_ok', label: 'Pi telemetry log OK', kind: 'check' },
  { key: 'backup_copied', label: 'Backup copied', kind: 'check' },
  { key: 'rain_plate_dried', label: 'Rain plate dried', kind: 'check' },
  { key: 'soil_pot_ok', label: 'Soil pot OK', kind: 'check' },
  { key: 'unknown_device', label: 'Unknown device in .240–.250 (other than the HUB)?', kind: 'yesno' },
];

/** "Daily checklist" tab, Commands section. */
export const CHECKLIST_COMMANDS = [
  'Pi:  chronyc tracking > ~/evidence/chrony_$(date +%F_%H%M).txt',
  'Pi:  cp /var/lib/misc/dnsmasq.leases ~/evidence/leases_$(date +%F).txt ; journalctl -u dnsmasq --since today > ~/evidence/dhcp_$(date +%F).txt',
  'Monitor:  w32tm /stripchart /computer:192.168.0.50 /samples:30 /period:10 /dataonly > C:\\captures\\evidence\\stripchart_<date>.txt',
  'Monitor:  python correct_timestamps.py C:\\captures\\<yesterday>*.pcapng --out C:\\captures\\corrected   (every file PASS? then upload correction_summary.csv on the Captures page)',
  'Monitor:  capinfos C:\\captures\\<yesterday>*.pcapng   (dropped packets must be 0 for every file)',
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
  { no: 13, query: "Alexa, what's the temperature outside?", type: 'Info' },
  { no: 14, query: 'Alexa, who wrote the Ramayana?', type: 'Info' },
];
export const ALEXA_NOTE = "During the run every ALEXA slot names its two queries. Streaming queries (news): let play ~1 min, then the next query is 'stop'.";

const norm = (q: string) =>
  q.toLowerCase().replace(/\(.*?\)/g, '').replace(/^\s*alexa,?\s*/, '').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Query numbers named in a schedule row, e.g.
 * 'Alexa, 2 queries: "What's the time?" then "What's the weather in Warangal?"' -> [1, 2].
 * Empty when the row names no queries (then the list order is used).
 */
export function alexaQueriesIn(description: string): number[] {
  const quoted = [...description.matchAll(/"([^"]+)"/g)].map((m) => norm(m[1]));
  return quoted.map((q) => ALEXA_QUERIES.find((a) => norm(a.query) === q)?.no).filter((n): n is number => n !== undefined);
}

/** Next query numbers to read, continuing after the last one logged (wraps after #12). */
export function nextAlexaQueries(lastLogged: number | null, count = 2): number[] {
  const n = 12; // the original rotation; #13-#14 are only used when a schedule row names them
  const start = lastLogged && lastLogged >= 1 && lastLogged <= n ? lastLogged : 0;
  return Array.from({ length: count }, (_, i) => ((start + i) % n) + 1);
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** A weekday / Saturday pattern of activities, used only to generate the preview's sample schedule and in tests. */
export const SCHEDULE_SEED: [day: 'weekday' | 'saturday', time: string, key: string, description: string, devices: string, method: string][] = [
  ['weekday', '09:00', 'LIGHTS_ON', 'Lights ON', 'LIGHTS', 'physical_switch'],
  ['weekday', '09:15', 'PLUG', 'Toggle Tapo plug, then Wipro plug (app)', 'TAPO,WIPRO', 'app_mobile_data'],
  ['weekday', '09:30', 'DOOR_MOTION', 'Open/close both doors fully + walk past PIR', 'DOOR1,DOOR2,ESP3', 'in_person'],
  ['weekday', '09:45', 'ALEXA', '2 Alexa voice queries (next 2 from list)', 'ECHO', 'voice'],
  ['weekday', '10:00', 'CAM', 'Camera live view 5 min (app)', 'CAM', 'app_mobile_data'],
  ['weekday', '10:15', 'SOIL', 'Water the soil pot a little', 'ESP1', 'in_person'],
  ['weekday', '10:30', 'DIST', 'Object ~30 cm in front of HC-SR04, 10 s', 'ESP2', 'in_person'],
  ['weekday', '10:45', 'PLUG', 'Toggle Tapo plug, then Wipro plug (app)', 'TAPO,WIPRO', 'app_mobile_data'],
  ['weekday', '11:00', 'DOOR_MOTION', 'Doors + PIR (Wednesday: also smoke test)', 'DOOR1,DOOR2,ESP3', 'in_person'],
  ['weekday', '11:15', 'ECHO_APP', 'Play music 2 min from Alexa app, then stop', 'ECHO', 'app_mobile_data'],
  ['weekday', '11:30', 'ALEXA', '2 Alexa voice queries', 'ECHO', 'voice'],
  ['weekday', '11:45', 'T100', 'Walk past the Tapo T100 only', 'T100,HUB', 'in_person'],
  ['weekday', '12:00', 'DOOR_MOTION_DIST', 'Doors + PIR + distance', 'DOOR1,DOOR2,ESP3,ESP2', 'in_person'],
  ['weekday', '12:15', 'PLUG', 'Toggle Tapo plug, then Wipro plug (app)', 'TAPO,WIPRO', 'app_mobile_data'],
  ['weekday', '12:30', 'TOUCH', 'Tap touch sensor 3 times, about 1 per second', 'ESP1', 'in_person'],
  ['weekday', '13:00', 'CAM', 'Camera live view 5 min (app)', 'CAM', 'app_mobile_data'],
  ['weekday', '13:15', 'T310', 'Hold Tapo T310 in hand for 1 minute', 'T310,HUB', 'in_person'],
  ['weekday', '13:30', 'ALEXA', '2 Alexa voice queries', 'ECHO', 'voice'],
  ['weekday', '13:45', 'PLUG', 'Toggle Tapo plug, then Wipro plug (app)', 'TAPO,WIPRO', 'app_mobile_data'],
  ['weekday', '14:00', 'DOOR_MOTION', 'Doors + PIR', 'DOOR1,DOOR2,ESP3', 'in_person'],
  ['weekday', '14:15', 'RAIN', 'Water drops on rain plate; dry it at 14:20', 'ESP1', 'in_person'],
  ['weekday', '14:30', 'DIST', 'Distance sensor', 'ESP2', 'in_person'],
  ['weekday', '14:45', 'ECHO_APP', 'Play music 2 min from Alexa app, then stop', 'ECHO', 'app_mobile_data'],
  ['weekday', '15:00', 'ALEXA', '2 Alexa voice queries', 'ECHO', 'voice'],
  ['weekday', '15:15', 'PLUG', 'Toggle Tapo plug, then Wipro plug (app)', 'TAPO,WIPRO', 'app_mobile_data'],
  ['weekday', '15:30', 'DOOR_MOTION', 'Doors + PIR', 'DOOR1,DOOR2,ESP3', 'in_person'],
  ['weekday', '15:45', 'CAM', 'Camera live view 5 min (app)', 'CAM', 'app_mobile_data'],
  ['weekday', '16:00', 'DIST', 'Distance sensor', 'ESP2', 'in_person'],
  ['weekday', '16:15', 'T100', 'Walk past the Tapo T100 only', 'T100,HUB', 'in_person'],
  ['weekday', '16:30', 'ALEXA', '2 Alexa voice queries', 'ECHO', 'voice'],
  ['weekday', '16:45', 'TOUCH', 'Tap touch sensor 3 times, about 1 per second', 'ESP1', 'in_person'],
  ['weekday', '16:55', 'LIGHTS_OFF', 'Lights OFF', 'LIGHTS', 'physical_switch'],
  ['saturday', '10:00', 'CAM', 'Camera live view 5 min (app)', 'CAM', 'app_mobile_data'],
  ['saturday', '10:45', 'PLUG', 'Toggle Tapo plug, then Wipro plug (app)', 'TAPO,WIPRO', 'app_mobile_data'],
  ['saturday', '11:15', 'ECHO_APP', 'Play music 2 min from Alexa app, then stop', 'ECHO', 'app_mobile_data'],
  ['saturday', '12:15', 'PLUG', 'Toggle Tapo plug, then Wipro plug (app)', 'TAPO,WIPRO', 'app_mobile_data'],
];

/** Activities with a duration: the Today page offers "End now". Minutes. */
export const ACTIVITY_DURATION_MIN: Record<string, number> = { CAM: 5, ECHO_APP: 2, T310: 1, SMOKE_TEST: 3, RAIN: 5 };

/** Run-log rows expected per slot: ALEXA = one row per query, PLUG = one row per plug. */
export const ROWS_PER_SLOT: Record<string, number> = { ALEXA: 2, PLUG: 2 };

/** Activities logged one device per row, in the order of the schedule row's devices (Tapo, then Wipro). */
export const ONE_ROW_PER_DEVICE = new Set(['PLUG']);

/** Activity key of the Wednesday smoke test, logged from the 11:00 slot. It has no target. */
export const SMOKE_TEST_KEY = 'SMOKE_TEST';
export const SMOKE_TEST_DEVICES = ['SMOKE1', 'SMOKE2'];

export const SCHEDULE_NOTE =
  'Each day of the run (13–27 Nov) has its own activities and times: pick the day below. Times are targets — log the ACTUAL time (the Today page records it to the second). 17:00–09:00 is idle every day; Sunday is idle all day.';

/** Activity codes used in the schedule. */
export const SCHEDULE_CODES: [string, string][] = [
  ['DAILY SCHEDULE', 'From 13 to 27 Nov every day has its own times, order and number of activities (workbook "14-Day Run 13–27 Nov", seed 20261113).'],
  ['ALL ACTIVITY', 'Weekdays 09:00–17:00 only. Never two activities at the same time: the spacing keeps each event separate in the data.'],
  ['DOOR_MOTION', 'Open and close DOOR1 and DOOR2 fully, then walk past the ESP32-03 PIR once.'],
  ['DIST', 'Place and remove an object ~30 cm in front of the HC-SR04 (ESP32-02) for ~10 s.'],
  ['ALEXA', 'Speak 2 queries from the Alexa list, in order. One log row per query (Query # column).'],
  ['SMOKE_TEST', 'Smoke test days (16 and 20 Nov): press the Ledgebit button, 3 minutes later the Rocktech button (loud!). Log it at the first press, End now at the second.'],
  ['LIGHTS', 'Lab lights ON at 09:00 and OFF at 16:55 (affects LDR readings).'],
  ['APP activities', 'PLUG, CAM and ECHO_APP are done from a phone on MOBILE DATA (can be done in the lab), never on the testbed Wi-Fi.'],
  ['PLUG', 'In the Tapo app toggle the Tapo plug, then in the Wipro app toggle the Wipro plug: one log row each (Log it logs TAPO, then WIPRO). Plugs alternate ON/OFF each time.'],
  ['CAM', 'Open the Qubo app, live view for 5 minutes, close. Press End now when you close it.'],
  ['ECHO_APP', 'In the Alexa app, play music on the Echo Pop for ~2 minutes, then stop it from the app. Press End now when it stops.'],
  ['SOIL / RAIN / TOUCH', 'ESP32-01: water the soil pot a little; a few water drops on the rain plate (dry it 5 minutes later, then End now); tap the touch sensor 3 times.'],
  ['T100 / T310', 'Tapo sensors via the H100 hub: walk past the T100 only; hold the T310 in your hand for 1 minute.'],
  ['IDLE', '17:00–09:00 every day, Saturday apart from its 4 app activities, and all of Sunday: no interaction. Log only unscripted events (power cut, reboot, visitor).'],
];

/** "How to use" tab (adapted to the website). */
export const HOW_TO_USE: [string, string][] = [
  ['Purpose', 'Plan every benign activity in advance and record exactly when it happened. The run log is the ground truth for event labels in the dataset.'],
  ['Times', 'All times are India time (IST, Asia/Kolkata), 24-hour, with seconds. Use a phone with automatic network time ON.'],
  ['Pages', 'Today → the day\'s activities with a Log it button for each. Progress → the 14-day run so far. Schedule → the planned activities. Run log → every event. Daily checklist → evidence to save every day. Captures → the hourly files and their timestamp correction. Device map / Device tracker → the hardware.'],
  ['Scripted events', 'On the Today page press Log it when you START the activity: the time is recorded to the second. Press End now when a timed activity (camera, music, T310) ends. A slot with no log 15 minutes after its planned time shows as missed.'],
  ['Unscripted events', 'Use Log unscripted event for everything else: power cut, router/Pi reboot, firmware update, someone touching a device, visitors, a device reacting on its own (e.g. camera motion upload), Wi-Fi changes. A note is required.'],
  ['Schedule rule', 'Each day of the run (13–27 Nov) has its own schedule, shown on the Today page. Capture runs Fri 13 Nov 16:30 to Fri 27 Nov 16:30. Activities on weekdays 09:00–17:00 only (Saturday: 4 short app activities; Sunday idle). App activities (plugs, camera, Echo music) always from a phone on MOBILE DATA. The schedule can only be changed with a reason, and every change is kept.'],
  ['Idle periods', '17:00–09:00 every day, Saturday apart from its 4 app activities, and all of Sunday: NO interaction. Do not enter the lab area near the sensors if possible; if you must, log it.'],
  ['Camera', 'Point the camera at a fixed scene with no people. View it only from a phone on MOBILE DATA (not the testbed Wi-Fi).'],
  ['Phones and laptops', 'No phone or laptop on the testbed Wi-Fi except registered lab devices. The monitor laptop Wi-Fi stays off during capture.'],
  ['Corrections', "Run-log rows can be edited; the website keeps every old value in the row's History. For a wrong event you can also add a new row with Action = 'Correction' and explain in Notes."],
  ['Deleting a row', "Open the row and press Remove (a reason is optional). It is hidden from the list but kept with its history — tick 'Show removed' on the Run log page to find it again and Restore it if needed. Nothing is ever permanently deleted from the website."],
];

/** Weekday column (0 = Mon … 6 = Sun) for a YYYY-MM-DD date. */
export function weekdayIndex(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}
