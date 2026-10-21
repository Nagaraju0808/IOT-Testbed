import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { Card, PageHeader } from '@/components/ui/Layout';
import { ErrorState, LoadingBlock } from '@/components/ui/States';
import { useAuth } from '@/hooks/useAuth';
import { useRows } from '@/hooks/useData';
import { useLookups } from '@/hooks/useLookups';
import { ResourceDetailPage } from '@/features/resources/ResourceDetailPage';
import { ResourceListPage } from '@/features/resources/ResourceListPage';
import type { ChecklistEntry, RunLogEntry } from '@/types/db';
import { formatDate, todayInTz, tzLabel } from '@/utils/time';
import {
  ALEXA_NOTE, ALEXA_QUERIES, CHECKLIST_COMMANDS, HOW_TO_USE, SCHEDULE_CODES, SCHEDULE_NOTE, WEEKDAYS, WEEKLY_SCHEDULE,
  nextAlexaQueries, slotsFor, weekdayIndex,
} from './data';
import { CHECK_KEYS, checklistDef, checksDone, deviceDef, deviceMapDef, runLogDef } from './defs';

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
    <ol className="flex flex-col gap-2">
      {next.map((n) => {
        const q = ALEXA_QUERIES[n - 1];
        return (
          <li key={n} className="flex items-baseline gap-2 rounded-xl border border-line bg-panel p-3 text-sm">
            <Badge tone="violet">#{q.no}</Badge>
            <span className="flex-1 font-medium">“{q.query}”</span>
            <span className="text-xs text-muted">{q.type}</span>
          </li>
        );
      })}
    </ol>
  );
}

/* ------------------------------------------------------------------ Today */

