import { useQuery } from '@tanstack/react-query';
import { listPlain } from '@/services/api';
import type { AuditEvent, DeviceChange } from '@/types/db';
import type { Lookups } from '@/hooks/useLookups';
import { formatDateTime } from '@/utils/time';
import { Badge, type Tone } from './ui/Badge';
import { ErrorState, LoadingBlock } from './ui/States';

const ACTION_TONE: Record<string, Tone> = { create: 'accent', update: 'blue', delete: 'danger', restore: 'lime' };
const ACTION_LABEL: Record<string, string> = { create: 'Created', update: 'Edited', delete: 'Removed', restore: 'Restored' };
const HIDDEN_KEYS = new Set(['id', 'code', 'created_at', 'created_by', 'updated_at', 'updated_by', 'deleted_by', 'status_recorded_at']);

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '(empty)';
  if (typeof v === 'object') return JSON.stringify(v);
  const s = String(v);
  return s.length > 140 ? s.slice(0, 140) + '…' : s;
}

/** Read-only history of one record: who created/edited it and the old → new values. */
export function RecordHistory({ table, id, lk }: { table: string; id: string; lk: Lookups }) {
  const q = useQuery({
    queryKey: ['audit_log', 'history', table, id],
    queryFn: async () => {
      const [audit, deviceChanges] = await Promise.all([
        listPlain<AuditEvent>('audit_log', { eq: { record_id: id }, orderBy: 'occurred_at', ascending: false }),
        table === 'devices'
          ? listPlain<DeviceChange>('device_changes', { eq: { device_id: id }, orderBy: 'changed_at', ascending: false })
          : Promise.resolve([] as DeviceChange[]),
      ]);
      return { audit, deviceChanges };
    },
  });

  if (q.isLoading) return <LoadingBlock label="Loading history…" />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const { audit, deviceChanges } = q.data!;

  return (
    <div className="flex flex-1 flex-col gap-6">
      {table === 'devices' && deviceChanges.length > 0 && (
        <section>
          <h3 className="mb-3 text-sm font-medium text-ink-3">Firmware, IP, MAC, role and status changes</h3>
          <ol className="flex flex-col gap-2">
            {deviceChanges.map((c) => (
              <li key={c.id} className="rounded-md bg-hover p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="violet">{c.field.replace(/_/g, ' ')}</Badge>
                  <span className="font-mono text-[13px] text-ink-3">{show(c.old_value)}</span>
                  <span aria-hidden="true">→</span>
                  <span className="font-mono text-[13px]">{show(c.new_value)}</span>
                </div>
                <div className="mt-1 text-xs text-muted">
                  {formatDateTime(c.changed_at, lk.tz)} · {lk.memberName(c.changed_by)}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section>
        {table === 'devices' && deviceChanges.length > 0 && <h3 className="mb-3 text-sm font-medium text-ink-3">All changes</h3>}
        {audit.length === 0 ? (
          <p className="text-sm text-muted">No changes recorded yet.</p>
        ) : (
          <ol className="relative flex flex-col gap-3 border-l border-line pl-4">
            {audit.map((e) => {
              const keys = Object.keys(e.changes).filter((k) => !HIDDEN_KEYS.has(k));
              return (
                <li key={e.id} className="text-sm">
                  <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-line-strong" aria-hidden="true" />
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={ACTION_TONE[e.action] ?? 'neutral'}>{ACTION_LABEL[e.action] ?? e.action}</Badge>
                    <span className="font-semibold">{lk.memberName(e.actor_id)}</span>
                    <span className="text-xs text-muted">{formatDateTime(e.occurred_at, lk.tz)}</span>
                  </div>
                  {e.action === 'update' && keys.length > 0 && (
                    <ul className="mt-1.5 flex flex-col gap-1">
                      {keys.map((k) => {
                        const ch = e.changes[k] as { old: unknown; new: unknown };
                        return (
                          <li key={k} className="break-words text-[13px] text-ink-3">
                            <span className="font-mono text-ink-2">{k.replace(/_/g, ' ')}</span>: {show(ch?.old)} → <span className="text-ink">{show(ch?.new)}</span>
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
      <p className="mt-auto text-xs text-muted">
        <span className="font-mono">{audit.length}</span> change{audit.length === 1 ? '' : 's'} recorded
      </p>
    </div>
  );
}
