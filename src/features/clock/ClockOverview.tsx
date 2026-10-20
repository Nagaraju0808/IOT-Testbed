import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { StatusBadge } from '@/components/ui/Badge';
import { SelectField } from '@/components/ui/Field';
import { Card } from '@/components/ui/Layout';
import type { Lookups } from '@/hooks/useLookups';
import type { ClockCheck } from '@/types/db';
import { formatOffsetMs } from '@/utils/clock';
import { formatDateTime } from '@/utils/time';
import { machineName } from './def';

export function machineKey(c: ClockCheck) {
  return c.device_id ?? `label:${(c.machine_label ?? '').toLowerCase()}`;
}

/** Latest check per machine + offset trend for one machine. */
export function ClockOverview({ checks, lk }: { checks: ClockCheck[]; lk: Lookups }) {
  const live = checks.filter((c) => !c.deleted_at);
  const latest = useMemo(() => {
    const m = new Map<string, ClockCheck>();
    for (const c of live) {
      const prev = m.get(machineKey(c));
      if (!prev || c.checked_at > prev.checked_at) m.set(machineKey(c), c);
    }
    return [...m.values()].sort((a, b) => machineName(a, lk).localeCompare(machineName(b, lk)));
  }, [live, lk]);
  const [machine, setMachine] = useState<string>('');
  const selected = machine || (latest[0] ? machineKey(latest[0]) : '');
  const series = live
    .filter((c) => machineKey(c) === selected)
    .sort((a, b) => a.checked_at.localeCompare(b.checked_at))
    .map((c) => ({ t: formatDateTime(c.checked_at, lk.tz, false), offset: c.offset_ms, threshold: c.threshold_ms }));
  const thr = series.findLast?.((p) => p.threshold != null)?.threshold ?? null;

  if (latest.length === 0) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
      <Card title="Latest check per machine">
        <ul className="flex flex-col gap-2">
          {latest.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 font-medium">{machineName(c, lk)}</span>
              <span className="font-mono text-[13px] text-ink-2">{formatOffsetMs(c.offset_ms)}</span>
              <span className="font-mono text-xs text-muted">/ {c.threshold_ms != null ? `${c.threshold_ms} ms` : '—'}</span>
              <StatusBadge value={c.sync_status} />
              <span className="w-full text-xs text-muted">{formatDateTime(c.checked_at, lk.tz)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card
        title="Offset trend"
        actions={
          <div className="w-52">
            <SelectField label="Machine" options={latest.map((c) => ({ value: machineKey(c), label: machineName(c, lk) }))} value={selected} onChange={(e) => setMachine(e.target.value)} />
          </div>
        }
      >
        {series.filter((p) => p.offset != null).length < 2 ? (
          <p className="text-sm text-muted">Needs at least two measured checks for this machine.</p>
        ) : (
          <div className="h-56" role="img" aria-label="Clock offset over time in milliseconds">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
                <CartesianGrid stroke="#2C2A31" strokeDasharray="3 3" />
                <XAxis dataKey="t" tick={{ fill: '#9C978E', fontSize: 11 }} />
                <YAxis tick={{ fill: '#9C978E', fontSize: 11 }} unit=" ms" />
                <Tooltip contentStyle={{ background: '#1C1B20', border: '1px solid #3A3741', borderRadius: 10 }} labelStyle={{ color: '#F2F0EB' }} />
                {thr != null && <ReferenceLine y={thr} stroke="#FF8A8A" strokeDasharray="4 4" />}
                {thr != null && <ReferenceLine y={-thr} stroke="#FF8A8A" strokeDasharray="4 4" />}
                <Line type="monotone" dataKey="offset" stroke="#5AB0FF" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} name="Offset (ms)" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="text-xs text-muted">Dashed lines show ± the threshold. Gaps are checks without a measurement.</p>
      </Card>
    </div>
  );
}
