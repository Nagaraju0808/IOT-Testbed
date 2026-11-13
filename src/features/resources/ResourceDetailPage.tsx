import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { RecordHistory } from '@/components/RecordHistory';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { DetailGrid, PageHeader } from '@/components/ui/Layout';
import { EmptyState, ErrorState, LoadingBlock, Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRefreshAll } from '@/hooks/useData';
import { useLookups, type Lookups } from '@/hooks/useLookups';
import { getRow, restoreRow, softDelete } from '@/services/api';
import { formatDateTime } from '@/utils/time';
import { displayValue } from './display';
import { ResourceForm } from './ResourceForm';
import type { ResourceDef, Values } from './types';

export function RecordMetaLine({ row, lk }: { row: Values; lk: Lookups }) {
  return (
    <p className="text-xs text-muted">
      Added {formatDateTime(row.created_at as string, lk.tz)} by {lk.memberName(row.created_by as string)} · Last edited{' '}
      {formatDateTime(row.updated_at as string, lk.tz)} by {lk.memberName(row.updated_by as string)}
    </p>
  );
}

/** Generic detail page: Details / History tabs, Edit, Remove and Restore. */
export function ResourceDetailPage<T extends { id: string; code: string }>({ def, allowRemove = true }: { def: ResourceDef<T>; allowRemove?: boolean }) {
  const { id = '' } = useParams();
  const lk = useLookups();
  const navigate = useNavigate();
  const toast = useToast();
  const refresh = useRefreshAll();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const q = useQuery({ queryKey: [def.table, 'one', id], queryFn: () => getRow<T>(def.table, id) });

  if (q.isLoading || lk.isLoading) return <LoadingBlock />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const row = q.data;
  if (!row)
    return (
      <EmptyState icon={def.icon} title="Not found" action={<Button onClick={() => navigate(def.path)}>Back to {def.title}</Button>}>
        It may not exist, or you may not have access to it.
      </EmptyState>
    );

  const values = row as unknown as Values;
  const removed = Boolean(values.deleted_at);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        crumbs={[{ label: def.title, to: def.path }, { label: row.code }]}
        title={<span className="break-words">{def.describe(row, lk)}</span>}
        actions={
          removed ? (
            <Button
              variant="primary"
              icon="restore"
              onClick={async () => {
                try {
                  await restoreRow(def.table, row.id);
                  await refresh();
                  toast.success(`${row.code} restored`);
                } catch (e) {
                  toast.error((e as Error).message);
                }
              }}
            >
              Restore
            </Button>
          ) : (
            <>
              {allowRemove && (
                <Button icon="trash" variant="danger" onClick={() => setRemoving(true)}>
                  Remove
                </Button>
              )}
              <Button icon="edit" variant="primary" onClick={() => setEditing(true)}>
                Edit
              </Button>
            </>
          )
        }
      >
        <RecordMetaLine row={values} lk={lk} />
      </PageHeader>

      {removed && (
        <Notice tone="warning" title="This row has been removed">
          Removed by {lk.memberName(values.deleted_by as string)} on {formatDateTime(values.deleted_at as string, lk.tz)}
          {values.delete_reason ? ` — “${values.delete_reason}”` : ''}. Restore it to edit.
        </Notice>
      )}

      {/* the record, then its history directly under it */}
      <div className="flex flex-col gap-6">
        <section className="card p-4 md:p-6" aria-labelledby="details-h">
          <h2 id="details-h" className="mb-5 text-base font-semibold">Details</h2>
          <div className="flex flex-col gap-6">
            <DetailGrid items={def.fields.map((f) => ({ label: f.label, wide: f.wide || f.type === 'textarea', value: displayValue(f, values[f.name], lk, values) }))} />
            {def.overviewExtra?.(row, lk)}
          </div>
        </section>
        <div className={def.aside ? 'grid gap-6 lg:grid-cols-2' : ''}>
          <section className="card flex flex-col p-4 md:p-6" aria-labelledby="history-h">
            <h2 id="history-h" className="mb-5 text-base font-semibold">History</h2>
            <RecordHistory table={def.table} id={row.id} lk={lk} />
          </section>
          {def.aside?.(row, lk)}
        </div>
      </div>

      <Dialog open={editing} onClose={() => setEditing(false)} title={`Edit ${row.code}`} wide>
        {editing && <ResourceForm def={def} lk={lk} original={row} onCancel={() => setEditing(false)} onSaved={() => setEditing(false)} />}
      </Dialog>

      <ConfirmDialog
        open={removing}
        title={`Remove ${row.code}?`}
        message="It is hidden from the list but kept with its history. Tick “Show removed” on the list to find and restore it."
        confirmLabel="Remove"
        danger
        reason={def.reasonOnEdit ? 'required' : 'optional'}
        onClose={() => setRemoving(false)}
        onConfirm={async (reason) => {
          await softDelete(def.table, row.id, reason);
          await refresh();
          toast.success(`${row.code} removed`);
        }}
      />
    </div>
  );
}
