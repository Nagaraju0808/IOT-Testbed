import { Link } from 'react-router-dom';
import { StatusBadge } from '@/components/ui/Badge';
import { LoadingBlock } from '@/components/ui/States';
import { usePlain } from '@/hooks/useData';
import type { Lookups } from '@/hooks/useLookups';
import type { Device } from '@/types/db';
import { formatDateTime } from '@/utils/time';

/** Captures, runs, config changes and impact rows associated with a device. */
export function DeviceRelated({ device, lk }: { device: Device; lk: Lookups }) {
  const capLinks = usePlain<{ capture_id: string }>('capture_devices', { eq: { device_id: device.id } });
  const runLinks = usePlain<{ run_id: string }>('run_sources', { eq: { device_id: device.id } });
  if (capLinks.isLoading || runLinks.isLoading) return <LoadingBlock />;

  const captures = (capLinks.data ?? []).map((l) => lk.captureById.get(l.capture_id)).filter(Boolean);
  const sourceRuns = (runLinks.data ?? []).map((l) => lk.runById.get(l.run_id)).filter(Boolean);
  const targetRuns = lk.runs.filter((r) => r.target_device_id === device.id);
  const configs = lk.configs.filter((c) => c.device_id === device.id);

  const Section = ({ title, children, count }: { title: string; count: number; children: React.ReactNode }) => (
    <section className="flex flex-col gap-2">
      <h3 className="font-display text-[15px] font-semibold">
        {title} <span className="font-mono text-xs text-muted">{count}</span>
      </h3>
      {count === 0 ? <p className="text-sm text-muted">None recorded.</p> : <ul className="flex flex-col gap-1.5 text-sm">{children}</ul>}
    </section>
  );

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Section title="Active during captures" count={captures.length}>
        {captures.map((c) => (
          <li key={c!.id}>
            <Link to={`/captures/${c!.id}`} className="font-mono text-[13px] no-underline">
              {c!.filename}
            </Link>
          </li>
        ))}
      </Section>
      <Section title="Source node in attack runs" count={sourceRuns.length}>
        {sourceRuns.map((r) => (
          <li key={r!.id} className="flex items-center gap-2">
            <Link to={`/runs/${r!.id}`} className="no-underline">
              {r!.code} · {r!.attack_type} · {r!.intensity}
            </Link>
            <StatusBadge value={r!.status} />
          </li>
        ))}
      </Section>
      <Section title="Target of attack runs" count={targetRuns.length}>
        {targetRuns.map((r) => (
          <li key={r.id}>
            <Link to={`/runs/${r.id}`} className="no-underline">
              {r.code} · {r.attack_type} · {r.intensity}
            </Link>
          </li>
        ))}
      </Section>
      <Section title="Configuration changes" count={configs.length}>
        {configs.map((c) => (
          <li key={c.id}>
            <Link to={`/config/${c.id}`} className="no-underline">
              {c.code}
            </Link>{' '}
            <span className="text-muted">· {formatDateTime(c.changed_at, lk.tz, false)}</span>
            <div className="truncate text-ink-3">{c.new_config}</div>
          </li>
        ))}
      </Section>
    </div>
  );
}
