import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { Card, PageHeader } from '@/components/ui/Layout';
import { ErrorState, LoadingBlock } from '@/components/ui/States';
import { useRows } from '@/hooks/useData';
import { useLookups } from '@/hooks/useLookups';
import { ResourceDetailPage } from '@/features/resources/ResourceDetailPage';
import { ResourceListPage } from '@/features/resources/ResourceListPage';
import type { ChecklistEntry, RunLogEntry } from '@/types/db';
import { formatDate, todayInTz, tzLabel } from '@/utils/time';
import {
  ALEXA_NOTE, ALEXA_QUERIES, CHECKLIST_COMMANDS, CHECKS, HOW_TO_USE, SCHEDULE_CODES, SCHEDULE_NOTE, WEEKDAYS, WEEKLY_SCHEDULE,
  nextAlexaQueries, weekdayIndex,
} from './data';
import { CHECK_KEYS, checklistDef, checksDone, deviceDef, deviceMapDef, runLogDef } from './defs';
import { activityWindow, minutesOf, slotStatuses, type SlotStatus } from './today';

const nowHmIn = (tz: string) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
const fmtMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;

/** Last Alexa query number logged (most recent first). */
function lastQueryNo(rows: RunLogEntry[]): number | null {
  const withQuery = rows
    .filter((r) => r.alexa_query_no && !r.deleted_at)
    .sort((a, b) => `${b.event_date}${b.start_time}`.localeCompare(`${a.event_date}${a.start_time}`));
  return withQuery[0]?.alexa_query_no ?? null;
}

