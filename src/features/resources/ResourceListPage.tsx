import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { Dialog } from '@/components/ui/Dialog';
import { SelectField, TextField } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { FilterBar, PageHeader } from '@/components/ui/Layout';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRows } from '@/hooks/useData';
import { useLookups, type Lookups } from '@/hooks/useLookups';
import { exportCsv, exportJson } from '@/services/exports';
import { dateInTz } from '@/utils/time';
import { ResourceForm } from './ResourceForm';
import type { ResourceDef, Values } from './types';

export function rowDate(row: Values, field: string | undefined, tz: string): string | null {
  if (!field) return null;
  const v = row[field];
  if (typeof v !== 'string') return null;
  return v.length > 10 ? dateInTz(v, tz) : v;
}

export interface ListFilters {
  q: string;
  from: string;
  to: string;
  member: string;
  extra: Record<string, string>;
}

export function applyFilters<T extends { id: string; code: string }>(def: ResourceDef<T>, rows: T[], f: ListFilters, lk: Lookups): T[] {
  const q = f.q.trim().toLowerCase();
  return rows.filter((r) => {
    const v = r as unknown as Values;
    if (q && !`${r.code} ${def.search(r, lk)}`.toLowerCase().includes(q)) return false;
    const d = rowDate(v, def.dateField, lk.tz);
    if (f.from && (!d || d < f.from)) return false;
    if (f.to && (!d || d > f.to)) return false;
    if (f.member && def.memberField && v[def.memberField] !== f.member) return false;
    for (const flt of def.filters ?? []) {
      const val = f.extra[flt.name];
      if (!val) continue;
      if (flt.test ? !flt.test(v, val) : String(v[flt.name]) !== val) return false;
    }
    return true;
  });
}

/**
 * Generic list page: search, filters, sortable responsive table, create
 * dialog, CSV/JSON export. `?new=1` opens the create dialog (used by
 * dashboard quick actions); other query params prefill the form.
 */
export function ResourceListPage<T extends { id: string; code: string }>({
  def,
  above,
  headerActions,
  createForm,
  augment,
}: {
  def: ResourceDef<T>;
  /** add computed fields used by custom filters (e.g. linked device ids) */
  augment?: (rows: T[]) => T[];
  above?: (rows: T[], lk: Lookups) => ReactNode;
  headerActions?: ReactNode;
  /** custom create form renderer (captures, clock checks) */
  createForm?: (props: { onSaved: (row: T) => void; onCancel: () => void; prefill: Values }) => ReactNode;
}) {
  const lk = useLookups();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = useRows<T>(def.table, { orderBy: def.orderBy, ascending: def.ascending ?? false });
  const [filters, setFilters] = useState<ListFilters>({ q: '', from: '', to: '', member: '', extra: {} });
  const creating = params.get('new') === '1';
  const prefill = useMemo(() => {
    const p: Values = {};
    params.forEach((v, k) => {
      if (k !== 'new') p[k] = v;
    });
    return p;
  }, [params]);

  const rows = useMemo(() => applyFilters(def, augment ? augment(q.data ?? []) : q.data ?? [], filters, lk), [def, q.data, filters, lk, augment]);
  const columns = useMemo(() => def.columns(lk), [def, lk]);
  const anyFilter = Boolean(filters.q || filters.from || filters.to || filters.member || Object.values(filters.extra).some(Boolean));

  const closeCreate = () => setParams({}, { replace: true });

  const doExport = async (fmt: 'csv' | 'json') => {
    try {
      const name = def.table;
      const extra = { filtered: anyFilter, filters };
      if (fmt === 'csv') await exportCsv(name, def.table, rows, undefined, extra);
      else await exportJson(name, def.table, { table: def.table, exported_at: new Date().toISOString(), rows }, rows.length, extra);
      toast.success(`Exported ${rows.length} ${def.title.toLowerCase()}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow={def.eyebrow}
        title={def.title}
        actions={
          <>
            {headerActions}
            <Button size="md" icon="export" onClick={() => doExport('csv')} disabled={!rows.length}>
              CSV
            </Button>
            <Button size="md" icon="export" onClick={() => doExport('json')} disabled={!rows.length}>
              JSON
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setParams({ new: '1' })}>
              New {def.singular.toLowerCase()}
            </Button>
          </>
        }
      >
        {def.intro}
      </PageHeader>

      {above && q.data && above(q.data, lk)}

      <FilterBar>
        <div className="relative col-span-2 sm:w-72">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-[37px] text-muted" />
          <TextField label="Search" type="search" className="pl-10" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="Code, name, notes…" />
        </div>
        {def.dateField && (
          <>
            <TextField wrapClass="sm:w-40" label="From" type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
            <TextField wrapClass="sm:w-40" label="To" type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
          </>
        )}
        {def.memberField && (
          <SelectField
            wrapClass="sm:w-44"
            label="Team member"
            placeholder="Everyone"
            options={lk.members.map((m) => ({ value: m.user_id, label: m.display_name }))}
            value={filters.member}
            onChange={(e) => setFilters({ ...filters, member: e.target.value })}
          />
        )}
        {(def.filters ?? []).map((f) => (
          <SelectField
            key={f.name}
            wrapClass="sm:w-44"
            label={f.label}
            placeholder="All"
            options={f.options(lk)}
            value={filters.extra[f.name] ?? ''}
            onChange={(e) => setFilters({ ...filters, extra: { ...filters.extra, [f.name]: e.target.value } })}
          />
        ))}
        {anyFilter && (
          <div className="flex items-end">
            <Button size="md" variant="subtle" onClick={() => setFilters({ q: '', from: '', to: '', member: '', extra: {} })}>
              Clear filters
            </Button>
          </div>
        )}
      </FilterBar>

      <section className="card p-2 md:p-3" aria-label={def.title}>
        {q.isLoading || lk.isLoading ? (
          <LoadingBlock />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <>
            <div className="px-2 pb-2 pt-1 text-xs text-muted">
              {rows.length} of {q.data?.length ?? 0} shown
            </div>
            <DataTable
              caption={def.title}
              rows={rows}
              columns={columns}
              rowKey={(r) => r.id}
              onRowClick={(r) => navigate(`${def.path}/${r.id}`)}
              empty={
                <EmptyState
                  icon={def.icon}
                  title={anyFilter ? 'No records match these filters' : `No ${def.title.toLowerCase()} yet`}
                  action={
                    !anyFilter && (
                      <Button variant="primary" icon="plus" onClick={() => setParams({ new: '1' })}>
                        New {def.singular.toLowerCase()}
                      </Button>
                    )
                  }
                />
              }
            />
          </>
        )}
      </section>

      <Dialog open={creating} onClose={closeCreate} title={`New ${def.singular.toLowerCase()}`} wide>
        {creating && !lk.isLoading &&
          (createForm ? (
            createForm({ prefill, onCancel: closeCreate, onSaved: (row) => navigate(`${def.path}/${row.id}`, { replace: true }) })
          ) : (
            <ResourceForm def={def} lk={lk} original={null} prefill={prefill} onCancel={closeCreate} onSaved={(row) => navigate(`${def.path}/${row.id}`, { replace: true })} />
          ))}
      </Dialog>
    </div>
  );
}
