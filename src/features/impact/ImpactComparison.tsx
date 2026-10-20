import { useMemo } from 'react';
import { Card } from '@/components/ui/Layout';
import type { Lookups } from '@/hooks/useLookups';
import type { ImpactMeasurement } from '@/types/db';

interface Cell {
  n: number;
  mean: number | null;
  min: number | null;
  max: number | null;
  missing: number;
}

function summarizeValues(rows: ImpactMeasurement[]): Cell {
  const vals = rows.filter((r) => r.availability === 'measured' && r.value != null).map((r) => Number(r.value));
  return {
    n: vals.length,
    mean: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null,
    min: vals.length ? Math.min(...vals) : null,
    max: vals.length ? Math.max(...vals) : null,
    missing: rows.length - vals.length,
  };
}

/**
 * Baseline vs experimental comparison, grouped by device, metric and unit
 * (values in different units are never mixed). Descriptive only: this is
 * not a statistical test.
 */
export function ImpactComparison({ rows, lk }: { rows: ImpactMeasurement[]; lk: Lookups }) {
  const groups = useMemo(() => {
    const map = new Map<string, { device: string; metric: string; unit: string; base: ImpactMeasurement[]; exp: ImpactMeasurement[] }>();
    for (const r of rows.filter((x) => !x.deleted_at)) {
      const unit = r.unit ?? '—';
      const key = `${r.device_id}|${r.metric_key}|${unit}`;
      const g = map.get(key) ?? { device: r.device_id, metric: r.metric_key, unit, base: [], exp: [] };
      (r.condition === 'baseline' ? g.base : g.exp).push(r);
      map.set(key, g);
    }
    return [...map.values()];
  }, [rows]);

  if (!groups.length) return null;
  const fmt = (c: Cell) =>
    c.n === 0 ? <span className="text-muted">no measured values</span> : <span className="font-mono text-[13px]">{c.mean!.toPrecision(4)} <span className="text-muted">(n={c.n}, {c.min}–{c.max})</span></span>;

  return (
    <Card title="Baseline vs experimental" actions={<span className="text-xs text-muted">Descriptive means of recorded values · not a statistical test</span>}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left font-mono text-[11px] uppercase tracking-wider text-muted">
              <th className="px-2 py-2">Device</th>
              <th className="px-2 py-2">Metric</th>
              <th className="px-2 py-2">Unit</th>
              <th className="px-2 py-2">Baseline</th>
              <th className="px-2 py-2">Experimental</th>
              <th className="px-2 py-2">Unavailable / not measured</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const b = summarizeValues(g.base);
              const e = summarizeValues(g.exp);
              return (
                <tr key={`${g.device}${g.metric}${g.unit}`} className="border-t border-line">
                  <td className="px-2 py-2">{lk.deviceName(g.device)}</td>
                  <td className="px-2 py-2">{lk.metricByKey.get(g.metric)?.label ?? g.metric}</td>
                  <td className="px-2 py-2 font-mono text-[13px]">{g.unit}</td>
                  <td className="px-2 py-2">{fmt(b)}</td>
                  <td className="px-2 py-2">{fmt(e)}</td>
                  <td className="px-2 py-2 text-ink-3">{b.missing + e.missing}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
