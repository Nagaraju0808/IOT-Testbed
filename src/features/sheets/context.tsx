/** Context panels shown beside a record's history on its detail page. */
import { Link } from 'react-router-dom';
import { useRows } from '@/hooks/useData';
import { useLookups } from '@/hooks/useLookups';
import type { DeviceMapEntry, RunLogEntry } from '@/types/db';

function Row({ r, current }: { r: RunLogEntry; current?: boolean }) {
  return (
    <li className="grid grid-cols-[72px_minmax(0,90px)_minmax(0,1fr)] items-baseline gap-3 border-t border-rule py-2 text-[13px] first:border-t-0 first:pt-0">
      <span className="font-mono text-muted">{r.start_time.slice(0, 8)}</span>
      <span className="truncate font-mono font-medium">{r.device_codes.join(' ')}</span>
      {current ? (
        <span className="sel justify-self-start truncate">{r.action}</span>
      ) : (
        <Link to={`/run-log/${r.id}`} className="truncate no-underline">
          {r.action}
        </Link>
      )}
    </li>
  );
}

/** The planned activity an event belongs to, and the other rows logged for it that day. */
export function SlotContext({ row }: { row: RunLogEntry }) {
  const lk = useLookups();
  const q = useRows<RunLogEntry>('run_log', { eq: { event_date: row.event_date }, orderBy: 'start_time', ascending: true });
  const slot = row.schedule_id ? lk.scheduleById.get(row.schedule_id) : undefined;
  const same = (q.data ?? []).filter((r) => r.schedule_id && r.schedule_id === row.schedule_id);
  return (
    <section className="card flex flex-col p-4 md:p-6" aria-labelledby="slot-h">
      <h2 id="slot-h" className="text-base font-semibold">
        In the schedule
      </h2>
      {q.isLoading ? (
        <p className="mt-4 text-sm text-muted">Loading…</p>
      ) : slot ? (
        <>
          <p className="mt-1 text-sm text-ink-3">
            <Link to={`/schedule/${slot.id}`} className="no-underline">
              <span className="font-mono">{slot.planned_time.slice(0, 5)}</span> · {slot.activity_key}
            </Link>{' '}
            · {slot.description} · {same.length} row{same.length === 1 ? '' : 's'} that day
          </p>
          <ol className="mt-4 flex flex-col">
            {same.map((r) => (
              <Row key={r.id} r={r} current={r.id === row.id} />
            ))}
          </ol>
        </>
      ) : (
        <p className="mt-1 text-sm text-ink-3">{row.scripted === false ? 'Unscripted event: not part of the schedule.' : 'Not linked to a schedule row.'}</p>
      )}
      <Link to="/" className="mt-auto pt-4 text-[13px] text-accent no-underline hover:text-accent-soft">
        Back to Today
      </Link>
    </section>
  );
}

/** Latest run-log rows that involve one device code. */
export function CodeContext({ row }: { row: DeviceMapEntry }) {
  const q = useRows<RunLogEntry>('run_log', { orderBy: 'event_date', limit: 5000 });
  const rows = (q.data ?? [])
    .filter((r) => (r.device_codes ?? [r.device_code]).includes(row.code))
    .sort((a, b) => `${b.event_date}${b.start_time}`.localeCompare(`${a.event_date}${a.start_time}`));
  return (
    <section className="card self-start p-4 md:p-6" aria-labelledby="code-h">
      <div className="flex items-baseline gap-3">
        <h2 id="code-h" className="flex-1 text-base font-semibold">
          Run log for {row.code}
        </h2>
        <span className="text-[13px] text-muted">
          <span className="font-mono">{rows.length}</span> rows
        </span>
      </div>
      {q.isLoading ? (
        <p className="mt-4 text-sm text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="mt-1 text-sm text-ink-3">No run-log rows use this code yet.</p>
      ) : (
        <ol className="mt-4 flex flex-col">
          {rows.slice(0, 4).map((r) => (
            <li key={r.id} className="grid grid-cols-[88px_72px_minmax(0,1fr)] items-baseline gap-3 border-t border-rule py-2 text-[13px] first:border-t-0 first:pt-0">
              <span className="font-mono text-muted">{r.event_date}</span>
              <span className="font-mono text-muted">{r.start_time.slice(0, 8)}</span>
              <Link to={`/run-log/${r.id}`} className="truncate no-underline">
                {r.action}
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
