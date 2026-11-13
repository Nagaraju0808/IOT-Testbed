/** The 14-day benign run: its start setting and the Progress page. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Card, PageHeader, Progress } from '@/components/ui/Layout';
import { ErrorState, LoadingBlock, Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRefreshAll, useRows } from '@/hooks/useData';
import { useLookups, type Lookups } from '@/hooks/useLookups';
import { updateSetting } from '@/services/api';
import type { RunLogEntry } from '@/types/db';
import { formatDate, todayInTz } from '@/utils/time';
import { WEEKDAYS, weekdayIndex } from './data';
import { nowHms } from './defs';
import { runDay, runProgress, type ActivityProgress, type RunSettings } from './today';

/** "Day 3 of 14", or where today is relative to the run. */
export function runDayLabel(run: RunSettings, today: string): string {
  if (!run.start) return 'Run start not set';
  const n = runDay(run, today);
  if (n) return `Day ${n} of ${run.days}`;
  return today < run.start.slice(0, 10) ? `Run starts ${formatDate(run.start.slice(0, 10))}` : `Run ended (${run.days} days)`;
}

/** Set or change benign_run.start (local IST date and time). */
export function RunStartForm({ lk, onDone }: { lk: Lookups; onDone?: () => void }) {
  const toast = useToast();
  const refresh = useRefreshAll();
  const [value, setValue] = useState(lk.run.start ?? `${todayInTz(lk.tz)}T09:00`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return setError('Choose a date and a time.');
    if (lk.run.start && !window.confirm(`Change the run start from ${lk.run.start.replace('T', ' ')} to ${value.replace('T', ' ')}? Day numbers and progress are recalculated. The change is recorded in the history.`)) return;
    setBusy(true);
    setError(null);
    try {
      await updateSetting('benign_run.start', value);
      toast.success(`Run start set to ${value.replace('T', ' ')} IST`);
      await refresh();
      onDone?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <TextField label="Run start (IST)" type="datetime-local" mono wrapClass="w-full sm:w-64" value={value} onChange={(e) => setValue(e.target.value)} />
        <Button variant="primary" onClick={save} loading={busy}>
          {lk.run.start ? 'Change start' : 'Set start'}
        </Button>
      </div>
      <p className="text-xs text-muted">
        Day 1 is the start date; the run lasts {lk.run.days} days. Each activity type aims for {lk.run.target} logged events (smoke test: no target).
      </p>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}

const STATUS: Record<ActivityProgress['status'], { label: string; tone: 'accent' | 'neutral' | 'amber' | 'danger' }> = {
  done: { label: 'Target reached', tone: 'accent' },
  on_track: { label: 'On track', tone: 'neutral' },
  behind: { label: 'Behind', tone: 'amber' },
  cannot_reach: { label: 'Cannot reach target', tone: 'danger' },
  no_target: { label: 'No target', tone: 'neutral' },
};

/** The schedule itself plans fewer events than the target: no amount of logging reaches it. */
const scheduleLimited = (a: ActivityProgress) => a.target !== null && a.plannedTotal < a.target;

/** Activity types falling behind because planned activities were missed (Today page and Progress). */
export function activityWarnings(activities: ActivityProgress[]): string[] {
  return activities
    .filter((a) => a.status === 'behind' || (a.status === 'cannot_reach' && !scheduleLimited(a)))
    .map((a) =>
      a.status === 'cannot_reach'
        ? `${a.key}: at most ${a.possible} of ${a.target} still possible`
        : `${a.key}: ${a.logged} logged of ${a.plannedSoFar} planned so far`,
    );
}

export function ProgressPage() {
  const lk = useLookups();
  const runLog = useRows<RunLogEntry>('run_log', { orderBy: 'event_date', limit: 10000 });
  const [editing, setEditing] = useState(false);
  const today = todayInTz(lk.tz);

  if (runLog.isLoading || lk.isLoading) return <LoadingBlock />;
  if (runLog.error) return <ErrorState error={runLog.error} onRetry={() => runLog.refetch()} />;

  const { days, activities } = runProgress(lk.run, lk.schedule, runLog.data ?? [], today, nowHms(lk.tz));
  const warnings = activityWarnings(activities);
  const limited = activities.filter(scheduleLimited);
  const totals = days.filter((d) => d.date <= today).reduce((t, d) => ({ planned: t.planned + d.planned, logged: t.logged + d.logged, missed: t.missed + d.missed }), { planned: 0, logged: 0, missed: 0 });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Progress" eyebrow={runDayLabel(lk.run, today)}>
        {lk.run.start ? (
          <>
            Started {formatDate(lk.run.start.slice(0, 10))} {lk.run.start.slice(11, 16)} IST ·{' '}
            <button type="button" className="text-accent hover:underline" onClick={() => setEditing(!editing)}>
              {editing ? 'Close' : 'Change start'}
            </button>
          </>
        ) : (
          'Set the start of the run to see the days and the counts.'
        )}
      </PageHeader>

      {(!lk.run.start || editing) && (
        <Card title="Run start">
          <RunStartForm lk={lk} onDone={() => setEditing(false)} />
        </Card>
      )}

      {lk.run.start && (
        <>
          {warnings.length > 0 && (
            <Notice tone="warning" title={`${warnings.length} activity type${warnings.length > 1 ? 's are' : ' is'} falling behind`}>
              <ul className="mt-1 list-disc pl-5">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </Notice>
          )}

          <section className="card grid grid-cols-3" aria-label="Run so far">
            {[
              { label: 'Logged', value: totals.logged, unit: `/ ${totals.planned}` },
              { label: 'Missed', value: totals.missed, unit: '' },
              { label: 'Days', value: Math.max(0, Math.min(lk.run.days, (runDay(lk.run, today) ?? (today > lk.run.start.slice(0, 10) ? lk.run.days : 0)))), unit: `/ ${lk.run.days}` },
            ].map((k, i) => (
              <div key={k.label} className={`flex flex-col gap-1 p-4 md:p-6 ${i ? 'border-l border-line' : ''}`}>
                <span className="text-[13px] text-muted">{k.label}</span>
                <span className={`font-mono text-xl leading-9 ${k.label === 'Missed' && k.value ? 'text-negative' : ''}`}>
                  {k.value}
                  {k.unit && <span className="ml-1.5 text-[13px] text-muted">{k.unit}</span>}
                </span>
              </div>
            ))}
          </section>

          <div className="grid items-start gap-6 xl:grid-cols-2">
            <Card title="Per activity type" actions={<span className="text-[13px] text-muted">target {lk.run.target} each</span>}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] border-collapse text-[13px]">
                  <thead>
                    <tr className="text-left text-xs text-muted">
                      <th className="py-2 pr-3 font-normal">Activity</th>
                      <th className="py-2 pr-3 text-right font-normal">Logged</th>
                      <th className="py-2 pr-3 text-right font-normal">Planned so far</th>
                      <th className="py-2 pr-3 text-right font-normal">In the run</th>
                      <th className="w-[22%] py-2 pr-3 font-normal">vs target</th>
                      <th className="py-2 font-normal">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activities.map((a) => (
                      <tr key={a.key} className="border-t border-rule">
                        <td className="py-2 pr-3 font-mono font-medium">{a.key}</td>
                        <td className="py-2 pr-3 text-right font-mono">{a.logged}</td>
                        <td className="py-2 pr-3 text-right font-mono text-ink-3">{a.plannedSoFar}</td>
                        <td className="py-2 pr-3 text-right font-mono text-ink-3">{a.plannedTotal}</td>
                        <td className="py-2 pr-3">{a.target ? <Progress value={Math.min(100, (a.logged / a.target) * 100)} tone={a.status === 'cannot_reach' ? 'danger' : a.status === 'behind' ? 'amber' : 'accent'} /> : <span className="text-muted">—</span>}</td>
                        <td className="py-2">
                          {scheduleLimited(a) && a.status === 'cannot_reach' ? (
                            <Badge tone="neutral" title={`The schedule plans ${a.plannedTotal} in the run`}>Schedule plans {a.plannedTotal}</Badge>
                          ) : (
                            <Badge tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {limited.length > 0 && (
                <p className="text-[13px] text-ink-3">
                  The schedule plans fewer than {lk.run.target} over {lk.run.days} days for{' '}
                  {limited.map((a) => `${a.key} (${a.plannedTotal})`).join(', ')}. Add schedule rows (with a reason) if these need {lk.run.target}.
                </p>
              )}
              <p className="text-xs text-muted">
                Logged = scripted run-log rows of that activity (ALEXA: one per query, 2 per slot). "In the run" = rows the schedule plans over the {lk.run.days} days. "Cannot reach target" = even
                logging every remaining slot will not reach {lk.run.target}.
              </p>
            </Card>

            <Card title="Per day">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] border-collapse text-[13px]">
                  <thead>
                    <tr className="text-left text-xs text-muted">
                      <th className="py-2 pr-3 font-normal">Day</th>
                      <th className="py-2 pr-3 font-normal">Date</th>
                      <th className="py-2 pr-3 text-right font-normal">Planned</th>
                      <th className="py-2 pr-3 text-right font-normal">Logged</th>
                      <th className="py-2 pr-3 text-right font-normal">Missed</th>
                      <th className="py-2 text-right font-normal">Unscripted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {days.map((d) => (
                      <tr key={d.date} className={`border-t border-rule ${d.date === today ? 'bg-hover' : d.date > today ? 'text-muted' : ''}`}>
                        <td className="py-2 pr-3 font-mono">{d.day}</td>
                        <td className="py-2 pr-3">
                          <Link to={`/run-log?from=${d.date}&to=${d.date}`} className="no-underline">
                            <span className="font-mono">{d.date}</span> <span className="text-muted">{WEEKDAYS[weekdayIndex(d.date)]}</span>
                          </Link>
                          {d.date === today && <span className="sel ml-2 text-xs">today</span>}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono">{d.planned || '—'}</td>
                        <td className="py-2 pr-3 text-right font-mono">{d.date > today ? '' : d.logged}</td>
                        <td className={`py-2 pr-3 text-right font-mono ${d.missed ? 'text-negative' : ''}`}>{d.date > today ? '' : d.missed}</td>
                        <td className="py-2 text-right font-mono">{d.date > today ? '' : d.unscripted}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
