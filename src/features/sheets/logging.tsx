/**
 * One-tap logging for the Today page: "Log it" for a planned activity,
 * "End now" for timed ones, a note, and unscripted events. Every write goes
 * through save_record, so the database fills the Event ID, attribution and
 * history exactly as for a row added on the Run log page.
 */
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { ChipSelect, SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRefreshAll } from '@/hooks/useData';
import type { Lookups } from '@/hooks/useLookups';
import { saveRecord } from '@/services/api';
import type { ActivitySchedule, RunLogEntry } from '@/types/db';
import { todayInTz } from '@/utils/time';
import { alexaQueriesIn, nextAlexaQueries, ONE_ROW_PER_DEVICE, SCHEDULE_METHODS, SMOKE_TEST_DEVICES, SMOKE_TEST_KEY, UNSCRIPTED_ACTIONS } from './data';
import { nowHms } from './defs';

/** Last Alexa query number logged (most recent first). */
export function lastQueryNo(rows: RunLogEntry[]): number | null {
  const withQuery = rows
    .filter((r) => r.alexa_query_no && !r.deleted_at)
    .sort((a, b) => `${b.event_date}${b.start_time}`.localeCompare(`${a.event_date}${a.start_time}`));
  return withQuery[0]?.alexa_query_no ?? null;
}

/** Query # of the n-th row of an ALEXA slot: the query the schedule row names, else the next in the list. */
export function slotQueryNo(s: ActivitySchedule, index: number, lastQuery: number | null): number {
  return alexaQueriesIn(s.description)[index] ?? nextAlexaQueries(lastQuery, 1)[0];
}

/** Device(s) of the n-th row of a slot: PLUG is logged one plug per row (Tapo, then Wipro). */
export function slotDevices(s: ActivitySchedule, index: number): string[] {
  return ONE_ROW_PER_DEVICE.has(s.activity_key) ? [s.device_codes[Math.min(index, s.device_codes.length - 1)]] : s.device_codes;
}

/** Values of the run-log row created by "Log it" (pure, unit-tested). `index` = rows already logged for the slot. */
export function scheduledEventValues(
  s: ActivitySchedule,
  opts: { date: string; time: string; operator: string | null; lastQuery: number | null; smokeTest?: boolean; index?: number },
) {
  const index = opts.index ?? 0;
  if (opts.smokeTest) {
    return {
      event_date: opts.date, start_time: opts.time, device_codes: SMOKE_TEST_DEVICES, action: 'Smoke test button', method: 'Physical',
      scripted: true, operator_id: opts.operator, schedule_id: s.id, activity_key: SMOKE_TEST_KEY,
    };
  }
  const alexa = s.activity_key === 'ALEXA';
  return {
    event_date: opts.date,
    start_time: opts.time,
    device_codes: slotDevices(s, index),
    action: alexa ? 'Voice query' : s.description,
    method: SCHEDULE_METHODS.find((m) => m.value === s.method)?.runLog ?? null,
    scripted: true,
    operator_id: opts.operator,
    schedule_id: s.id,
    alexa_query_no: alexa ? slotQueryNo(s, index, opts.lastQuery) : null,
  };
}

