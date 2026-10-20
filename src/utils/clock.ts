/**
 * Clock synchronisation helpers (Module I). The status logic mirrors the
 * tg_clock_status trigger so the form can preview what will be stored.
 */

export type OffsetUnit = 's' | 'ms' | 'us' | 'ns';
export type SyncStatus = 'within_threshold' | 'exceeds_threshold' | 'not_measured' | 'no_threshold';

const FACTOR: Record<OffsetUnit, number> = { s: 1000, ms: 1, us: 1 / 1000, ns: 1 / 1_000_000 };

export function toMs(value: number | null | undefined, unit: OffsetUnit): number | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  return value * FACTOR[unit];
}

export function evaluateOffset(offsetMs: number | null, thresholdMs: number | null): SyncStatus {
  if (offsetMs === null) return 'not_measured';
  if (thresholdMs === null || !(thresholdMs > 0)) return 'no_threshold';
  return Math.abs(offsetMs) > thresholdMs ? 'exceeds_threshold' : 'within_threshold';
}

export const SYNC_STATUS_LABEL: Record<SyncStatus, string> = {
  within_threshold: 'Within threshold',
  exceeds_threshold: 'Exceeds threshold',
  not_measured: 'Not measured',
  no_threshold: 'No threshold set',
};

export function formatOffsetMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  const abs = Math.abs(ms);
  if (abs >= 1000) return `${(ms / 1000).toFixed(3)} s`;
  if (abs >= 1) return `${ms.toFixed(3)} ms`;
  return `${(ms * 1000).toFixed(1)} µs`;
}

export interface ChronyTracking {
  referenceId?: string;
  stratum?: number;
  /** System clock offset from NTP time in seconds; negative = local clock is behind ("slow"). */
  systemTimeOffsetS?: number;
  lastOffsetS?: number;
  rmsOffsetS?: number;
  leapStatus?: string;
  synchronised?: boolean;
}

/**
 * Parse the output of `chronyc tracking`. Only values actually present in
 * the pasted text are returned; nothing is guessed.
 */
export function parseChronyTracking(text: string): ChronyTracking {
  const out: ChronyTracking = {};
  const line = (label: string) => {
    const m = new RegExp(`^\\s*${label}\\s*:\\s*(.+)$`, 'mi').exec(text);
    return m ? m[1].trim() : undefined;
  };
  const ref = line('Reference ID');
  if (ref) out.referenceId = ref;
  const stratum = line('Stratum');
  if (stratum && /^\d+$/.test(stratum)) out.stratum = Number(stratum);

  const sys = line('System time');
  if (sys) {
    const m = /([0-9.]+(?:e-?\d+)?)\s+seconds?\s+(slow|fast)/i.exec(sys);
    if (m) out.systemTimeOffsetS = Number(m[1]) * (m[2].toLowerCase() === 'slow' ? -1 : 1);
  }
  const last = line('Last offset');
  if (last) {
    const m = /([+-]?[0-9.]+(?:e-?\d+)?)\s+seconds?/i.exec(last);
    if (m) out.lastOffsetS = Number(m[1]);
  }
  const rms = line('RMS offset');
  if (rms) {
    const m = /([+-]?[0-9.]+(?:e-?\d+)?)\s+seconds?/i.exec(rms);
    if (m) out.rmsOffsetS = Number(m[1]);
  }
  const leap = line('Leap status');
  if (leap) {
    out.leapStatus = leap;
    out.synchronised = /^normal$/i.test(leap) || /insert|delete/i.test(leap) ? true : /not synchron/i.test(leap) ? false : undefined;
  }
  return out;
}
