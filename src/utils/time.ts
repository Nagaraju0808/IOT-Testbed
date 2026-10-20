/**
 * Time helpers. All timestamps are stored as timestamptz (UTC) in the
 * database and shown/entered in the team's configured timezone
 * (app.timezone setting, default Asia/Kolkata), independent of the
 * browser's own timezone.
 */

export const DEFAULT_TZ = 'Asia/Kolkata';

type Parts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

function partsInTz(date: Date, tz: string): Parts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const p: Record<string, number> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== 'literal') p[part.type] = Number(part.value);
  }
  return { year: p.year, month: p.month, day: p.day, hour: p.hour % 24, minute: p.minute, second: p.second };
}

/** Offset of `tz` from UTC at `date`, in milliseconds (e.g. +05:30 -> 19800000). */
export function tzOffsetMs(date: Date, tz: string): number {
  const p = partsInTz(date, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** "2026-10-20T14:30" (wall-clock time in tz) -> ISO string in UTC. */
export function localInputToIso(local: string, tz: string = DEFAULT_TZ): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(local.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number) as unknown as number[];
  const guess = Date.UTC(y, mo - 1, d, h, mi, s || 0);
  let ts = guess - tzOffsetMs(new Date(guess), tz);
  // second pass handles DST transitions
  ts = guess - tzOffsetMs(new Date(ts), tz);
  return new Date(ts).toISOString();
}

/** ISO timestamp -> "YYYY-MM-DDTHH:mm" wall-clock value in tz (for datetime-local inputs). */
export function isoToLocalInput(iso: string | null | undefined, tz: string = DEFAULT_TZ): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const p = partsInTz(date, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Today's date (YYYY-MM-DD) in tz. */
export function todayInTz(tz: string = DEFAULT_TZ, now: Date = new Date()): string {
  const p = partsInTz(now, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Date part (YYYY-MM-DD) of an ISO timestamp, as seen in tz. */
export function dateInTz(iso: string, tz: string = DEFAULT_TZ): string {
  return isoToLocalInput(iso, tz).slice(0, 10);
}

/** Short timezone label, e.g. "IST" or "GMT+5:30". */
export function tzLabel(tz: string = DEFAULT_TZ, at: Date = new Date()): string {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName')?.value;
  if (tz === 'Asia/Kolkata') return 'IST';
  return name ?? tz;
}

export function formatDateTime(iso: string | null | undefined, tz: string = DEFAULT_TZ, withTz = true): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const s = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
  return withTz ? `${s} ${tzLabel(tz, d)}` : s;
}

export function formatTime(iso: string | null | undefined, tz: string = DEFAULT_TZ): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    new Date(iso),
  );
}

/** "2026-10-20" -> "20 Oct 2026" (no timezone shift: it is a calendar date). */
export function formatDate(date: string | null | undefined): string {
  if (!date) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return date;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`;
}

/** Mirrors daily_reports.total_hours: handles overnight sessions and breaks. */
export function hoursBetween(start: string | null | undefined, end: string | null | undefined, breakMinutes = 0): number | null {
  const toMin = (t: string) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(t);
    return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  };
  if (!start || !end) return null;
  const s = toMin(start);
  const e = toMin(end);
  if (Number.isNaN(s) || Number.isNaN(e)) return null;
  let diff = e - s;
  if (diff < 0) diff += 24 * 60;
  return Math.round(((diff - breakMinutes) / 60) * 100) / 100;
}

/** 5400 -> "1h 30m"; 45 -> "45s". */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds)) return '—';
  if (seconds < 60) return `${seconds}s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h === 0) return s ? `${m}m ${s}s` : `${m}m`;
  return `${h}h ${pad(m)}m`;
}

/** Monday-based ISO week start (YYYY-MM-DD) for a calendar date. */
export function weekStart(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - day);
  return dt.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function dateToUtcMs(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Whole days from a to b (both YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  return Math.round((dateToUtcMs(b) - dateToUtcMs(a)) / 86400000);
}