function NextAlexa({ rows }: { rows: RunLogEntry[] }) {
  const next = nextAlexaQueries(lastQueryNo(rows));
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
 * Signature element: today's activity window with each planned slot as a
 * tick and each logged run-log row as a dot. A slot with no row is drawn
 * in the negative colour; the now line is the accent.
 */
function PlannedVsLogged({ date, slots, rows, nowHm }: { date: string; slots: SlotStatus[]; rows: RunLogEntry[]; nowHm: string }) {
  const { start, end } = activityWindow(date);
  const W = 1000;
  const x = (m: number) => ((Math.min(Math.max(m, start), end) - start) / (end - start)) * W;
  const now = minutesOf(nowHm);
  const hours: number[] = [];
  for (let h = Math.ceil(start / 60); h * 60 <= end; h += 1) hours.push(h * 60);
  const live = rows.filter((r) => r.event_date === date && !r.deleted_at);
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} 74`} preserveAspectRatio="none" className="h-[74px] w-full" role="img" aria-label={`Planned slots and logged events from ${fmtMin(start)} to ${fmtMin(end)}`}>
        <line x1="0" x2={W} y1="56" y2="56" stroke="#2b2b2e" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {hours.map((h) => (
          <line key={h} x1={x(h)} x2={x(h)} y1="52" y2="56" stroke="#3a3a3e" vectorEffect="non-scaling-stroke" />
        ))}
        {slots.map((s) => (
          <line
            key={s.time}
            x1={x(minutesOf(s.time))}
            x2={x(minutesOf(s.time))}
            y1="8"
            y2="26"
            stroke={s.state === 'missed' ? '#e5566f' : '#6d6e73'}
            strokeWidth={s.state === 'missed' ? 2 : 1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {live.map((r) => (
          <circle key={r.id} cx={x(minutesOf(r.start_time))} cy="40" r="3.2" fill="#2ee6c8" />
        ))}
        {now > start && now < end && <line x1={x(now)} x2={x(now)} y1="2" y2="56" stroke="#2ee6c8" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="relative mt-1 h-4 text-xs text-muted" aria-hidden="true">
        {hours.filter((_, i) => i % 2 === 0 || hours.length <= 6).map((h) => (
          <span key={h} className="absolute -translate-x-1/2 font-mono first:translate-x-0 last:-translate-x-full" style={{ left: `${(x(h) / W) * 100}%` }}>
            {fmtMin(h)}
          </span>
        ))}
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-px bg-[#6d6e73]" /> Planned slot</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-[2px] bg-negative" /> Slot with no log row</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-1.5 w-1.5 rounded-full bg-accent" /> Logged event</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-px bg-accent" /> Now ({nowHm})</span>
      </figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------ Today */

export function TodayPage() {
  const lk = useLookups();
  const runLog = useRows<RunLogEntry>('run_log', { orderBy: 'event_date', limit: 3000 });
  const checklists = useRows<ChecklistEntry>('daily_checklist', { orderBy: 'check_date', limit: 60 });
  const today = todayInTz(lk.tz);
  const nowHm = nowHmIn(lk.tz);

  if (runLog.isLoading || checklists.isLoading || lk.isLoading) return <LoadingBlock />;
  if (runLog.error) return <ErrorState error={runLog.error} onRetry={() => runLog.refetch()} />;

  const rows = runLog.data ?? [];
  const todays = rows.filter((r) => r.event_date === today && !r.deleted_at);
  const checklist = (checklists.data ?? []).find((c) => c.check_date === today);
  const slots = slotStatuses(today, rows, nowHm);
  const due = slots.filter((s) => s.state === 'logged' || s.state === 'missed');
  const logged = due.filter((s) => s.state === 'logged').length;
  const missed = slots.filter((s) => s.state === 'missed');
  const next = slots.find((s) => s.state === 'now' || s.state === 'later');
  const last = [...todays].sort((a, b) => b.start_time.localeCompare(a.start_time))[0];
  const day = WEEKDAYS[weekdayIndex(today)];
  const isSunday = weekdayIndex(today) === 6;

  const finding = isSunday
    ? 'Sunday is idle all day: log only unscripted events.'
    : [
        next ? `Next: ${next.time} ${next.task}` : 'No more scheduled activities today',
        due.length ? `${logged} of ${due.length} slots so far have a log row` : 'No slot is due yet',
        missed.length ? `${missed.map((m) => `${m.time} ${m.task}`).join(', ')} ${missed.length === 1 ? 'has' : 'have'} none` : '',
      ].filter(Boolean).join(' · ');

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 md:flex-row md:items-start">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold tracking-[-0.01em] md:text-[26px]">Today</h1>
          <p className="mt-1 text-sm text-ink-3">
            {day} {formatDate(today)} · {tzLabel(lk.tz)}
          </p>
          <p className={`mt-2 text-sm ${missed.length ? 'text-ink' : 'text-ink-2'}`}>{finding}</p>
        </div>
        <LinkButton to={checklist ? `/checklist/${checklist.id}` : `/checklist?new=1&check_date=${today}`} icon="validation">
          {checklist ? "Today's checklist" : "Start today's checklist"}
        </LinkButton>
      </header>

      {/* the answer figure leads; the rest are its siblings at the smaller size */}
      <section aria-label="Today in figures" className="card grid grid-cols-2 md:grid-cols-4">
        {[
          { label: 'Slots logged', value: due.length ? `${logged}` : '0', unit: due.length ? `/ ${due.length} due` : '', lead: true },
          { label: 'Events today', value: String(todays.length), unit: '' },
          { label: 'Checks done', value: String(checklist ? checksDone(checklist) : 0), unit: `/ ${CHECK_KEYS.length}` },
          { label: 'Last event', value: last ? last.start_time.slice(0, 8) : '—', unit: last ? last.device_code : '' },
        ].map((k, i) => (
          <div key={k.label} className={`flex flex-col gap-1 p-4 md:p-6 ${i % 2 ? 'border-l border-line' : ''} ${i === 2 ? 'border-t border-line md:border-l md:border-t-0' : ''} ${i === 3 ? 'border-t border-line md:border-t-0' : ''}`}>
            <span className="text-[13px] text-muted">{k.label}</span>
            <span className={`font-mono tracking-[-0.02em] ${k.lead ? 'text-[30px] leading-9' : 'text-xl leading-9'}`}>
              {k.value}
              {k.unit && <span className="ml-1.5 text-[13px] tracking-normal text-muted">{k.unit}</span>}
            </span>
          </div>
        ))}
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="card flex min-w-0 flex-col gap-5 p-4 md:p-6">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="flex-1 text-base font-semibold">Planned vs logged · {day}</h2>
            <Link to="/schedule" className="text-[13px] text-muted no-underline hover:text-ink">
              Full week
            </Link>
          </div>
          {isSunday || slots.length === 0 ? (
            <p className="text-sm text-ink-2">No scheduled activities today. Log only unscripted events (power cut, reboot, visitor).</p>
          ) : (
            <>
              <PlannedVsLogged date={today} slots={slots} rows={rows} nowHm={nowHm} />
              <ol className="gap-x-8 xl:columns-2">
                {slots.map((s) => (
                  <li key={s.time} className={`grid break-inside-avoid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-3 border-t border-rule py-2 text-sm ${s.state === 'later' ? 'text-muted' : ''}`}>
                    <span className="font-mono text-[13px] text-muted">{s.time}</span>
                    <span className={`min-w-0 truncate ${s.state === 'now' ? 'sel justify-self-start' : ''}`}>{s.task}</span>
                    <span className="justify-self-end text-[13px]">
                      {s.state === 'logged' && (
                        <span className="font-mono text-ink-3">
                          {s.rows.length} row{s.rows.length === 1 ? '' : 's'}
                          <span className="hidden sm:inline"> · {s.rows[0].start_time.slice(0, 8)}</span>
                        </span>
                      )}
                      {s.state === 'missed' && <Badge tone="danger">No log row</Badge>}
                      {s.state === 'now' && (
                        <Link to="/run-log?new=1" className="text-accent no-underline hover:text-accent-soft">
                          Log it now
                        </Link>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>

        <div className="flex flex-col gap-6">
          <Card title="Next Alexa queries" actions={<Link to="/schedule#alexa" className="text-[13px] text-muted no-underline hover:text-ink">All 12</Link>}>
            <NextAlexa rows={rows} />
            <p className="text-xs text-muted">Continues after the last query # in the run log. {ALEXA_NOTE}</p>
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
                    {v === 'done' ? (
                      <span className="text-ink">Done</span>
                    ) : v === 'issue' ? (
                      <Badge tone="danger">Issue</Badge>
                    ) : v === 'not_done' ? (
                      <span className="text-warning">Not done</span>
                    ) : v === 'yes' ? (
                      <Badge tone="danger">Yes</Badge>
                    ) : v === 'no' ? (
                      <span className="text-ink">No</span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- Schedule */

export function SchedulePage() {
  const lk = useLookups();
  const todayCol = weekdayIndex(todayInTz(lk.tz));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Schedule" eyebrow="Weekly activity schedule — repeat for both weeks">
        {SCHEDULE_NOTE}
      </PageHeader>

      <section className="card overflow-x-auto p-2 md:p-4" aria-label="Weekly schedule">
        <table className="w-full min-w-[820px] border-collapse text-[13px]">
          <thead>
            <tr>
              <th className="px-3 py-2.5 text-left text-xs font-normal text-muted">Time</th>
              {WEEKDAYS.map((d, i) => (
                <th key={d} className="px-3 py-2.5 text-left text-xs font-normal">
                  <span className={i === todayCol ? 'sel text-ink' : 'text-muted'}>
                    {d}
                    {i === todayCol ? ' · today' : ''}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEKLY_SCHEDULE.map((r) => (
              <tr key={r.time} className="border-t border-rule">
                <td className="whitespace-nowrap px-3 py-2 font-mono text-muted">{r.time}</td>
                {r.days.map((cell, i) => (
                  <td key={i} className={`px-3 py-2 ${i === todayCol ? 'bg-hover' : ''} ${!cell || cell.startsWith('IDLE') ? 'text-muted' : 'text-ink-2'}`}>
                    {cell || <span className="text-[#5a5b60]">—</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="flex flex-col gap-6">
        <Card title="Codes">
          <dl className="gap-x-10 lg:columns-2">
            {SCHEDULE_CODES.map(([code, text]) => (
              <div key={code} className="grid break-inside-avoid gap-1 border-t border-rule py-2.5 text-sm sm:grid-cols-[130px_1fr] sm:gap-4">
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
    </div>
  );
}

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
export const DeviceMapPage = () => <ResourceListPage def={deviceMapDef} />;
export const DeviceMapDetail = () => <ResourceDetailPage def={deviceMapDef} />;
export const RunLogPage = () => <ResourceListPage def={runLogDef} />;
export const RunLogDetail = () => <ResourceDetailPage def={runLogDef} allowRemove={false} />;

function useChecklistDef() {
  const runLog = useRows<RunLogEntry>('run_log', { orderBy: 'event_date', limit: 5000 });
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

