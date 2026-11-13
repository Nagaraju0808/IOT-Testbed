import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Card, Mono, PageHeader } from '@/components/ui/Layout';
import { ErrorState, LoadingBlock } from '@/components/ui/States';
import { useRows } from '@/hooks/useData';
import { useLookups } from '@/hooks/useLookups';
import { ResourceDetailPage } from '@/features/resources/ResourceDetailPage';
import { ResourceForm } from '@/features/resources/ResourceForm';
import { ResourceListPage } from '@/features/resources/ResourceListPage';
import type { ActivitySchedule, ChecklistEntry, DayType, Device, RunLogEntry } from '@/types/db';
import { formatDate, todayInTz, tzLabel } from '@/utils/time';
import {
  ACTIVITY_DURATION_MIN, ALEXA_NOTE, ALEXA_QUERIES, CHECKLIST_COMMANDS, CHECKS, HOW_TO_USE, ONE_ROW_PER_DEVICE, SCHEDULE_CODES, SCHEDULE_NOTE, SMOKE_TEST_KEY, WEEKDAYS,
  alexaQueriesIn, nextAlexaQueries, weekdayIndex,
} from './data';
import { CHECK_KEYS, checklistDef, checksDone, deviceDef, deviceMapDef, methodLabel, nowHms, runLogDef, scheduleDef } from './defs';
import { lastQueryNo, NoteDialog, slotDevices, slotQueryNo, UnscriptedDialog, useLogActions } from './logging';
import { activityWarnings, RunStartForm, runDayLabel } from './run';
import { dayTypeOf, minutesOf, nextSlot, runDates, runDay, runProgress, scheduleFor, slotsFor, type Slot } from './today';

export { ProgressPage } from './run';
export { CapturesPage } from './captures';

const fmtMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;

