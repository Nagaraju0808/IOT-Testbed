import { Link } from 'react-router-dom';
import { StatusBadge } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { LoadingBlock } from '@/components/ui/States';
import { usePlain, useRows } from '@/hooks/useData';
import type { Lookups } from '@/hooks/useLookups';
import type { AttackRun, ImpactMeasurement } from '@/types/db';
import { formatDateTime, formatDuration } from '@/utils/time';

export function RunRelated({ run, lk }: { run: AttackRun; lk: Lookups }) {
  const impacts = useRows<ImpactMeasurement>('impact_measurements', { eq: { run_id: run.id }, orderBy: 'measured_from', ascending: true });
  const reports = usePlain<{ report_id: string }>('report_runs', { eq: { run_id: run.id } });
  const decisions = usePlain<{ decision_id: string }>('decision_runs', { eq: { run_id: run.id } });
  if (impacts.isLoading || reports.isLoading) return <LoadingBlock />;
  const cap = run.capture_id ? lk.captureById.get(run.capture_id) : null;

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h3 className="font-display text-[15px] font-semibold">Packet capture</h3>
        {cap ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-3 text-sm">
            <Link to={`/captures/${cap.id}`} className="font-mono text-[13px] no-underline">
              {cap.filename}
            </Link>
            <span className="text-muted">
              {formatDateTime(cap.started_at, lk.tz)} · {formatDuration(cap.duration_seconds)}
            </span>
            <StatusBadge value={cap.checksum_status} />
          </div>
        ) : (
          <p className="text-sm text-muted">
            No capture linked.{' '}
            <Link to={`/captures?new=1&traffic_class=attack&phase_code=${run.phase_code}&intensity=${run.intensity}&run_number=${run.run_number ?? ''}`}>
              Create the capture record
            </Link>
          </p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <h3 className="flex-1 font-display text-[15px] font-semibold">Device impact ({impacts.data?.length ?? 0})</h3>
          <LinkButton size="sm" icon="plus" to={`/impact?new=1&run_id=${run.id}&condition=experimental${run.capture_id ? `&capture_id=${run.capture_id}` : ''}`}>
            Record impact
          </LinkButton>
        </div>
        {(impacts.data ?? []).length === 0 ? (
          <p className="text-sm text-muted">No impact observations yet. Record unavailable metrics as “unavailable”, not as zero.</p>
        ) : (
          <ul className="flex flex-col gap-1.5 text-sm">
            {impacts.data!.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2">
                <Link to={`/impact/${m.id}`} className="no-underline">
                  {m.code}
                </Link>
                <span>{lk.metricByKey.get(m.metric_key)?.label ?? m.metric_key}</span>
                <span className="text-muted">· {lk.deviceName(m.device_id)}</span>
                {m.availability === 'measured' ? (
                  <span className="font-mono text-[13px]">
                    {m.value} {m.unit}
                  </span>
                ) : (
                  <StatusBadge value={m.availability} />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h3 className="font-display text-[15px] font-semibold">Daily reports mentioning this run</h3>
          {(reports.data ?? []).length === 0 ? (
            <p className="text-sm text-muted">None.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {reports.data!.map((r) => (
                <li key={r.report_id}>
                  <Link to={`/reports/${r.report_id}`} className="no-underline">
                    Open report
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="font-display text-[15px] font-semibold">Related decisions</h3>
          {(decisions.data ?? []).length === 0 ? (
            <p className="text-sm text-muted">None.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {decisions.data!.map((d) => {
                const dec = lk.decisionById.get(d.decision_id);
                return (
                  <li key={d.decision_id}>
                    <Link to={`/decisions/${d.decision_id}`} className="no-underline">
                      {dec ? `${dec.code} · ${dec.statement}` : 'Decision'}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
