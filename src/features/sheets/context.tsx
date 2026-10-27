/** Context panels shown beside a record's history on its detail page. */
import { Link } from 'react-router-dom';
import { useRows } from '@/hooks/useData';
import type { DeviceMapEntry, RunLogEntry } from '@/types/db';
import { slotStatuses } from './today';

function Row({ r, current }: { r: RunLogEntry; current?: boolean }) {
  return (
    <li className="grid grid-cols-[72px_64px_minmax(0,1fr)] items-baseline gap-3 border-t border-rule py-2 text-[13px] first:border-t-0 first:pt-0">
      <span className="font-mono text-muted">{r.start_time.slice(0, 8)}</span>
      <span className="font-mono font-medium">{r.device_code}</span>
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

/** The schedule slot an event falls in, and the other rows logged in it. */
export function SlotContext({ row }: { row: RunLogEntry }) {
  const q = useRows<RunLogEntry>('run_log', { eq: { event_date: row.event_date }, orderBy: 'start_time', ascending: true });
  const slots = slotStatuses(row.event_date, q.data ?? [], '23:59');
  const slot = slots.find((s) => s.rows.some((r) => r.id === row.id));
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
            Slot <span className="font-mono">{slot.time}</span> · {slot.task} · {slot.rows.length} row{slot.rows.length === 1 ? '' : 's'}
          </p>
          <ol className="mt-4 flex flex-col">
            {slot.rows.map((r) => (
              <Row key={r.id} r={r} current={r.id === row.id} />
            ))}
          </ol>
        </>
      ) : (
        <p className="mt-1 text-sm text-ink-3">Outside the scheduled slots: an unscripted event, or logged at an unusual time.</p>
      )}
      <Link to={`/run-log?new=1&event_date=${row.event_date}`} className="mt-auto pt-4 text-[13px] text-accent no-underline hover:text-accent-soft">
        Log another row for this day
      </Link>
    </section>
  );
}

/** Latest run-log rows for one device code. */
export function CodeContext({ row }: { row: DeviceMapEntry }) {
  const q = useRows<RunLogEntry>('run_log', { eq: { device_code: row.code }, orderBy: 'event_date' });
  const rows = [...(q.data ?? [])].sort((a, b) => `${b.event_date}${b.start_time}`.localeCompare(`${a.event_date}${a.start_time}`));
  return (
    <section className="card self-start p-4 md:p-6" aria-labelledby="code-h">
      <div className="flex items-baseline gap-3">
        <h2 id="code-h" className="flex-1 text-base font-semibold">
          Run log for {row.code}
        </h2>
        <Link to="/run-log" className="text-[13px] text-muted no-underline hover:text-ink">
          View all <span className="font-mono">{rows.length}</span>
        </Link>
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
