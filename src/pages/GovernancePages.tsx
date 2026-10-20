import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { Checkbox, SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { Card, PageHeader } from '@/components/ui/Layout';
import { EmptyState, ErrorState, LoadingBlock, Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { usePlain, useRefreshAll } from '@/hooks/useData';
import { useLookups } from '@/hooks/useLookups';
import { listRows, restoreRow, updateRow } from '@/services/api';
import { exportCsv } from '@/services/exports';
import { TABLE_LABEL, TABLE_PATH, TRASHABLE } from '@/features/resources/links';
import type { AppSetting, AuditEvent, MetricDefinition, ResearchPhase } from '@/types/db';
import { formatDateTime, localInputToIso } from '@/utils/time';

/* ------------------------------------------------------------------ Trash */

interface TrashRow {
  table: string;
  label: string;
  path: string;
  id: string;
  code: string;
  title: string;
  deleted_at: string;
  deleted_by: string | null;
  delete_reason: string | null;
}

export function TrashPage() {
  const lk = useLookups();
  const toast = useToast();
  const refresh = useRefreshAll();
  const q = useQuery({
    queryKey: ['trash'],
    queryFn: async () => {
      const out: TrashRow[] = [];
      for (const t of TRASHABLE) {
        const rows = await listRows<Record<string, unknown>>(t.table, { onlyDeleted: true, orderBy: 'deleted_at' });
        for (const r of rows)
          out.push({ table: t.table, label: t.label, path: t.path, id: r.id as string, code: r.code as string, title: t.title(r), deleted_at: r.deleted_at as string, deleted_by: r.deleted_by as string | null, delete_reason: r.delete_reason as string | null });
      }
      return out.sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
    },
  });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow="Soft-deleted records · history is preserved" title="Trash">
        Any team member can restore a record. Restoring keeps the original ID, code and history. If a newer record now uses the same unique value (for example the same report date), the restore is refused instead of creating a duplicate. Records are never permanently deleted from the app.
      </PageHeader>
      <section className="card p-2 md:p-3">
        {q.isLoading ? (
          <LoadingBlock />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <DataTable
            rows={q.data ?? []}
            rowKey={(r) => r.table + r.id}
            empty={<EmptyState icon="trash" title="Trash is empty" />}
            columns={[
              { key: 'what', header: 'Record', primary: true, render: (r) => <span className="flex flex-col"><span className="font-medium">{r.title}</span><span className="font-mono text-xs text-muted">{r.code}</span></span> },
              { key: 'type', header: 'Type', render: (r) => r.label, sortValue: (r) => r.label },
              { key: 'when', header: 'Deleted', render: (r) => formatDateTime(r.deleted_at, lk.tz), sortValue: (r) => r.deleted_at },
              { key: 'who', header: 'By', render: (r) => lk.memberName(r.deleted_by) },
              { key: 'why', header: 'Reason', render: (r) => r.delete_reason ?? '—', hideOnMobile: true },
              {
                key: 'act',
                header: '',
                render: (r) => (
                  <span className="flex gap-2">
                    {r.path && (
                      <Link to={r.table === 'daily_reports' ? `/reports/${r.id}` : `${r.path}/${r.id}`} className="text-[13px]">
                        View
                      </Link>
                    )}
                    <Button
                      size="sm"
                      icon="restore"
                      onClick={async () => {
                        try {
                          await restoreRow(r.table, r.id);
                          await refresh();
                          await q.refetch();
                          toast.success(`${r.code} restored`);
                        } catch (e) {
                          toast.error((e as Error).message);
                        }
                      }}
                    >
                      Restore
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ Audit */

const ACTIONS = ['create', 'update', 'delete', 'restore', 'link', 'unlink', 'export', 'validation_run', 'backup'];

export function AuditPage() {
  const lk = useLookups();
  const toast = useToast();
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [table, setTable] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const opts = useMemo(
    () => ({
      orderBy: 'occurred_at',
      limit: 2000,
      eq: { ...(actor ? { actor_id: actor } : {}), ...(action ? { action } : {}), ...(table ? { table_name: table } : {}) },
      gte: from ? { occurred_at: localInputToIso(`${from}T00:00`, lk.tz)! } : undefined,
      lte: to ? { occurred_at: localInputToIso(`${to}T23:59`, lk.tz)! } : undefined,
    }),
    [actor, action, table, from, to, lk.tz],
  );
  const q = usePlain<AuditEvent>('audit_log', opts);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Append-only · written by the database, not editable by anyone in the app"
        title="Audit log"
        actions={
          <Button
            icon="export"
            disabled={!q.data?.length}
            onClick={async () => {
              try {
                await exportCsv('audit_log', 'audit_log', q.data ?? []);
              } catch (e) {
                toast.error((e as Error).message);
              }
            }}
          >
            Export CSV
          </Button>
        }
      >
        Retention: audit events are kept for the life of the project. Removal is only possible through the documented service-role purge (docs/SECURITY.md).
      </PageHeader>
      <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-end">
        <SelectField wrapClass="sm:w-44" label="Member" placeholder="Anyone" options={lk.members.map((m) => ({ value: m.user_id, label: m.display_name }))} value={actor} onChange={(e) => setActor(e.target.value)} />
        <SelectField wrapClass="sm:w-40" label="Action" placeholder="All" options={ACTIONS.map((a) => ({ value: a, label: a.replace('_', ' ') }))} value={action} onChange={(e) => setAction(e.target.value)} />
        <SelectField wrapClass="sm:w-52" label="Table" placeholder="All" options={Object.entries(TABLE_LABEL).map(([value, label]) => ({ value, label }))} value={table} onChange={(e) => setTable(e.target.value)} />
        <TextField wrapClass="sm:w-40" label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <TextField wrapClass="sm:w-40" label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <section className="card p-2 md:p-3">
        {q.isLoading ? (
          <LoadingBlock />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <DataTable
            rows={q.data ?? []}
            rowKey={(r) => String(r.id)}
            empty={<EmptyState icon="audit" title="No audit events match" />}
            columns={[
              { key: 'when', header: 'When', render: (e) => formatDateTime(e.occurred_at, lk.tz), sortValue: (e) => e.occurred_at },
              { key: 'who', header: 'Member', primary: true, render: (e) => <span className="font-medium">{lk.memberName(e.actor_id)}</span> },
              { key: 'act', header: 'Action', render: (e) => <Badge tone={e.action === 'delete' ? 'danger' : e.action === 'create' ? 'accent' : e.action === 'export' ? 'violet' : 'blue'}>{e.action.replace('_', ' ')}</Badge> },
              {
                key: 'rec',
                header: 'Record',
                render: (e) =>
                  e.record_id && TABLE_PATH[e.table_name] ? (
                    <Link to={e.table_name === 'daily_reports' ? `/reports/${e.record_id}` : `${TABLE_PATH[e.table_name]}/${e.record_id}`} className="no-underline">
                      {e.record_code ?? TABLE_LABEL[e.table_name]}
                    </Link>
                  ) : (
                    <span>{e.record_code ?? TABLE_LABEL[e.table_name] ?? e.table_name}</span>
                  ),
              },
              {
                key: 'det',
                header: 'Details',
                hideOnMobile: true,
                render: (e) => (
                  <span className="line-clamp-2 font-mono text-[12px] text-ink-3">
                    {e.action === 'update' ? Object.keys(e.changes).join(', ') : Object.keys(e.details).length ? JSON.stringify(e.details) : TABLE_LABEL[e.table_name] ?? e.table_name}
                  </span>
                ),
              },
            ]}
          />
        )}
      </section>
    </div>
  );
}

/* --------------------------------------------------------------- Settings */

function SettingRow({ s, onSave }: { s: AppSetting; onSave: (value: unknown) => Promise<void> }) {
  const [text, setText] = useState(JSON.stringify(s.value));
  const [error, setError] = useState<string | null>(null);
  const lk = useLookups();
  const notSet = s.value === null;
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[13px] font-semibold">{s.key}</span>
        {notSet && <Badge tone="amber">Not configured</Badge>}
      </div>
      <p className="text-[13px] text-ink-3">{s.description}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className="inp font-mono" aria-label={`Value for ${s.key}`} value={text} onChange={(e) => setText(e.target.value)} />
        <Button
          onClick={async () => {
            setError(null);
            let v: unknown;
            try {
              v = JSON.parse(text);
            } catch {
              setError('Enter valid JSON: a number (2), a string in quotes ("Asia/Kolkata"), null, or an object.');
              return;
            }
            try {
              await onSave(v);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          Save
        </Button>
      </div>
      {error && <p className="text-xs text-coral">{error}</p>}
      <p className="text-xs text-muted">Last changed {formatDateTime(s.updated_at, lk.tz)} by {lk.memberName(s.updated_by)}</p>
    </li>
  );
}

export function SettingsPage() {
  const lk = useLookups();
  const toast = useToast();
  const refresh = useRefreshAll();
  const settings = usePlain<AppSetting>('app_settings', { orderBy: 'key', ascending: true });
  const phases = usePlain<ResearchPhase>('research_phases', { orderBy: 'sort_order', ascending: true });
  const metrics = usePlain<MetricDefinition>('metric_definitions', { orderBy: 'sort_order', ascending: true });
  const [editPhase, setEditPhase] = useState<ResearchPhase | null>(null);

  const save = async (table: string, match: Record<string, string>, values: Record<string, unknown>) => {
    await updateRow(table, match, values);
    await refresh();
    toast.success('Saved');
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow="Shared by all three members · every change is audited" title="Settings" />

      <Card title="Thresholds, naming and schedule">
        {settings.isLoading ? <LoadingBlock /> : (
          <ul className="flex flex-col divide-y divide-line">
            {(settings.data ?? []).map((s) => (
              <SettingRow key={s.key + JSON.stringify(s.value)} s={s} onSave={(value) => save('app_settings', { key: s.key }, { value })} />
            ))}
          </ul>
        )}
      </Card>

      <Card title="Research phases" actions={<span className="text-xs text-muted">Labels can be refined without code changes</span>}>
        <ul className="flex flex-col gap-3">
          {(phases.data ?? []).map((p) =>
            editPhase?.code === p.code ? (
              <li key={p.code} className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-3">
                <TextField label="Label" value={editPhase.label} onChange={(e) => setEditPhase({ ...editPhase, label: e.target.value })} />
                <TextAreaField label="Description" value={editPhase.description} onChange={(e) => setEditPhase({ ...editPhase, description: e.target.value })} />
                <TextField label="Filename token" mono value={editPhase.filename_token} onChange={(e) => setEditPhase({ ...editPhase, filename_token: e.target.value })} />
                <Checkbox label="Attack experiments allowed in this phase" checked={editPhase.allows_attack} onChange={(v) => setEditPhase({ ...editPhase, allows_attack: v })} />
                <div className="flex gap-2">
                  <Button onClick={() => setEditPhase(null)}>Cancel</Button>
                  <Button
                    variant="primary"
                    onClick={async () => {
                      try {
                        await save('research_phases', { code: p.code }, { label: editPhase.label, description: editPhase.description, filename_token: editPhase.filename_token, allows_attack: editPhase.allows_attack });
                        setEditPhase(null);
                      } catch (e) {
                        toast.error((e as Error).message);
                      }
                    }}
                  >
                    Save phase
                  </Button>
                </div>
              </li>
            ) : (
              <li key={p.code} className="flex flex-wrap items-start gap-3 rounded-xl border border-line bg-panel p-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">
                    {p.code} · {p.label}
                  </div>
                  <div className="text-[13px] text-ink-3">{p.description}</div>
                  <div className="mt-1 text-xs text-muted">
                    Filename token <span className="font-mono">{p.filename_token}</span> · {p.allows_attack ? 'attack experiments allowed' : 'benign only'}
                  </div>
                </div>
                <Button size="sm" icon="edit" onClick={() => setEditPhase(p)}>
                  Edit
                </Button>
              </li>
            ),
          )}
        </ul>
      </Card>

      <Card title="Impact metrics">
        <ul className="flex flex-col gap-1.5 text-sm">
          {(metrics.data ?? []).map((m) => (
            <li key={m.key}>
              <span className="font-mono text-[13px]">{m.key}</span> — {m.label} · units: {m.allowed_units.length ? m.allowed_units.join(', ') : 'any'}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">Which device provides which metric is set on each device record (“Impact metrics this device can provide”).</p>
      </Card>

      <Card title="Team">
        <ul className="flex flex-col gap-1.5 text-sm">
          {lk.members.map((m) => (
            <li key={m.user_id}>
              {m.display_name} · <span className="text-muted">{m.role_label === 'research_lead' ? 'Research lead' : 'Student researcher'} · equal permissions</span>
            </li>
          ))}
        </ul>
        <Notice tone="info">Accounts are added or disabled only by the trusted provisioning script (see docs/ACCOUNTS.md). There is no public sign-up.</Notice>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------- Global search */

export function SearchPage() {
  const lk = useLookups();
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const needle = q.trim().toLowerCase();
  const hits = useMemo(() => {
    if (needle.length < 2) return [];
    const out: { type: string; to: string; title: string; sub: string }[] = [];
    const has = (...parts: unknown[]) => parts.join(' ').toLowerCase().includes(needle);
    for (const d of lk.devices) if (has(d.code, d.name, d.category, d.make_model, d.role, d.ip_identifier, d.mac_identifier, d.notes)) out.push({ type: 'Device', to: `/devices/${d.id}`, title: d.name, sub: d.code });
    for (const c of lk.captures) if (has(c.code, c.filename, c.original_filename, c.sha256, c.storage_location, c.notes)) out.push({ type: 'Capture', to: `/captures/${c.id}`, title: c.filename, sub: c.code });
    for (const r of lk.runs) if (has(r.code, r.attack_type, r.protocol, r.tool_name, r.observations, r.notes)) out.push({ type: 'Attack run', to: `/runs/${r.id}`, title: `${r.attack_type} · ${r.intensity}`, sub: r.code });
    for (const c of lk.configs) if (has(c.code, c.system_name, c.new_config, c.previous_config, c.reason)) out.push({ type: 'Config change', to: `/config/${c.id}`, title: c.new_config.slice(0, 80), sub: c.code });
    for (const p of lk.problems) if (has(p.code, p.title, p.description, p.resolution)) out.push({ type: 'Problem', to: `/problems/${p.id}`, title: p.title, sub: p.code });
    for (const d of lk.decisions) if (has(d.code, d.statement, d.rationale, d.evidence)) out.push({ type: 'Decision', to: `/decisions/${d.id}`, title: d.statement.slice(0, 80), sub: d.code });
    return out.slice(0, 100);
  }, [needle, lk]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Search" eyebrow="Devices, captures, runs, configuration, problems, decisions" />
      <TextField label="Search" type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Run code, device, filename, SHA-256…" />
      {lk.isLoading ? <LoadingBlock /> : needle.length < 2 ? <p className="text-sm text-muted">Type at least two characters.</p> : hits.length === 0 ? (
        <EmptyState icon="search" title="No matches" />
      ) : (
        <ul className="flex flex-col gap-2">
          {hits.map((h) => (
            <li key={h.to}>
              <Link to={h.to} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card p-3 text-ink no-underline hover:bg-hover">
                <Badge tone="violet">{h.type}</Badge>
                <span className="min-w-0 flex-1 truncate">{h.title}</span>
                <span className="font-mono text-xs text-muted">{h.sub}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

