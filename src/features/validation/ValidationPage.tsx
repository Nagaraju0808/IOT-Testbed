import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { Checkbox, SelectField, TextAreaField } from '@/components/ui/Field';
import { Card, PageHeader, Tabs } from '@/components/ui/Layout';
import { EmptyState, ErrorState, LoadingBlock, Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { usePlain, useRefreshAll } from '@/hooks/useData';
import { insertRows, logEvent, saveRecord, softDelete, updateRow } from '@/services/api';
import type { ValidationRule } from '@/types/db';
import { TABLE_PATH } from '@/features/resources/links';
import { formatDateTime } from '@/utils/time';
import type { Finding } from './engine';
import { useValidation } from './useValidation';

type Tab = 'findings' | 'rules' | 'snapshots';

function RuleEditor({ rule, onDone }: { rule: ValidationRule; onDone: () => void }) {
  const toast = useToast();
  const refresh = useRefreshAll();
  const [enabled, setEnabled] = useState(rule.enabled);
  const [severity, setSeverity] = useState(rule.severity);
  const [params, setParams] = useState(JSON.stringify(rule.params, null, 2));
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(params);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Parameters must be a JSON object.');
    } catch (e) {
      setError(`Invalid JSON: ${(e as Error).message}`);
      return;
    }
    try {
      await updateRow('validation_rules', { key: rule.key }, { enabled, severity, params: parsed });
      await refresh();
      toast.success(`${rule.title} updated (new rule version)`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-2">{rule.description}</p>
      <Checkbox label="Rule enabled" checked={enabled} onChange={setEnabled} />
      <SelectField
        label="Severity"
        options={[
          { value: 'error', label: 'Error' },
          { value: 'warning', label: 'Warning' },
          { value: 'info', label: 'Information' },
        ]}
        value={severity}
        onChange={(e) => setSeverity(e.target.value as ValidationRule['severity'])}
      />
      <TextAreaField label="Parameters (JSON)" mono rows={6} value={params} onChange={(e) => setParams(e.target.value)} help="null means “not configured yet”. Saving creates a new rule version so earlier results stay traceable." />
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex justify-end gap-2">
        <Button onClick={onDone}>Cancel</Button>
        <Button variant="primary" onClick={save}>
          Save rule
        </Button>
      </div>
    </div>
  );
}

function ExceptionDialog({ finding, onClose, lkMembers, me }: { finding: Finding | null; onClose: () => void; lkMembers: { value: string; label: string }[]; me: string | null }) {
  const toast = useToast();
  const refresh = useRefreshAll();
  const [reason, setReason] = useState('');
  const [who, setWho] = useState(me ?? '');
  const [error, setError] = useState<string | null>(null);
  if (!finding) return null;
  return (
    <Dialog
      open
      onClose={onClose}
      title="Document an exception"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={async () => {
              if (!reason.trim()) return setError('A reason is required.');
              if (!who) return setError('Choose the responsible member.');
              try {
                await saveRecord('validation_exceptions', null, { rule_key: finding.ruleKey, table_name: finding.table, record_id: finding.recordId, reason: reason.trim(), responsible_id: who });
                await refresh();
                toast.success('Exception documented');
                onClose();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Save exception
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-ink-2">{finding.message}</p>
        <Notice tone="info">The data is not changed. The finding stays visible as “excepted”, with your reason, in validation snapshots and the methodology digest.</Notice>
        <TextAreaField label="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
        <SelectField label="Responsible member" options={lkMembers} value={who} onChange={(e) => setWho(e.target.value)} placeholder="Choose…" />
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Dialog>
  );
}

function FindingCard({ f, onExcept, onWithdraw }: { f: Finding; onExcept: () => void; onWithdraw: () => void }) {
  const href = f.table && f.recordId && TABLE_PATH[f.table] ? `${TABLE_PATH[f.table]}/${f.recordId}` : null;
  return (
    <li className={`flex flex-col gap-2 rounded-xl border p-3.5 ${f.excepted ? 'border-line opacity-75' : f.severity === 'error' ? 'border-coral/40 bg-coral/5' : f.severity === 'warning' ? 'border-amber/35 bg-amber/5' : 'border-blue/30 bg-blue/5'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge value={f.severity} />
        <Badge tone={f.kind === 'data_quality' ? 'danger' : 'violet'}>{f.kind === 'data_quality' ? 'Data-quality failure' : 'Methodology concern · needs review'}</Badge>
        {f.notConfigured && <Badge tone="amber">Not configured</Badge>}
        {f.excepted && <Badge tone="neutral">Excepted</Badge>}
        <span className="text-sm font-semibold">{f.ruleTitle}</span>
        <span className="font-mono text-[11px] text-muted">
          {f.ruleKey} v{f.ruleVersion}
        </span>
      </div>
      <p className="text-sm">{f.message}</p>
      <details className="text-[13px] text-ink-3">
        <summary className="cursor-pointer">Why and how to resolve</summary>
        <p className="mt-1">Why: {f.explanation}</p>
        <p className="mt-1">Resolve: {f.resolution}</p>
      </details>
      {f.excepted && <p className="text-[13px] text-ink-3">Exception: {f.exceptionReason}</p>}
      <div className="flex flex-wrap gap-2">
        {href && (
          <Link to={href} className="text-[13px]">
            Open {f.recordCode ?? 'record'} →
          </Link>
        )}
        {f.recordId && f.table && !f.excepted && (
          <Button size="sm" variant="subtle" onClick={onExcept}>
            Document exception
          </Button>
        )}
        {f.excepted && (
          <Button size="sm" variant="subtle" onClick={onWithdraw}>
            Withdraw exception
          </Button>
        )}
      </div>
    </li>
  );
}

export function ValidationPage() {
  const v = useValidation();
  const toast = useToast();
  const refresh = useRefreshAll();
  const [tab, setTab] = useState<Tab>('findings');
  const [editing, setEditing] = useState<ValidationRule | null>(null);
  const [excepting, setExcepting] = useState<Finding | null>(null);
  const [withdraw, setWithdraw] = useState<Finding | null>(null);
  const [showExcepted, setShowExcepted] = useState(true);
  const [saving, setSaving] = useState(false);
  const runs = usePlain<{ id: string; run_at: string; run_by: string; counts: Record<string, number>; rule_versions: Record<string, number> }>('validation_runs', { orderBy: 'run_at', limit: 50 });

  if (v.isLoading) return <LoadingBlock label="Running validation…" />;
  if (v.error) return <ErrorState error={v.error} onRetry={() => refresh()} />;
  const { lk } = v;
  const shown = v.findings.filter((f) => showExcepted || !f.excepted);

  const snapshot = async () => {
    setSaving(true);
    try {
      const ruleVersions = Object.fromEntries(v.rules.map((r) => [r.key, r.version]));
      const [run] = await insertRows<{ id: string }>('validation_runs', [{ rule_versions: ruleVersions, counts: v.summary }]);
      if (v.findings.length) {
        await insertRows(
          'validation_results',
          v.findings.map((f) => ({
            validation_run_id: run.id,
            rule_key: f.ruleKey,
            rule_version: f.ruleVersion,
            severity: f.severity,
            kind: f.kind,
            table_name: f.table,
            record_id: f.recordId,
            record_code: f.recordCode,
            message: f.message,
            excepted: f.excepted,
            exception_id: f.exceptionId,
          })),
        );
      }
      await logEvent('validation_run', 'validation_runs', { validation_run_id: run.id, ...v.summary });
      await refresh();
      toast.success('Validation snapshot saved');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Configurable checks · never modifies data"
        title="Methodology validation"
        actions={
          <Button variant="primary" icon="check" onClick={snapshot} loading={saving}>
            Save snapshot
          </Button>
        }
      >
        A warning is not proof that a dataset is invalid. Data-quality failures are confirmed record problems; methodology concerns need human review.
      </PageHeader>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ['Errors', v.summary.errors, 'text-danger'],
          ['Warnings', v.summary.warnings, 'text-amber'],
          ['Notices', v.summary.info, 'text-blue-soft'],
          ['Data-quality', v.summary.dataQuality, 'text-ink'],
          ['Excepted', v.summary.excepted, 'text-muted'],
        ].map(([l, n, c]) => (
          <div key={l as string} className="card p-4">
            <div className="text-[13px] font-semibold text-ink-3">{l}</div>
            <div className={`mt-1 font-display text-2xl font-bold ${c}`}>{n}</div>
          </div>
        ))}
      </section>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'findings', label: 'Findings', count: v.findings.length },
          { value: 'rules', label: 'Rules', count: v.rules.length },
          { value: 'snapshots', label: 'Snapshots', count: runs.data?.length },
        ]}
      />

      {tab === 'findings' && (
        <div className="flex flex-col gap-3">
          <Checkbox label="Show excepted findings" checked={showExcepted} onChange={setShowExcepted} />
          {shown.length === 0 ? (
            <EmptyState icon="validation" title="No findings">All enabled rules pass for the current records.</EmptyState>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {shown.map((f) => (
                <FindingCard key={f.id} f={f} onExcept={() => setExcepting(f)} onWithdraw={() => setWithdraw(f)} />
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === 'rules' && (
        <Card>
          <ul className="flex flex-col divide-y divide-line">
            {v.rules.map((r) => (
              <li key={r.key} className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-start sm:gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{r.title}</span>
                    <StatusBadge value={r.severity} />
                    <Badge tone={r.kind === 'data_quality' ? 'danger' : 'violet'}>{r.kind === 'data_quality' ? 'Data quality' : 'Methodology'}</Badge>
                    {!r.enabled && <Badge>Disabled</Badge>}
                    <span className="font-mono text-[11px] text-muted">
                      {r.key} · v{r.version}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] text-ink-3">{r.description}</p>
                  <p className="mt-1 font-mono text-[12px] text-muted">{JSON.stringify(r.params)}</p>
                  <p className="text-xs text-muted">Last changed {formatDateTime(r.updated_at, lk.tz)} by {lk.memberName(r.updated_by)}</p>
                </div>
                <Button size="sm" icon="edit" onClick={() => setEditing(r)}>
                  Configure
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {tab === 'snapshots' && (
        <Card>
          {(runs.data ?? []).length === 0 ? (
            <p className="text-sm text-muted">No snapshots saved yet. A snapshot stores every finding with the rule versions used.</p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {runs.data!.map((r) => (
                <li key={r.id} className="flex flex-wrap gap-3 rounded-lg border border-line bg-panel p-3">
                  <span className="font-medium">{formatDateTime(r.run_at, lk.tz)}</span>
                  <span className="text-muted">by {lk.memberName(r.run_by)}</span>
                  <span className="font-mono text-[12px] text-ink-3">
                    {r.counts.errors ?? 0} errors · {r.counts.warnings ?? 0} warnings · {r.counts.info ?? 0} notices · {r.counts.excepted ?? 0} excepted
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} title={editing ? `Configure: ${editing.title}` : ''}>
        {editing && <RuleEditor rule={editing} onDone={() => setEditing(null)} />}
      </Dialog>
      <ExceptionDialog finding={excepting} onClose={() => setExcepting(null)} me={lk.me} lkMembers={lk.members.map((m) => ({ value: m.user_id, label: m.display_name }))} />
      <ConfirmDialog
        open={Boolean(withdraw)}
        title="Withdraw this exception?"
        message="The exception moves to Trash (restorable) and the finding becomes active again."
        confirmLabel="Withdraw"
        reason="optional"
        onClose={() => setWithdraw(null)}
        onConfirm={async (reason) => {
          if (!withdraw?.exceptionId) return;
          await softDelete('validation_exceptions', withdraw.exceptionId, reason);
          await refresh();
        }}
      />
    </div>
  );
}