/** Re-render every second (the Today page shows a live clock and states). */
function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** The queries of the next ALEXA slot still to log today (the schedule names them), else the next two in the list. */
function NextAlexa({ rows, slots }: { rows: RunLogEntry[]; slots: Slot[] }) {
  const slot = slots.find((s) => s.schedule.activity_key === 'ALEXA' && s.rows.length < s.expected && s.state !== 'missed');
  const named = slot ? alexaQueriesIn(slot.schedule.description) : [];
  const next = named.length ? named.slice(slot!.rows.length) : nextAlexaQueries(lastQueryNo(rows));
  return (
    <ol className="flex flex-col">
      {next.map((n) => {
        const q = ALEXA_QUERIES[n - 1];
        return (
          <li key={n} className="flex items-baseline gap-3 border-t border-rule py-2.5 first:border-t-0 first:pt-0">
            <span className="w-7 flex-none font-mono text-[13px] text-muted">#{q.no}</span>
            <span className="flex-1 text-sm">“{q.query}”</span>
            <span className="text-xs text-muted">{q.type}</span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Signature element: the day's activity window with each planned activity
 * as a tick and each logged run-log row as a dot. A missed activity is drawn
 * in the negative colour; the now line is the accent.
 */
function PlannedVsLogged({ slots, rows, now }: { slots: Slot[]; rows: RunLogEntry[]; now: number }) {
  const start = Math.min(9 * 60, ...slots.map((s) => minutesOf(s.time)));
  const end = Math.max(17 * 60, ...slots.map((s) => minutesOf(s.time) + 15));
  const W = 1000;
  const x = (m: number) => ((Math.min(Math.max(m, start), end) - start) / (end - start)) * W;
  const hours: number[] = [];
  for (let h = Math.ceil(start / 60); h * 60 <= end; h += 1) hours.push(h * 60);
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} 74`} preserveAspectRatio="none" className="h-[74px] w-full" role="img" aria-label={`Planned activities and logged events from ${fmtMin(start)} to ${fmtMin(end)}`}>
        <line x1="0" x2={W} y1="56" y2="56" stroke="#2b2b2e" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {hours.map((h) => (
          <line key={h} x1={x(h)} x2={x(h)} y1="52" y2="56" stroke="#3a3a3e" vectorEffect="non-scaling-stroke" />
        ))}
        {slots.map((s) => (
          <line key={s.schedule.id} x1={x(minutesOf(s.time))} x2={x(minutesOf(s.time))} y1="8" y2="26" stroke={s.state === 'missed' ? '#e5566f' : '#6d6e73'} strokeWidth={s.state === 'missed' ? 2 : 1} vectorEffect="non-scaling-stroke" />
        ))}
        {rows.map((r) => (
          <circle key={r.id} cx={x(minutesOf(r.start_time))} cy="40" r="3.2" fill={r.scripted === false ? '#d9a441' : '#2ee6c8'} />
        ))}
        {now > start && now < end && <line x1={x(now)} x2={x(now)} y1="2" y2="56" stroke="#2ee6c8" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="relative mt-1 h-4 text-xs text-muted" aria-hidden="true">
        {hours.filter((_, i) => i % 2 === 0).map((h) => (
          <span key={h} className="absolute -translate-x-1/2 font-mono first:translate-x-0 last:-translate-x-full" style={{ left: `${(x(h) / W) * 100}%` }}>
            {fmtMin(h)}
          </span>
        ))}
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-px bg-[#6d6e73]" /> Planned</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-[2px] bg-negative" /> Missed</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-1.5 w-1.5 rounded-full bg-accent" /> Logged</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-1.5 w-1.5 rounded-full bg-warning" /> Unscripted</span>
      </figcaption>
    </figure>
  );
}

const STATE_LABEL: Record<Slot['state'], string> = { logged: 'Logged', partial: 'Partly logged', missed: 'Missed', due: 'Now', later: '' };

/** One planned activity: what to do, its devices, its logged rows and the buttons. */
function SlotRow({ slot, isNext, date, log, onNote, lastQuery }: { slot: Slot; isNext: boolean; date: string; log: ReturnType<typeof useLogActions>; onNote: (r: RunLogEntry) => void; lastQuery: number | null }) {
  const s = slot.schedule;
  const timed = ACTIVITY_DURATION_MIN[s.activity_key];
  // old weekly template only: the Wednesday doors slot also carries the smoke test
  const smoke = s.activity_key !== SMOKE_TEST_KEY && weekdayIndex(date) === 2 && s.description.toLowerCase().includes('smoke test');
  const n = slot.rows.length;
  const part =
    s.activity_key === 'ALEXA' ? `query #${slotQueryNo(s, n, lastQuery)}`
    : ONE_ROW_PER_DEVICE.has(s.activity_key) ? slotDevices(s, n)[0]
    : `${n + 1} of ${slot.expected}`;
  // later activities get no button, so a mis-tap on a phone cannot log the wrong one
  const remaining = slot.state === 'later' && !isNext ? 0 : slot.expected - slot.rows.length;
  const tone = slot.state === 'missed' ? 'danger' : slot.state === 'partial' ? 'amber' : slot.state === 'logged' ? 'accent' : 'neutral';
  return (
    <li className={`flex flex-col gap-2 border-t border-rule py-3 ${isNext ? 'rounded-md bg-hover px-3 shadow-[inset_2px_0_0_#2ee6c8]' : ''} ${slot.state === 'later' && !isNext ? 'text-ink-3' : ''}`}>
      <div className="flex items-baseline gap-3">
        <span className="w-12 flex-none font-mono text-[15px]">{slot.time}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] leading-snug">{s.description}</span>
          <span className="mt-0.5 block font-mono text-xs text-muted">
            {s.device_codes.join(' ')} · {methodLabel(s.method)}
            {timed ? ` · ${timed} min` : ''}
          </span>
          {s.notes && <span className="mt-0.5 block text-xs text-ink-3">{s.notes}</span>}
        </span>
        {isNext && slot.state === 'later' ? <Badge tone="accent">Next</Badge> : STATE_LABEL[slot.state] && <Badge tone={tone}>{STATE_LABEL[slot.state]}</Badge>}
      </div>

      {slot.rows.length > 0 && (
        <ul className="flex flex-col gap-1.5 pl-[60px]">
          {slot.rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
              <Link to={`/run-log/${r.id}`} className="font-mono no-underline">
                {r.start_time.slice(0, 8)}
                {r.end_time ? `–${r.end_time.slice(0, 8)}` : ''}
              </Link>
              <span className="text-muted">
                {r.code}
                {r.alexa_query_no ? ` · query #${r.alexa_query_no}` : ''}
                {r.notes ? ` · ${r.notes}` : ''}
              </span>
              <span className="ml-auto flex gap-2">
                {timed && !r.end_time && (
                  <Button size="sm" variant="primary" loading={log.busy === `end:${r.id}`} onClick={() => log.endNow(r)}>
                    End now
                  </Button>
                )}
                <Button size="sm" onClick={() => onNote(r)}>
                  {r.notes ? 'Edit note' : 'Note'}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {(remaining > 0 || smoke) && (
        <div className="flex flex-wrap gap-2 pl-[60px]">
          {remaining > 0 && (
            <Button
              variant={isNext || slot.state === 'due' ? 'primary' : 'ghost'}
              className="min-h-10 flex-1 sm:flex-none"
              loading={log.busy === `log:${s.id}:false`}
              onClick={() => log.logSlot(s, false, n)}
            >
              {n ? `Log ${part}` : `${slot.state === 'missed' ? 'Log it (late)' : 'Log it'}${slot.expected > 1 ? ` · ${part}` : ''}`}
            </Button>
          )}
          {smoke && (
            <Button className="min-h-10 flex-1 sm:flex-none" loading={log.busy === `log:${s.id}:true`} onClick={() => log.logSlot(s, true)}>
              Log smoke test
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ Today */

export function TodayPage() {
  const lk = useLookups();
  const runLog = useRows<RunLogEntry>('run_log', { orderBy: 'event_date', limit: 10000 });
  const checklists = useRows<ChecklistEntry>('daily_checklist', { orderBy: 'check_date', limit: 60 });
  const now = useNow();
  const [noteRow, setNoteRow] = useState<RunLogEntry | null>(null);
  const [unscripted, setUnscripted] = useState(false);
  const rows = useMemo(() => runLog.data ?? [], [runLog.data]);
  const log = useLogActions(lk, rows);
  const today = todayInTz(lk.tz, now);
  const hms = nowHms(lk.tz, now);

  if (runLog.isLoading || checklists.isLoading || lk.isLoading) return <LoadingBlock />;
  if (runLog.error) return <ErrorState error={runLog.error} onRetry={() => runLog.refetch()} />;

  const todays = rows.filter((r) => r.event_date === today && !r.deleted_at).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const checklist = (checklists.data ?? []).find((c) => c.check_date === today);
  const slots = slotsFor(today, lk.schedule, rows, hms);
  const next = nextSlot(slots, hms);
  const due = slots.filter((s) => s.state !== 'later' && s.state !== 'due');
  const logged = due.filter((s) => s.state === 'logged').length;
  const missed = slots.filter((s) => s.state === 'missed');
  const unscriptedToday = todays.filter((r) => r.scripted === false);
  const smokeToday = todays.filter((r) => r.activity_key === SMOKE_TEST_KEY);
  const day = WEEKDAYS[weekdayIndex(today)];
  const dayType = dayTypeOf(today);
  const { activities } = runProgress(lk.run, lk.schedule, rows, today, hms);
  const warnings = lk.run.start ? activityWarnings(activities) : [];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 md:flex-row md:items-start">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold tracking-[-0.01em] md:text-[26px]">Today</h1>
          <p className="mt-1 text-sm text-ink-3">
            {day} {formatDate(today)} · <span className={lk.run.start ? 'text-ink' : ''}>{runDayLabel(lk.run, today)}</span>
          </p>
          <p className="mt-2 font-mono text-[28px] leading-none tracking-[-0.02em]" aria-live="off">
            {hms} <span className="text-sm tracking-normal text-muted">{tzLabel(lk.tz)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon="plus" className="min-h-10 flex-1 md:flex-none" onClick={() => setUnscripted(true)}>
            Log unscripted event
          </Button>
          <LinkButton to={checklist ? `/checklist/${checklist.id}` : `/checklist?new=1&check_date=${today}`} icon="validation" className="min-h-10 flex-1 md:flex-none">
            {checklist ? "Today's checklist" : 'Start checklist'}
          </LinkButton>
        </div>
      </header>

      {!lk.run.start && (
        <Card title="Set the start of the 14-day run">
          <RunStartForm lk={lk} />
        </Card>
      )}

      {warnings.length > 0 && (
        <Link to="/progress" className="card flex items-start gap-3 p-4 text-sm no-underline hover:bg-hover">
          <Badge tone="amber">Behind</Badge>
          <span className="min-w-0 flex-1 text-ink-2">{warnings.slice(0, 3).join(' · ')}{warnings.length > 3 ? ` · +${warnings.length - 3} more` : ''}</span>
          <span className="text-[13px] text-muted">Progress</span>
        </Link>
      )}

      <section aria-label="Today in figures" className="card grid grid-cols-2 md:grid-cols-4">
        {[
          { label: 'Activities logged', value: `${logged}`, unit: `/ ${due.length} due`, lead: true },
          { label: 'Missed', value: String(missed.length), unit: '', bad: missed.length > 0 },
          { label: 'Events today', value: String(todays.length), unit: unscriptedToday.length ? `${unscriptedToday.length} unscripted` : '' },
          { label: 'Checks done', value: String(checklist ? checksDone(checklist) : 0), unit: `/ ${CHECK_KEYS.length}` },
        ].map((k, i) => (
          <div key={k.label} className={`flex flex-col gap-1 p-4 md:p-6 ${i % 2 ? 'border-l border-line' : ''} ${i === 2 ? 'border-t border-line md:border-l md:border-t-0' : ''} ${i === 3 ? 'border-t border-line md:border-t-0' : ''}`}>
            <span className="text-[13px] text-muted">{k.label}</span>
            <span className={`font-mono tracking-[-0.02em] ${k.lead ? 'text-[30px] leading-9' : 'text-xl leading-9'} ${k.bad ? 'text-negative' : ''}`}>
              {k.value}
              {k.unit && <span className="ml-1.5 text-[13px] tracking-normal text-muted">{k.unit}</span>}
            </span>
          </div>
        ))}
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="card flex min-w-0 flex-col gap-4 p-4 md:p-6" aria-labelledby="plan-h">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 id="plan-h" className="flex-1 text-base font-semibold">
              {dayType === 'weekday' ? 'Weekday' : dayType === 'saturday' ? 'Saturday' : 'Sunday'} activities
            </h2>
            <Link to="/schedule" className="text-[13px] text-muted no-underline hover:text-ink">
              Schedule
            </Link>
          </div>
          {slots.length === 0 ? (
            <p className="text-sm text-ink-2">No planned activities today: idle all day. Log only unscripted events (power cut, reboot, visitor).</p>
          ) : (
            <>
              <PlannedVsLogged slots={slots} rows={todays} now={minutesOf(hms)} />
              <p className="text-[13px] text-ink-3">
                {next ? (
                  <>
                    Next: <span className="font-mono text-ink">{next.time}</span> {next.schedule.description}
                  </>
                ) : (
                  'No more planned activities today. 17:00–09:00 is idle.'
                )}
                {missed.length > 0 && <span className="text-negative"> · {missed.length} missed</span>}
                {smokeToday.length > 0 && ' · smoke test logged'}
              </p>
              <ol className="flex flex-col">
                {slots.map((s) => (
                  <SlotRow key={s.schedule.id} slot={s} isNext={s === next} date={today} log={log} onNote={setNoteRow} lastQuery={lastQueryNo(rows)} />
                ))}
              </ol>
            </>
          )}
        </section>

        <div className="flex flex-col gap-6">
          <Card title="Unscripted today" actions={<button type="button" className="text-[13px] text-accent hover:underline" onClick={() => setUnscripted(true)}>Log one</button>}>
            {unscriptedToday.length === 0 ? (
              <p className="text-sm text-muted">None so far.</p>
            ) : (
              <ul className="flex flex-col">
                {unscriptedToday.map((r) => (
                  <li key={r.id} className="flex flex-col gap-0.5 border-t border-rule py-2 text-[13px] first:border-t-0 first:pt-0">
                    <Link to={`/run-log/${r.id}`} className="no-underline">
                      <span className="font-mono">{r.start_time.slice(0, 8)}</span> · <span className="font-mono">{r.device_codes.join(' ')}</span> · {r.action}
                    </Link>
                    <span className="text-ink-3">{r.notes}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Next Alexa queries" actions={<Link to="/schedule#alexa" className="text-[13px] text-muted no-underline hover:text-ink">All 12</Link>}>
            <NextAlexa rows={rows} slots={slots} />
            <p className="text-xs text-muted">Log it on an ALEXA row fills in the query #. {ALEXA_NOTE}</p>
          </Card>

          <Card
            title="Today's checklist"
            actions={
              <Link to={checklist ? `/checklist/${checklist.id}` : `/checklist?new=1&check_date=${today}`} className="text-[13px] text-muted no-underline hover:text-ink">
                {checklist ? 'Open' : 'Start'}
              </Link>
            }
          >
            <ul className="flex flex-col">
              {CHECKS.map((c) => {
                const v = checklist ? (checklist[c.key as keyof ChecklistEntry] as string | null) : null;
                return (
                  <li key={c.key} className="flex items-center gap-3 border-t border-rule py-2 text-[13px] first:border-t-0 first:pt-0">
                    <span className="min-w-0 flex-1 text-ink-2">{c.label}</span>
                    {v === 'done' ? <span className="text-ink">Done</span>
                      : v === 'issue' ? <Badge tone="danger">Issue</Badge>
                      : v === 'not_done' ? <span className="text-warning">Not done</span>
                      : v === 'yes' ? <Badge tone="danger">Yes</Badge>
                      : v === 'no' ? <span className="text-ink">No</span>
                      : <span className="text-muted">—</span>}
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>

      <NoteDialog row={noteRow} onClose={() => setNoteRow(null)} />
      <UnscriptedDialog open={unscripted} onClose={() => setUnscripted(false)} lk={lk} />
    </div>
  );
}

/* --------------------------------------------------------------- Schedule */

const DAY_SECTIONS: { type: DayType; title: string; empty: string }[] = [
  { type: 'weekday', title: 'Weekday · Monday to Friday', empty: 'No weekday template activities.' },
  { type: 'saturday', title: 'Saturday', empty: 'No Saturday activities.' },
  { type: 'sunday', title: 'Sunday', empty: 'Idle all day: no activities.' },
];

export function SchedulePage() {
  const lk = useLookups();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const today = todayInTz(lk.tz);
  const todayType = dayTypeOf(today);
  // the run's dates, plus any other date that has its own rows
  const runDays = useMemo(() => {
    const dates = new Set([...runDates(lk.run), ...lk.schedule.filter((s) => s.run_date && !s.deleted_at).map((s) => s.run_date as string)]);
    return [...dates].sort();
  }, [lk.run, lk.schedule]);
  const [picked, setPicked] = useState<string | null>(null);
  if (lk.isLoading) return <LoadingBlock />;
  const day = picked ?? (runDays.includes(today) ? today : runDays[0]);
  const inForce = new Set(scheduleFor(today, lk.schedule).map((s) => s.id));
  const byType = (t: DayType) =>
    lk.schedule
      .filter((s) => !s.deleted_at && !s.run_date && s.day_type === t)
      .sort((a, b) => a.planned_time.localeCompare(b.planned_time) || a.sort_order - b.sort_order);
  const dayRows = day ? scheduleFor(day, lk.schedule) : [];
  const ownRows = day ? lk.schedule.some((s) => s.run_date === day && !s.deleted_at && s.active) : false;

  const row = (s: ActivitySchedule) => (
    <tr key={s.id} className={`cursor-pointer border-t border-rule hover:bg-hover ${s.active ? '' : 'text-muted'}`} onClick={() => navigate(`/schedule/${s.id}`)}>
      <td className="whitespace-nowrap py-2.5 pl-3 pr-3 align-top font-mono">{s.planned_time.slice(0, 5)}</td>
      <td className="py-2.5 pr-3 align-top">
        <Link to={`/schedule/${s.id}`} className="no-underline" onClick={(e) => e.stopPropagation()}>
          {s.description}
        </Link>
        <span className="mt-0.5 block font-mono text-xs text-muted md:hidden">
          {s.activity_key} · {s.device_codes.join(' ')}
        </span>
        {s.notes && <span className="mt-0.5 block text-xs text-ink-3">{s.notes}</span>}
        {!s.active && <span className="mt-0.5 block text-xs">Not active</span>}
        {s.active && s.day_type === todayType && !inForce.has(s.id) && <span className="mt-0.5 block text-xs text-warning">From {formatDate(s.effective_from)}</span>}
      </td>
      <td className="hidden py-2.5 pr-3 align-top font-mono text-[13px] font-medium md:table-cell">{s.activity_key}</td>
      <td className="hidden py-2.5 pr-3 align-top font-mono text-[13px] text-ink-3 md:table-cell">{s.device_codes.join(' ')}</td>
      <td className="hidden whitespace-nowrap py-2.5 pr-3 align-top text-[13px] text-ink-3 lg:table-cell">{methodLabel(s.method)}</td>
    </tr>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Schedule"
        eyebrow="Planned activities of the benign run, 13–27 Nov"
        actions={
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
            Add activity
          </Button>
        }
      >
        {SCHEDULE_NOTE} Every edit asks for a reason and keeps the old values.
      </PageHeader>

      {runDays.length > 0 && day && (
        <section className="card p-2 md:p-4" aria-labelledby="sch-run">
          <h2 id="sch-run" className="px-3 pb-3 pt-1 text-base font-semibold">
            Day by day · {runDayLabel(lk.run, day).replace(/ of \d+$/, '')}
            <span className="ml-3 text-[13px] font-normal text-muted">
              {WEEKDAYS[weekdayIndex(day)]} {formatDate(day)} · {dayRows.length} activit{dayRows.length === 1 ? 'y' : 'ies'}
              {!ownRows && dayRows.length > 0 ? ' (weekly template)' : ''}
            </span>
          </h2>
          <div role="tablist" aria-label="Day of the run" className="flex gap-1.5 overflow-x-auto px-3 pb-3">
            {runDays.map((d) => {
              const n = runDay(lk.run, d);
              return (
                <button
                  key={d}
                  type="button"
                  role="tab"
                  aria-selected={d === day}
                  onClick={() => setPicked(d)}
                  className={`flex min-w-[52px] flex-none flex-col items-center rounded-md border px-2 py-1.5 text-xs ${
                    d === day ? 'border-accent text-ink' : 'border-line-strong text-muted hover:bg-hover'
                  }`}
                >
                  <span className="font-mono">{n ? `D${n}` : d.slice(5)}</span>
                  <span className={d === today ? 'sel' : ''}>
                    {WEEKDAYS[weekdayIndex(d)]} {Number(d.slice(8))}
                  </span>
                </button>
              );
            })}
          </div>
          {dayRows.length === 0 ? (
            <p className="px-3 pb-2 text-sm text-ink-3">Idle all day: no scheduled activities. Log only unscripted events.</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead className="sr-only md:not-sr-only">
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 pl-3 pr-3 font-normal">Time</th>
                  <th className="py-2 pr-3 font-normal">What to do</th>
                  <th className="hidden py-2 pr-3 font-normal md:table-cell">Activity</th>
                  <th className="hidden py-2 pr-3 font-normal md:table-cell">Devices</th>
                  <th className="hidden py-2 pr-3 font-normal lg:table-cell">Method</th>
                </tr>
              </thead>
              <tbody>{dayRows.map(row)}</tbody>
            </table>
          )}
        </section>
      )}

      <h2 className="-mb-2 text-base font-semibold">Weekly template</h2>
      <p className="-mt-4 text-[13px] text-ink-3">Used only on dates that have no schedule of their own.</p>

      {DAY_SECTIONS.map((d) => {
        const list = byType(d.type);
        return (
          <section key={d.type} className="card p-2 md:p-4" aria-labelledby={`sch-${d.type}`}>
            <h2 id={`sch-${d.type}`} className="flex items-baseline gap-3 px-3 pb-2 pt-1 text-base font-semibold">
              <span className={d.type === todayType ? 'sel' : ''}>{d.title}</span>
              <span className="text-[13px] font-normal text-muted">
                {list.length} activit{list.length === 1 ? 'y' : 'ies'}
                {d.type === todayType ? ' · today' : ''}
              </span>
            </h2>
            {list.length === 0 ? (
              <p className="px-3 pb-2 text-sm text-ink-3">{d.empty}</p>
            ) : (
              <table className="w-full border-collapse text-sm">
                <thead className="sr-only md:not-sr-only">
                  <tr className="text-left text-xs text-muted">
                    <th className="py-2 pl-3 pr-3 font-normal">Time</th>
                    <th className="py-2 pr-3 font-normal">What to do</th>
                    <th className="hidden py-2 pr-3 font-normal md:table-cell">Activity</th>
                    <th className="hidden py-2 pr-3 font-normal md:table-cell">Devices</th>
                    <th className="hidden py-2 pr-3 font-normal lg:table-cell">Method</th>
                  </tr>
                </thead>
                <tbody>{list.map(row)}</tbody>
              </table>
            )}
            {d.type !== 'sunday' && <p className="px-3 pt-2 text-xs text-muted">17:00–09:00: idle.</p>}
          </section>
        );
      })}

      <div className="flex flex-col gap-6">
        <Card title="Codes">
          <dl className="gap-x-10 lg:columns-2">
            {SCHEDULE_CODES.map(([code, text]) => (
              <div key={code} className="grid break-inside-avoid gap-1 border-t border-rule py-2.5 text-sm sm:grid-cols-[150px_1fr] sm:gap-4">
                <dt className="font-medium">{code}</dt>
                <dd className="m-0 text-ink-2">{text}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title="Alexa queries — read exactly">
          <div id="alexa" />
          <ol className="gap-x-10 lg:columns-2">
            {ALEXA_QUERIES.map((q) => (
              <li key={q.no} className="flex break-inside-avoid gap-3 border-t border-rule py-2 text-sm">
                <span className="w-7 flex-none font-mono text-[13px] text-muted">#{q.no}</span>
                <span className="flex-1">{q.query}</span>
                <span className="text-xs text-muted">{q.type}</span>
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted">{ALEXA_NOTE}</p>
        </Card>
      </div>

      <Dialog open={adding} onClose={() => setAdding(false)} title="Add activity" wide>
        {adding && <ResourceForm def={scheduleDef} lk={lk} original={null} onCancel={() => setAdding(false)} onSaved={(r) => navigate(`/schedule/${r.id}`)} />}
      </Dialog>
    </div>
  );
}

export const ScheduleDetail = () => <ResourceDetailPage def={scheduleDef} />;

/* ------------------------------------------------------------------- Help */

export function HelpPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="How to use" eyebrow="Benign capture: activity schedule and run log" />
      <div className="flex flex-col gap-6">
        <Card title="Rules">
          <dl className="gap-x-10 xl:columns-2">
            {HOW_TO_USE.map(([k, v]) => (
              <div key={k} className="grid break-inside-avoid gap-1 border-t border-rule py-3 text-sm sm:grid-cols-[150px_1fr] sm:gap-4">
                <dt className="font-medium">{k}</dt>
                <dd className="m-0 text-ink-2">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title="Daily commands">
          <ul className="flex flex-col gap-2">
            {CHECKLIST_COMMANDS.map((c) => (
              <li key={c}>
                <code className="block break-all rounded-md bg-hover p-3 font-mono text-[13px] leading-5 text-ink-2">{c}</code>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Sheet pages */

export const DeviceTrackerPage = () => <ResourceListPage def={deviceDef} />;
export const DeviceTrackerDetail = () => <ResourceDetailPage def={deviceDef} />;
export const DeviceMapDetail = () => <ResourceDetailPage def={deviceMapDef} />;
export const RunLogPage = () => <ResourceListPage def={runLogDef} />;
export const RunLogDetail = () => <ResourceDetailPage def={runLogDef} allowRemove={false} />;

/** Device map, with a check that the Device tracker has the same IP and firmware. */
export function DeviceMapPage() {
  const devices = useRows<Device>('devices', { orderBy: 'serial_no', ascending: true });
  return (
    <ResourceListPage
      def={deviceMapDef}
      above={(map) => {
        const issues: string[] = [];
        for (const m of map) {
          if (m.deleted_at) continue;
          for (const d of (devices.data ?? []).filter((x) => x.map_code === m.code && !x.deleted_at)) {
            if (m.ip && /^\d+\.\d+\.\d+\.\d+$/.test(m.ip) && d.ip_identifier && !d.ip_identifier.includes(m.ip)) issues.push(`${m.code}: Device map IP ${m.ip}, Device tracker ${d.code} has ${d.ip_identifier}`);
            if (m.firmware && d.firmware_version && m.firmware !== d.firmware_version) issues.push(`${m.code}: Device map firmware ${m.firmware}, Device tracker ${d.code} has ${d.firmware_version}`);
          }
        }
        if (!devices.data) return null;
        return issues.length ? (
          <div role="status" className="card flex flex-col gap-1 p-4 text-sm">
            <span className="font-medium text-warning">Device map and Device tracker disagree</span>
            {issues.map((i) => (
              <Mono key={i} className="text-ink-2">{i}</Mono>
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-muted">Device map and Device tracker agree on IP and firmware for every linked device.</p>
        );
      }}
    />
  );
}

function useChecklistDef() {
  const runLog = useRows<RunLogEntry>('run_log', { orderBy: 'event_date', limit: 10000 });
  return useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of runLog.data ?? []) if (!r.deleted_at) counts.set(r.event_date, (counts.get(r.event_date) ?? 0) + 1);
    return checklistDef(counts);
  }, [runLog.data]);
}

export function ChecklistPage() {
  const def = useChecklistDef();
  return (
    <ResourceListPage
      def={def}
      below={
        <Card title="Commands for the evidence">
          <ul className="flex flex-col gap-2">
            {CHECKLIST_COMMANDS.map((c) => (
              <li key={c}>
                <code className="block break-all rounded-md bg-hover p-3 font-mono text-[13px] leading-5 text-ink-2">{c}</code>
              </li>
            ))}
          </ul>
        </Card>
      }
    />
  );
}

export function ChecklistDetail() {
  const def = useChecklistDef();
  return <ResourceDetailPage def={def} />;
}
