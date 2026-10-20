import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AttachmentsPanel } from '@/components/AttachmentsPanel';
import { RecordHistory } from '@/components/RecordHistory';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { DetailGrid, PageHeader, Tabs } from '@/components/ui/Layout';
import { EmptyState, ErrorState, LoadingBlock, Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRefreshAll } from '@/hooks/useData';
import { useLookups, type Lookups } from '@/hooks/useLookups';
import { getRow, restoreRow, softDelete } from '@/services/api';
import { formatDateTime } from '@/utils/time';
import { displayValue } from './display';
import { loadLinkIds, ResourceForm } from './ResourceForm';
import type { ResourceDef, Values } from './types';

type Tab = 'overview' | 'related' | 'history' | 'files';

export function RecordMetaLine({ row, lk }: { row: Values; lk: Lookups }) {
  return (
    <p className="text-xs text-muted">
      Created {formatDateTime(row.created_at as string, lk.tz)} by {lk.memberName(row.created_by as string)} · Last edited{' '}
      {formatDateTime(row.updated_at as string, lk.tz)} by {lk.memberName(row.updated_by as string)}
    </p>
  );
}

/**
 * Generic detail page with Overview / Related / History / Files tabs,
 * edit dialog, Move to Trash and Restore.
 */
export function ResourceDetailPage<T extends { id: string; code: string }>({
  def,
  editForm,
  headerExtra,
}: {
  def: ResourceDef<T>;
  editForm?: (props: { original: T; onSaved: () => void; onCancel: () => void }) => ReactNode;
  headerExtra?: (row: T, lk: Lookups) => ReactNode;
}) {
  const { id = '' } = useParams();
  const lk = useLookups();
  const navigate = useNavigate();
  const toast = useToast();
  const refresh = useRefreshAll();
  const [tab, setTab] = useState<Tab>('overview');
  const [editing, setEditing] = useState(false);
  const [trashing, setTrashing] = useState(false);

  const q = useQuery({ queryKey: [def.table, 'one', id], queryFn: () => getRow<T>(def.table, id) });
  const links = useQuery({ queryKey: [def.table, 'links', id], queryFn: () => loadLinkIds(def.fields, id), enabled: Boolean(q.data) });

  if (q.isLoading || lk.isLoading) return <LoadingBlock />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const row = q.data;
  if (!row)
    return (
      <EmptyState icon={def.icon} title={`${def.singular} not found`} action={<Button onClick={() => navigate(def.path)}>Back to {def.title.toLowerCase()}</Button>}>
        It may not exist, or you may not have access to it.
      </EmptyState>
    );

  const values = row as unknown as Values;
  const deleted = Boolean(values.deleted_at);
  const status = def.statusOf?.(row);
  const related = def.related?.(row, lk);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        crumbs={[{ label: def.title, to: def.path }, { label: row.code }]}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="break-all">{def.describe(row, lk)}</span>
            {status && <StatusBadge value={status} />}
          </span>
        }
        actions={
          deleted ? (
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
              <Button icon="trash" variant="danger" onClick={() => setTrashing(true)}>
                Move to Trash
              </Button>
              <Button icon="edit" variant="primary" onClick={() => setEditing(true)}>
                Edit
              </Button>
            </>
          )
        }
      >
        <span className="font-mono text-[13px] text-muted">{row.code}</span>
        <RecordMetaLine row={values} lk={lk} />
      </PageHeader>

      {deleted && (
        <Notice tone="warning" title="This record is in Trash">
          Moved by {lk.memberName(values.deleted_by as string)} on {formatDateTime(values.deleted_at as string, lk.tz)}
          {values.delete_reason ? ` — “${values.delete_reason}”` : ''}. Restore it to edit.
        </Notice>
      )}

      {headerExtra?.(row, lk)}

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'overview', label: 'Overview' },
          ...(related ? [{ value: 'related' as Tab, label: 'Related records' }] : []),
          { value: 'history', label: 'History' },
          { value: 'files', label: 'Files' },
        ]}
      />

      <section className="card p-4 md:p-5">
        {tab === 'overview' && (
          <div className="flex flex-col gap-6">
            <DetailGrid
              items={def.fields.map((f) => ({
                label: f.label,
                wide: f.wide || f.type === 'textarea' || f.type === 'links',
                value: displayValue(f, values[f.name], lk, values, links.data?.[f.name]),
              }))}
            />
            {def.overviewExtra?.(row, lk)}
          </div>
        )}
        {tab === 'related' && related}
        {tab === 'history' && <RecordHistory table={def.table} id={row.id} lk={lk} />}
        {tab === 'files' && <AttachmentsPanel table={def.table} id={row.id} lk={lk} />}
      </section>

      <Dialog open={editing} onClose={() => setEditing(false)} title={`Edit ${row.code}`} wide>
        {editing &&
          (editForm ? (
            editForm({ original: row, onCancel: () => setEditing(false), onSaved: () => setEditing(false) })
          ) : (
            <ResourceForm def={def} lk={lk} original={row} onCancel={() => setEditing(false)} onSaved={() => setEditing(false)} />
          ))}
      </Dialog>

      <ConfirmDialog
        open={trashing}
        title={`Move ${row.code} to Trash?`}
        message="The record and its full history are kept. Any team member can restore it from Trash."
        confirmLabel="Move to Trash"
        danger
        reason="optional"
        onClose={() => setTrashing(false)}
        onConfirm={async (reason) => {
          await softDelete(def.table, row.id, reason);
          await refresh();
          toast.success(`${row.code} moved to Trash`);
        }}
      />
    </div>
  );
}
