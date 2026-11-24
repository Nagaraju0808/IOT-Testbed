/**
 * Countdown for a timed activity (camera 5 min, music 2 min, T310 1 min,
 * rain plate 5 min, smoke test 3 min) that has been started with Log it and
 * not yet ended. It counts from the row's start time, so it is the same on
 * every phone and survives a page reload. When the time is up it beeps and
 * vibrates once and asks for End now.
 */
import { useEffect, useRef } from 'react';
import { minutesOf } from './today';

/** Seconds since `start` (HH:MM:SS) at `now` (HH:MM:SS), same day. */
export function elapsedSeconds(start: string, now: string): number {
  return Math.max(0, Math.round((minutesOf(now) - minutesOf(start)) * 60));
}

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/** Rows already announced, so a re-render or a second card does not beep again. */
const announced = new Set<string>();

function alertDone() {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    /* not supported */
  }
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.value = 0.15;
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.15);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch {
    /* audio blocked until the user has tapped the page */
  }
}

export function ActivityTimer({ rowId, start, now, minutes }: { rowId: string; start: string; now: string; minutes: number }) {
  const total = minutes * 60;
  const elapsed = elapsedSeconds(start, now);
  const left = total - elapsed;
  const done = left <= 0;
  const first = useRef(true);

  useEffect(() => {
    // do not beep for a timer that was already over when the page opened
    if (first.current) {
      first.current = false;
      if (done) announced.add(rowId);
      return;
    }
    if (done && !announced.has(rowId)) {
      announced.add(rowId);
      alertDone();
    }
  }, [done, rowId]);

  return (
    <div className="flex w-full flex-col gap-1.5" role="timer" aria-live="off">
      <div className="flex items-baseline gap-3">
        <span className={`font-mono text-[22px] leading-none ${done ? 'text-warning' : 'text-ink'}`}>{done ? `+${mmss(-left)}` : mmss(left)}</span>
        <span className={`text-[13px] ${done ? 'text-warning' : 'text-muted'}`}>
          {done ? `${minutes} min done — press End now` : `left of ${minutes} min · ${mmss(elapsed)} elapsed`}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full ${done ? 'bg-warning' : 'bg-accent'}`} style={{ width: `${Math.min(100, (elapsed / total) * 100)}%` }} />
      </div>
    </div>
  );
}