export function TodayPage() {
  const { member } = useAuth();
  const lk = useLookups();
  const runLog = useRows<RunLogEntry>('run_log', { orderBy: 'event_date', limit: 3000 });
  const checklists = useRows<ChecklistEntry>('daily_checklist', { orderBy: 'check_date', limit: 60 });
  const today = todayInTz(lk.tz);

  if (runLog.isLoading || checklists.isLoading || lk.isLoading) return <LoadingBlock />;
  if (runLog.error) return <ErrorState error={runLog.error} onRetry={() => runLog.refetch()} />;

  const rows = runLog.data ?? [];
  const todays = rows.filter((r) => r.event_date === today).sort((a, b) => b.start_time.localeCompare(a.start_time));
  const checklist = (checklists.data ?? []).find((c) => c.check_date === today);
  const slots = slotsFor(today);
  const isSunday = weekdayIndex(today) === 6;
  const now = new Intl.DateTimeFormat('en-GB', { timeZone: lk.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-4 md:flex-row md:items-end">
        <div className="flex-1">
          <div className="eyebrow">
            {WEEKDAYS[weekdayIndex(today)].toUpperCase()} · {formatDate(today).toUpperCase()} · {tzLabel(lk.tz)}
          </div>
          <h1 className="mt-1 font-display text-[26px] font-bold tracking-tight md:text-[30px]">Hi, {member?.display_name}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton to="/run-log?new=1" variant="primary" icon="plus">
            Log event
          </LinkButton>
          <LinkButton to={checklist ? `/checklist/${checklist.id}` : `/checklist?new=1&check_date=${today}`} icon="validation">
            {checklist ? "Open today's checklist" : "Start today's checklist"}
          </LinkButton>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Link to="/run-log" className="rounded-2xl border border-accent/38 bg-accent/9 p-4 no-underline">
          <div className="text-[13px] font-semibold text-[#7FF0DC]">Run log rows today</div>
          <div className="mt-2 font-display text-[32px] font-bold leading-none text-ink">{todays.length}</div>
        </Link>
        <Link to="/checklist" className="rounded-2xl border border-violet/38 bg-violet/9 p-4 no-underline">
          <div className="text-[13px] font-semibold text-violet-soft">Checks done today</div>
          <div className="mt-2 font-display text-[32px] font-bold leading-none text-ink">
            {checklist ? checksDone(checklist) : 0}
            <span className="text-[20px] text-faint">/{CHECK_KEYS.length}</span>
          </div>
          {!checklist && <div className="mt-1 text-xs text-ink-3">Not started</div>}
        </Link>
        <Link to="/device-map" className="col-span-2 rounded-2xl border border-blue/38 bg-blue/9 p-4 no-underline md:col-span-1">
          <div className="text-[13px] font-semibold text-blue-soft">Device codes</div>
          <div className="mt-2 font-display text-[32px] font-bold leading-none text-ink">{lk.deviceMap.length}</div>
        </Link>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card title={`Today's schedule (${WEEKDAYS[weekdayIndex(today)]})`} actions={<Link to="/schedule" className="text-[13px] no-underline">Full week</Link>}>
          {isSunday ? (
            <p className="text-sm text-ink-2">Sunday: IDLE all day — no interaction. Log only unscripted events.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {slots.map((s) => {
                const past = s.time < now && !s.time.includes('–');
                return (
                  <li key={s.time} className={`flex items-center gap-3 rounded-lg px-2.5 py-1.5 text-sm ${past ? 'opacity-55' : ''}`}>
                    <span className="w-24 flex-none font-mono text-[13px] text-muted">{s.time}</span>
                    <span className={s.task === 'IDLE' ? 'text-muted' : 'font-medium'}>{s.task}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-xs text-muted">Times are targets — always log the actual time.</p>
        </Card>

        <div className="flex flex-col gap-4">
          <Card title="Next Alexa queries to read" actions={<Link to="/schedule#alexa" className="text-[13px] no-underline">All 12</Link>}>
            <NextAlexa rows={rows} />
            <p className="text-xs text-muted">Continues from the last query number in the Run log. {ALEXA_NOTE}</p>
          </Card>

          <Card title="Logged today" actions={<Link to="/run-log" className="text-[13px] no-underline">Run log</Link>}>
            {todays.length === 0 ? (
              <p className="text-sm text-muted">Nothing logged yet today.</p>
            ) : (
              <ul className="flex flex-col gap-1.5 text-sm">
                {todays.slice(0, 8).map((r) => (
                  <li key={r.id}>
                    <Link to={`/run-log/${r.id}`} className="flex items-center gap-2 text-ink no-underline">
                      <span className="font-mono text-[12px] text-muted">{r.start_time.slice(0, 8)}</span>
                      <Badge tone="accent">{r.device_code}</Badge>
                      <span className="truncate">{r.action}</span>
                      <span className="ml-auto text-xs text-muted">{lk.memberName(r.operator_id)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- Schedule */

export function SchedulePage() {
  const lk = useLookups();
  const runLog = useRows<RunLogEntry>('run_log', { orderBy: 'event_date', limit: 3000 });
  const todayCol = weekdayIndex(todayInTz(lk.tz));
  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow="Weekly activity schedule (repeat for both weeks)" title="Schedule">
        {SCHEDULE_NOTE}
      </PageHeader>

      <section className="card overflow-x-auto p-2 md:p-3">
        <table className="w-full min-w-[760px] text-[13px]">
          <thead>
            <tr>
              <th className="px-2 py-2 text-left font-mono text-[11px] uppercase tracking-wider text-muted">Time</th>
              {WEEKDAYS.map((d, i) => (
                <th key={d} className={`px-2 py-2 text-left font-mono text-[11px] uppercase tracking-wider ${i === todayCol ? 'text-accent' : 'text-muted'}`}>
                  {d}
                  {i === todayCol ? ' · today' : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEKLY_SCHEDULE.map((r) => (
              <tr key={r.time} className="border-t border-[#26242B]">
                <td className="whitespace-nowrap px-2 py-1.5 font-mono text-muted">{r.time}</td>
                {r.days.map((cell, i) => (
                  <td key={i} className={`px-2 py-1.5 ${i === todayCol ? 'bg-accent/5' : ''} ${!cell || cell.startsWith('IDLE') ? 'text-faint' : ''}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Codes">
          <dl className="flex flex-col gap-2.5 text-sm">
            {SCHEDULE_CODES.map(([code, text]) => (
              <div key={code} className="grid grid-cols-[110px_1fr] gap-3">
                <dt className="font-semibold">{code}</dt>
                <dd className="text-ink-2">{text}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title="Alexa queries (read exactly)">
          <div id="alexa" />
          <ol className="flex flex-col gap-1 text-sm">
            {ALEXA_QUERIES.map((q) => (
              <li key={q.no} className="flex gap-3">
                <span className="w-7 flex-none font-mono text-muted">#{q.no}</span>
                <span className="flex-1">{q.query}</span>
                <span className="text-xs text-muted">{q.type}</span>
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted">{ALEXA_NOTE}</p>
          {runLog.data && (
            <div className="border-t border-line pt-3">
              <div className="lbl mb-2">Next to read</div>
              <NextAlexa rows={runLog.data} />
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- Help */

export function HelpPage() {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow="Benign capture: activity schedule & run log" title="How to use" />
      <Card>
        <dl className="flex flex-col gap-4 text-sm">
          {HOW_TO_USE.map(([k, v]) => (
            <div key={k} className="grid gap-1 sm:grid-cols-[170px_1fr] sm:gap-4">
              <dt className="font-semibold">{k}</dt>
              <dd className="text-ink-2">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card title="Daily commands">
        <ul className="flex flex-col gap-2">
          {CHECKLIST_COMMANDS.map((c) => (
            <li key={c} className="break-all rounded-lg bg-field p-2.5 font-mono text-[12px] text-ink-2">
              {c}
            </li>
          ))}
        </ul>
      </Card>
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
    for (const r of runLog.data ?? []) counts.set(r.event_date, (counts.get(r.event_date) ?? 0) + 1);
    return checklistDef(counts);
  }, [runLog.data]);
}

export function ChecklistPage() {
  const def = useChecklistDef();
  return (
    <ResourceListPage
      def={def}
      above={() => (
        <Card title="Commands">
          <ul className="flex flex-col gap-2">
            {CHECKLIST_COMMANDS.map((c) => (
              <li key={c} className="break-all rounded-lg bg-field p-2.5 font-mono text-[12px] text-ink-2">
                {c}
              </li>
            ))}
          </ul>
        </Card>
      )}
    />
  );
}

export function ChecklistDetail() {
  const def = useChecklistDef();
  return <ResourceDetailPage def={def} />;
}