export function useLogActions(lk: Lookups, allRows: RunLogEntry[]) {
  const toast = useToast();
  const refresh = useRefreshAll();
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<RunLogEntry>, message: (r: RunLogEntry) => string) => {
    setBusy(key);
    try {
      const r = await fn();
      toast.success(message(r));
      await refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return {
    busy,
    /** Log a planned activity now (start time = now, to the second). */
    logSlot: (s: ActivitySchedule, smokeTest = false, index = 0) => {
      const values = scheduledEventValues(s, { date: todayInTz(lk.tz), time: nowHms(lk.tz), operator: lk.me, lastQuery: lastQueryNo(allRows), smokeTest, index });
      return run(`log:${s.id}:${smokeTest}`, () => saveRecord<RunLogEntry>('run_log', null, values), (r) => `${r.code} logged at ${r.start_time.slice(0, 8)}`);
    },
    endNow: (r: RunLogEntry) =>
      run(`end:${r.id}`, () => saveRecord<RunLogEntry>('run_log', r.id, { end_time: nowHms(lk.tz) }), (x) => `${x.code} ended at ${x.end_time?.slice(0, 8)}`),
  };
}

/** Add or change the notes and end time of a logged row. */
export function NoteDialog({ row, onClose }: { row: RunLogEntry | null; onClose: () => void }) {
  const toast = useToast();
  const refresh = useRefreshAll();
  const [notes, setNotes] = useState('');
  const [end, setEnd] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setNotes(row?.notes ?? '');
    setEnd(row?.end_time?.slice(0, 8) ?? '');
    setError(null);
  }, [row]);
  if (!row) return null;

  const save = async () => {
    const endTime = end ? (end.length === 5 ? `${end}:00` : end) : null;
    if (endTime && endTime < row.start_time) return setError('End time cannot be before the start time.');
    setBusy(true);
    try {
      await saveRecord('run_log', row.id, { notes: notes.trim() || null, end_time: endTime });
      toast.success(`${row.code} updated`);
      await refresh();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${row.code} · ${row.action}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-3">
          Started <span className="font-mono text-ink">{row.start_time.slice(0, 8)}</span> IST · {row.device_codes.join(' ')}
        </p>
        <TextField label="End time (IST)" type="time" step={1} mono value={end} onChange={(e) => setEnd(e.target.value)} help="Leave empty for an instant action." />
        <TextAreaField label="Notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Dialog>
  );
}

/** Unscripted event: power cut, reboot, visitor, a device reacting on its own … A note is required. */
export function UnscriptedDialog({ open, onClose, lk }: { open: boolean; onClose: () => void; lk: Lookups }) {
  const toast = useToast();
  const refresh = useRefreshAll();
  const [start, setStart] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  const [action, setAction] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStart(nowHms(lk.tz));
      setCodes([]);
      setAction('');
      setNotes('');
      setErrors({});
      setSaveError(null);
    }
  }, [open, lk.tz]);

  const save = async () => {
    const e: Record<string, string> = {};
    if (!/^\d{2}:\d{2}(:\d{2})?$/.test(start)) e.start = 'Use 24-hour time HH:MM:SS.';
    if (!codes.length) e.codes = 'Choose at least one device (ALL = whole testbed).';
    if (!action) e.action = 'Choose what happened.';
    if (!notes.trim()) e.notes = 'A note is required for an unscripted event.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setSaveError(null);
    try {
      const r = await saveRecord<RunLogEntry>('run_log', null, {
        event_date: todayInTz(lk.tz),
        start_time: start.length === 5 ? `${start}:00` : start,
        device_codes: codes,
        action,
        method: 'Other',
        scripted: false,
        operator_id: lk.me,
        notes: notes.trim(),
      });
      toast.success(`${r.code} logged at ${r.start_time.slice(0, 8)}`);
      await refresh();
      onClose();
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Log unscripted event"
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} loading={busy}>
            Log event
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-3">For anything that is not in the schedule: power cut, reboot, visitor, someone touching a device, a device reacting on its own, firmware update, Wi-Fi change.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Time it happened (IST)" type="time" step={1} mono required value={start} error={errors.start} onChange={(e) => setStart(e.target.value)} help="Now, to the second. Change it if it happened earlier today." />
          <SelectField
            label="What happened"
            required
            placeholder="Choose…"
            options={UNSCRIPTED_ACTIONS.map((a) => ({ value: a, label: a }))}
            value={action}
            error={errors.action}
            onChange={(e) => setAction(e.target.value)}
          />
        </div>
        <ChipSelect label="Devices involved *" options={lk.deviceMap.map((d) => ({ value: d.code, label: d.code }))} value={codes} onChange={setCodes} error={errors.codes} help="ALL = the whole testbed (e.g. a power cut)." />
        <TextAreaField label="Note" required rows={3} value={notes} error={errors.notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Camera uploaded a motion clip on its own at 14:02; nobody was in the lab." />
        {saveError && <Notice tone="error" title="Not saved">{saveError}</Notice>}
      </div>
    </Dialog>
  );
}
