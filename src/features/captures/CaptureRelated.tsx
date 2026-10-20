import { Link } from 'react-router-dom';
import { StatusBadge } from '@/components/ui/Badge';
import { LoadingBlock } from '@/components/ui/States';
import { usePlain } from '@/hooks/useData';
import type { Lookups } from '@/hooks/useLookups';
import type { Capture } from '@/types/db';
import { dateInTz, formatDate } from '@/utils/time';

export function CaptureRelated({ capture, lk }: { capture: Capture; lk: Lookups }) {
  const devices = usePlain<{ device_id: string }>('capture_devices', { eq: { capture_id: capture.id } });
  const reports = usePlain<{ report_id: string }>('report_captures', { eq: { capture_id: capture.id } });
  if (devices.isLoading || reports.isLoading) return <LoadingBlock />;
  const runs = lk.runs.filter((r) => r.capture_id === capture.id);
  const configs = lk.configs.filter((c) => c.related_capture_id === capture.id);

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="flex flex-col gap-2">
        <h3 className="font-display text-[15px] font-semibold">Attack runs using this capture</h3>
        {runs.length === 0 ? (
          <p className="text-sm text-muted">{capture.traffic_class === 'attack' ? 'No run links to this capture yet.' : 'Benign capture.'}</p>
        ) : (
          <ul className="flex flex-col gap-1.5 text-sm">
            {runs.map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                <Link to={`/runs/${r.id}`} className="no-underline">
                  {r.code} · {r.attack_type} · {r.intensity}
                </Link>
                <StatusBadge value={r.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="font-display text-[15px] font-semibold">Devices active</h3>
        {(devices.data ?? []).length === 0 ? (
          <p className="text-sm text-muted">None recorded.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {devices.data!.map((d) => (
              <li key={d.device_id}>
                <Link to={`/devices/${d.device_id}`} className="no-underline">
                  {lk.deviceName(d.device_id)}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="font-display text-[15px] font-semibold">Configuration changes</h3>
        {configs.length === 0 ? (
          <p className="text-sm text-muted">None linked.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {configs.map((c) => (
              <li key={c.id}>
                <Link to={`/config/${c.id}`} className="no-underline">
                  {c.code}
                </Link>{' '}
                <span className="text-ink-3">{c.new_config.slice(0, 80)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="font-display text-[15px] font-semibold">Daily reports</h3>
        {(reports.data ?? []).length === 0 ? (
          <p className="text-sm text-muted">Not linked from any report.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {reports.data!.map((r) => (
              <li key={r.report_id}>
                <Link to={`/reports/${r.report_id}`} className="no-underline">
                  Report
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs text-muted md:col-span-2">Recorded on {formatDate(dateInTz(capture.started_at, lk.tz))} · phase {lk.phaseLabel(capture.phase_code)}</p>
    </div>
  );
}
