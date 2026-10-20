import { useQuery } from '@tanstack/react-query';
import { listPlain } from '@/services/api';
import type { AuditEvent, DeviceChange, RecordRelabel } from '@/types/db';
import type { Lookups } from '@/hooks/useLookups';
import { refLabel } from '@/hooks/useLookups';
import { formatDateTime } from '@/utils/time';
import { TABLE_LABEL } from '@/features/resources/links';
import { Badge, type Tone } from './ui/Badge';
import { EmptyState, ErrorState, LoadingBlock } from './ui/States';

const ACTION_TONE: Record<string, Tone> = {
  create: 'accent',
  update: 'blue',
  delete: 'danger',
  restore: 'lime',
  link: 'violet',
  unlink: 'amber',
  hard_delete: 'danger',
};

const HIDDEN_KEYS = new Set(['id', 'code', 'created_at', 'created_by', 'updated_at', 'updated_by', 'deleted_by']);

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '∅';
  if (typeof v === 'object') return JSON.stringify(v);
  const s = String(v);
  return s.length > 140 ? s.slice(0, 140) + '…' : s;
}

function describeLink(e: AuditEvent, lk: Lookups): string {
  const c = e.changes as Record<string, string>;
  const parts: string[] = [];
  if (c.device_id) parts.push(`device ${lk.deviceName(c.device_id)}`);
  if (c.member_id) parts.push(`member ${lk.memberName(c.member_id)}`);
  if (c.capture_id && e.table_name !== 'capture_devices') parts.push(`capture ${refLabel(lk, 'captures', c.capture_id)}`);
  if (c.run_id && !['run_sources', 'run_configs'].includes(e.table_name)) parts.push(`run ${refLabel(lk, 'attack_runs', c.run_id)}`);
  if (c.config_change_id) parts.push(`config ${refLabel(lk, 'config_changes', c.config_change_id)}`);
  if (c.problem_id) parts.push(`problem ${refLabel(lk, 'problems', c.problem_id)}`);
  if (c.decision_id && e.table_name.startsWith('report_')) parts.push(`decision ${refLabel(lk, 'decisions', c.decision_id)}`);
  return `${e.action === 'link' ? 'Linked' : 'Unlinked'} ${parts.join(', ') || TABLE_LABEL[e.table_name] || e.table_name}`;
}

/**
 * Chronological history of one record: audit events (create, edits with
 * old → new values, Trash/restore, links) plus device field changes and
 * relabel reasons. Read-only by design.
 */
export function RecordHistory({ table, id, lk }: { table: string; id: string; lk: Lookups }) {
  const q = useQuery({
    queryKey: ['audit_log', 'history', table, id],
    queryFn: async () => {
      const [audit, relabels, deviceChanges] = await Promise.all([
        listPlain<AuditEvent>('audit_log', { eq: { record_id: id }, orderBy: 'occurred_at', ascending: false }),
        listPlain<RecordRelabel>('record_relabels', { eq: { record_id: id }, orderBy: 'changed_at', ascending: false }),
        table === 'devices'
          ? listPlain<DeviceChange>('device_changes', { eq: { device_id: id }, orderBy: 'changed_at', ascending: false })
          : Promise.resolve([] as DeviceChange[]),
      ]);
      return { audit, relabels, deviceChanges };
    },
  });

  if (q.isLoading) return <LoadingBlock label="Loading history…" />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const { audit, relabels, deviceChanges } = q.data!;

  return (
    <div className="flex flex-col gap-6">
      {table === 'devices' && (
        <section>
          <h3 className="mb-3 font-display text-[15px] font-semibold">Firmware, IP, MAC, role and status changes</h3>
          {deviceChanges.length === 0 ? (
            <p className="text-sm text-muted">No tracked changes yet.</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {deviceChanges.map((c) => (
                <li key={c.id} className="rounded-xl border border-line bg-panel p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="violet">{c.field.replace(/_/g, ' ')}</Badge>
                    <span className="font-mono text-[13px] text-ink-3">{show(c.old_value)}</span>
                    <span aria-hidden="true">→</span>
                    <span className="font-mono text-[13px]">{show(c.new_value)}</span>
                  </div>
                  <div className="mt-1.5 text-ink-2">Reason: {c.reason}</div>
                  <div className="mt-1 text-xs text-muted">
                    {formatDateTime(c.changed_at, lk.tz)} · {lk.memberName(c.changed_by)}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {relabels.length > 0 && (
        <section>
          <h3 className="mb-3 font-display text-[15px] font-semibold">Changes to recorded experimental conditions</h3>
          <ol className="flex flex-col gap-2">
            {relabels.map((r) => (
              <li key={r.id} className="rounded-xl border border-amber/30 bg-amber/5 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="amber">{r.field.replace(/_/g, ' ')}</Badge>
                  <span className="font-mono text-[13px] text-ink-3">{show(r.old_value)}</span>
                  <span aria-hidden="true">→</span>
                  <span className="font-mono text-[13px]">{show(r.new_value)}</span>
                </div>
                <div className="mt-1.5 text-ink-2">Reason: {r.reason}</div>
                <div className="mt-1 text-xs text-muted">
                  {formatDateTime(r.changed_at, lk.tz)} · {lk.memberName(r.changed_by)}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section>
        <h3 className="mb-3 font-display text-[15px] font-semibold">Audit trail</h3>
        {audit.length === 0 ? (
          <EmptyState icon="audit" title="No audit events" />
        ) : (
          <ol className="relative flex flex-col gap-3 border-l border-line pl-4">
            {audit.map((e) => {
              const keys = Object.keys(e.changes).filter((k) => !HIDDEN_KEYS.has(k));
              return (
                <li key={e.id} className="text-sm">
                  <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-line-strong" aria-hidden="true" />
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={ACTION_TONE[e.action] ?? 'neutral'}>{e.action.replace('_', ' ')}</Badge>
                    <span className="font-semibold">{lk.memberName(e.actor_id)}</span>
                    <span className="text-xs text-muted">{formatDateTime(e.occurred_at, lk.tz)}</span>
                  </div>
                  {(e.action === 'link' || e.action === 'unlink') && <div className="mt-1 text-ink-2">{describeLink(e, lk)}</div>}
                  {e.action === 'update' && keys.length > 0 && (
                    <ul className="mt-1.5 flex flex-col gap-1">
                      {keys.map((k) => {
                        const ch = e.changes[k] as { old: unknown; new: unknown };
                        return (
                          <li key={k} className="break-words text-[13px] text-ink-3">
                            <span className="font-mono text-ink-2">{k}</span>: {show(ch?.old)} → <span className="text-ink">{show(ch?.new)}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {typeof e.details?.reason === 'string' && <div className="mt-1 text-[13px] text-ink-3">Reason: {e.details.reason}</div>}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
