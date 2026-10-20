import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { RecordHistory } from '@/components/RecordHistory';
import { StatusBadge } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { Checkbox, ChipSelect, TextAreaField, TextField } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/Layout';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, LoadingBlock, Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRefreshAll } from '@/hooks/useData';
import { useLookups, type Lookups } from '@/hooks/useLookups';
import { getRow, listPlain, listRows, saveRecord, softDelete } from '@/services/api';
import type { DailyReport, ImpactMeasurement } from '@/types/db';
import { dateInTz, formatDate, formatDateTime, formatTime, hoursBetween, todayInTz } from '@/utils/time';
import { SECTION_TITLES, sectionStates, submitBlockers, type ReportDraft } from './completeness';

const LINKS = [
  ['configs', 'report_configs', 'config_change_id'],
  ['captures', 'report_captures', 'capture_id'],
  ['runs', 'report_runs', 'run_id'],
  ['problems', 'report_problems', 'problem_id'],
  ['decisions', 'report_decisions', 'decision_id'],
] as const;

async function loadReport(id: string) {
  const report = await getRow<DailyReport>('daily_reports', id);
  if (!report) return null;
  const links: Record<string, string[]> = {};
  for (const [key, table, col] of LINKS) {
    const rows = await listPlain<Record<string, string>>(table, { eq: { report_id: id } });
    links[key] = rows.map((r) => r[col]);
  }
  return { report, links };
}

function draftFrom(r: DailyReport | null, links: Record<string, string[]>, date: string): ReportDraft {
  return {
    report_date: r?.report_date ?? date,
    start_time: r?.start_time?.slice(0, 5) ?? '',
    end_time: r?.end_time?.slice(0, 5) ?? '',
    break_minutes: String(r?.break_minutes ?? 0),
    work_done: r?.work_done ?? '',
    objectives: r?.objectives ?? '',
    outcomes: r?.outcomes ?? '',
    no_config_change: r?.no_config_change ?? false,
    configs: links.configs ?? [],
    captures: links.captures ?? [],
    runs: links.runs ?? [],
    impact: r?.impact ?? '',
    problems_text: r?.problems_text ?? '',
    problems: links.problems ?? [],
    decisions_text: r?.decisions_text ?? '',
    decisions: links.decisions ?? [],
    next_step: r?.next_step ?? '',
  };
}

function Section({ n, title, done, children }: { n: number; title: string; done: boolean; children: ReactNode }) {
  return (
    <fieldset className="card flex min-w-0 flex-col gap-3 p-4 md:p-5">
      <legend className="sr-only">{`${n}. ${title}`}</legend>
      <div className="flex items-center gap-3" aria-hidden="true">
        <span className="font-mono text-xs text-accent">{String(n).padStart(2, '0')}</span>
        <span className="flex-1 font-display text-[16px] font-semibold">{title}</span>
        {done ? <Icon name="check" size={16} className="text-accent" /> : <span className="h-2 w-2 rounded-full bg-amber" />}
      </div>
      {children}
    </fieldset>
  );
}

/** Pick records to link; records from the report date are offered first. */
function LinkPicker({ label, options, value, onChange, newHref, newLabel, showAllDefault = false }: { label: string; options: { value: string; label: string; date: string | null }[]; value: string[]; onChange: (v: string[]) => void; newHref: string; newLabel: string; showAllDefault?: boolean }) {
  const [all, setAll] = useState(showAllDefault);
  const visible = all ? options : options.filter((o) => o.date === null || value.includes(o.value));
  return (
    <div className="flex flex-col gap-2">
      <ChipSelect label={label} options={visible.map((o) => ({ value: o.value, label: o.label }))} value={value} onChange={onChange} emptyText={all ? 'No records yet.' : 'No records on this date.'} />
      <div className="flex flex-wrap gap-3 text-[13px]">
        <button type="button" className="text-accent hover:underline" onClick={() => setAll(!all)}>
          {all ? 'Show only this date' : `Show all (${options.length})`}
        </button>
        <Link to={newHref}>{newLabel}</Link>
      </div>
    </div>
  );
}

export function ReportEditorPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const [params] = useSearchParams();
  const lk = useLookups();
  const navigate = useNavigate();
  const toast = useToast();
  const refresh = useRefreshAll();
  const q = useQuery({ queryKey: ['daily_reports', 'editor', id], queryFn: () => loadReport(id!), enabled: !isNew });
  const [draft, setDraft] = useState<ReportDraft | null>(null);
  const [saved, setSaved] = useState<string>('');
  const [saving, setSaving] = useState<'draft' | 'submit' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const leaving = useRef(false);

  const report = q.data?.report ?? null;

  useEffect(() => {
    if (draft || lk.isLoading) return;
    if (isNew) {
      const d = draftFrom(null, {}, params.get('date') ?? todayInTz(lk.tz));
      setDraft(d);
      setSaved(JSON.stringify(d));
    } else if (q.data) {
      const d = draftFrom(q.data.report, q.data.links, '');
      setDraft(d);
      setSaved(JSON.stringify(d));
    }
  }, [draft, isNew, q.data, lk.isLoading, lk.tz, lk.me, params]);

  const dirty = draft ? JSON.stringify(draft) !== saved : false;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !saving && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  // linked runs' impact rows (read-only, shown in section 6)
  const runIds = draft?.runs ?? [];
  const impacts = useQuery({
    queryKey: ['impact_measurements', 'for-runs', runIds],
    queryFn: () => listRows<ImpactMeasurement>('impact_measurements', { inList: { run_id: runIds } }),
    enabled: runIds.length > 0,
  });
  const runSources = useQuery({
    queryKey: ['run_sources', 'for-runs', runIds],
    queryFn: () => listPlain<{ run_id: string; device_id: string }>('run_sources', { inList: { run_id: runIds } }),
    enabled: runIds.length > 0,
  });

  const options = useMemo(() => {
    const d = draft?.report_date;
    const tag = (date: string | null) => (d && date === d ? null : date ?? 'x');
    return {
      configs: lk.configs.map((c) => ({ value: c.id, label: `${c.code} · ${c.new_config.slice(0, 48)}`, date: tag(dateInTz(c.changed_at, lk.tz)) })),
      captures: lk.captures.map((c) => ({ value: c.id, label: c.filename, date: tag(dateInTz(c.started_at, lk.tz)) })),
      runs: lk.runs.map((r) => ({ value: r.id, label: `${r.code} · ${r.attack_type} · ${r.intensity}`, date: tag(r.experiment_date) })),
      problems: lk.problems.map((p) => ({ value: p.id, label: `${p.code} · ${p.title}${p.status === 'resolved' ? ' (resolved)' : ''}`, date: p.status === 'open' ? null : tag(p.reported_on) })),
      decisions: lk.decisions.map((x) => ({ value: x.id, label: `${x.code} · ${x.statement.slice(0, 48)}`, date: tag(x.decided_on) })),
    };
  }, [lk, draft?.report_date]);

  if (lk.isLoading || (!isNew && q.isLoading)) return <LoadingBlock />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!isNew && !q.data) return <EmptyState icon="report" title="Report not found">It may be in Trash or you may not have access.</EmptyState>;
  if (!draft) return <LoadingBlock />;

  const set = <K extends keyof ReportDraft>(k: K, v: ReportDraft[K]) => setDraft((p) => ({ ...(p as ReportDraft), [k]: v }));
  const states = sectionStates(draft);
  const doneCount = states.filter((s) => s.done).length;
  const hours = hoursBetween(draft.start_time, draft.end_time, Number(draft.break_minutes || 0));
  const deleted = Boolean(report?.deleted_at);
  const submitted = report?.status === 'submitted';

  const save = async (mode: 'draft' | 'submit' | 'reopen') => {
    setError(null);
    if (mode === 'submit') {
      const blockers = submitBlockers(draft);
      if (blockers.length) {
        setError(blockers.join(' '));
        return;
      }
    }
    if (isNew) {
      // one shared team report per date: open the existing one instead of creating a duplicate
      const existing = await listRows<DailyReport>('daily_reports', { eq: { report_date: draft.report_date } });
      if (existing[0]) {
        toast.info(`The team report for ${formatDate(draft.report_date)} already exists — opening it.`);
        navigate(`/reports/${existing[0].id}`, { replace: true });
        return;
      }
    }
    setSaving(mode === 'reopen' ? 'draft' : mode);
    try {
      const values: Record<string, unknown> = {
        report_date: draft.report_date,
        start_time: draft.start_time || null,
        end_time: draft.end_time || null,
        break_minutes: Number(draft.break_minutes || 0),
        work_done: draft.work_done,
        objectives: draft.objectives,
        outcomes: draft.outcomes,
        no_config_change: draft.no_config_change,
        impact: draft.impact,
        problems_text: draft.problems_text,
        decisions_text: draft.decisions_text,
        next_step: draft.next_step,
        status: mode === 'submit' ? 'submitted' : mode === 'reopen' ? 'draft' : report?.status ?? 'draft',
      };
      const links = LINKS.map(([key, table]) => ({ table, ids: draft[key] as string[] }));
      const row = await saveRecord<DailyReport>('daily_reports', report?.id ?? null, values, links);
      setSaved(JSON.stringify(draft));
      await refresh();
      toast.success(mode === 'submit' ? 'Report submitted' : mode === 'reopen' ? 'Report reopened as draft' : 'Draft saved');
      if (isNew) navigate(`/reports/${row.id}`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(null);
    }
  };

  const runChecks = draft.runs.map((rid) => {
    const r = lk.runById.get(rid);
    const n = (runSources.data ?? []).filter((s) => s.run_id === rid).length;
    return { rid, r, n };
  });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        crumbs={[{ label: 'Daily reports', to: '/reports' }, { label: isNew ? 'New' : report!.code }]}
        title={`${formatDate(draft.report_date)} · Team report`}
        actions={
          deleted ? null : (
            <>
              <span className="text-[13px] text-muted" aria-live="polite">
                {dirty ? 'Unsaved changes' : report ? `${report.status === 'submitted' ? 'Submitted' : 'Draft'} · saved ${formatTime(report.updated_at, lk.tz)}` : 'Not saved yet'}
              </span>
              {submitted ? (
                <Button onClick={() => save('reopen')} loading={saving === 'draft'}>
                  Reopen as draft
                </Button>
              ) : (
                <Button onClick={() => save('draft')} loading={saving === 'draft'}>
                  Save draft
                </Button>
              )}
              <Button variant="primary" onClick={() => save('submit')} loading={saving === 'submit'}>
                {submitted ? 'Save submitted report' : 'Submit report'}
              </Button>
            </>
          )
        }
      >
        {report && <StatusBadge value={report.status} />}
      </PageHeader>

      {deleted && <Notice tone="warning" title="This report is in Trash">Restore it from Trash to edit.</Notice>}
      {error && <Notice tone="error" title="Not saved">{error}</Notice>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <form className="flex min-w-0 flex-col gap-4" onSubmit={(e) => e.preventDefault()}>
          <fieldset disabled={deleted} className="contents">
            <Section n={1} title={SECTION_TITLES[0]} done={states[0].done}>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                <TextField wrapClass="col-span-2" label="Date" type="date" required value={draft.report_date} onChange={(e) => set('report_date', e.target.value)} disabled={!isNew} help={!isNew ? 'Fixed after creation' : undefined} />
                <TextField label="Start" type="time" value={draft.start_time} onChange={(e) => set('start_time', e.target.value)} />
                <TextField label="End" type="time" value={draft.end_time} onChange={(e) => set('end_time', e.target.value)} />
                <TextField label="Break (min)" type="number" min={0} value={draft.break_minutes} onChange={(e) => set('break_minutes', e.target.value)} />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="lbl">Total research hours (auto)</span>
                <span className="font-display text-xl font-bold">{hours !== null ? `${hours} h` : '—'}</span>
              </div>
            </Section>

            <Section n={2} title={SECTION_TITLES[1]} done={states[1].done}>
              <TextAreaField label="Activities completed" rows={3} value={draft.work_done} onChange={(e) => set('work_done', e.target.value)} />
              <div className="grid gap-3 md:grid-cols-2">
                <TextAreaField label="Objectives" rows={2} value={draft.objectives} onChange={(e) => set('objectives', e.target.value)} />
                <TextAreaField label="Outcomes" rows={2} value={draft.outcomes} onChange={(e) => set('outcomes', e.target.value)} />
              </div>
            </Section>

            <Section n={3} title={SECTION_TITLES[2]} done={states[2].done}>
              <Checkbox label="No configuration change today" checked={draft.no_config_change} onChange={(v) => set('no_config_change', v)} />
              {!draft.no_config_change && (
                <LinkPicker label="Linked configuration changes" options={options.configs} value={draft.configs} onChange={(v) => set('configs', v)} newHref="/config?new=1" newLabel="+ New config change" />
              )}
            </Section>

            <Section n={4} title={SECTION_TITLES[3]} done={states[3].done}>
              <LinkPicker label="Packet captures created or analysed" options={options.captures} value={draft.captures} onChange={(v) => set('captures', v)} newHref="/captures?new=1" newLabel="+ New capture" />
            </Section>

            <Section n={5} title={SECTION_TITLES[4]} done={states[4].done}>
              <LinkPicker label="Related attack runs" options={options.runs} value={draft.runs} onChange={(v) => set('runs', v)} newHref="/runs?new=1" newLabel="+ New attack run" />
            </Section>

            <Section n={6} title={SECTION_TITLES[5]} done={states[5].done}>
              <TextAreaField label="Observed effects on devices, sensors, traffic and performance" rows={3} value={draft.impact} onChange={(e) => set('impact', e.target.value)} />
              {(impacts.data ?? []).length > 0 && (
                <div className="rounded-xl border border-line bg-panel p-3 text-sm">
                  <div className="lbl mb-1.5">Impact measurements recorded for linked runs</div>
                  <ul className="flex flex-col gap-1">
                    {impacts.data!.map((m) => (
                      <li key={m.id}>
                        {lk.metricByKey.get(m.metric_key)?.label ?? m.metric_key} · {lk.deviceName(m.device_id)} ·{' '}
                        {m.availability === 'measured' ? <span className="font-mono">{m.value} {m.unit}</span> : <StatusBadge value={m.availability} />}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Section>

            <Section n={7} title={SECTION_TITLES[6]} done={states[6].done}>
              <TextAreaField label="Problems encountered" rows={2} value={draft.problems_text} onChange={(e) => set('problems_text', e.target.value)} />
              <LinkPicker label="Tracked problems (status shown)" options={options.problems} value={draft.problems} onChange={(v) => set('problems', v)} newHref="/problems?new=1" newLabel="+ Track as a problem" />
            </Section>

            <Section n={8} title={SECTION_TITLES[7]} done={states[7].done}>
              <TextAreaField label="Decisions taken and their rationale" rows={2} value={draft.decisions_text} onChange={(e) => set('decisions_text', e.target.value)} />
              <LinkPicker label="Decision register entries" options={options.decisions} value={draft.decisions} onChange={(v) => set('decisions', v)} newHref="/decisions?new=1" newLabel="+ Add to decision register" />
            </Section>

            <Section n={9} title={SECTION_TITLES[8]} done={states[8].done}>
              <TextAreaField label="Planned activities and pending work" rows={2} value={draft.next_step} onChange={(e) => set('next_step', e.target.value)} />
            </Section>
          </fieldset>
        </form>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
          <section className="card flex flex-col gap-3 p-4">
            <div className="flex items-center">
              <h2 className="flex-1 font-display text-base font-semibold">Completeness</h2>
              <span className="font-mono text-sm text-accent">
                {doneCount}/9
              </span>
            </div>
            <div className="grid grid-cols-9 gap-1" aria-hidden="true">
              {states.map((s, i) => (
                <div key={i} className={`h-1.5 rounded ${s.done ? 'bg-accent' : 'bg-amber'}`} />
              ))}
            </div>
            <ul className="flex flex-col gap-1 text-[13px] text-ink-3">
              {states.map((s, i) =>
                s.done ? null : (
                  <li key={i}>
                    Section {String(i + 1).padStart(2, '0')}: {s.hint}
                  </li>
                ),
              )}
            </ul>
          </section>

          <section className="card flex flex-col gap-2 p-4 text-sm">
            <h2 className="flex items-center gap-2 font-display text-base font-semibold">
              <Icon name="problem" size={16} className="text-amber" /> Method checks
            </h2>
            {runChecks.length === 0 && <p className="text-muted">No attack runs linked.</p>}
            {runChecks.map(({ rid, r, n }) =>
              r ? (
                <div key={rid} className="flex flex-col gap-0.5">
                  <Link to={`/runs/${rid}`} className="font-medium no-underline">
                    {r.code}
                  </Link>
                  <span className={n >= 2 ? 'text-accent' : 'text-amber'}>
                    {n >= 2 ? '✓' : '!'} {n} source node{n === 1 ? '' : 's'}
                  </span>
                  <span className={r.benign_background === 'running' ? 'text-accent' : 'text-amber'}>
                    {r.benign_background === 'running' ? '✓ Benign traffic running' : '! Benign traffic not recorded as running'}
                  </span>
                  <span className={r.isolation_confirmed ? 'text-accent' : 'text-coral'}>{r.isolation_confirmed ? '✓ Internet isolated' : '✗ Isolation not confirmed'}</span>
                </div>
              ) : null,
            )}
            <LinkButton to="/validation" size="sm" className="mt-1 self-start">
              Full validation
            </LinkButton>
          </section>

          {report && (
            <section className="card flex flex-col gap-2 p-4 text-[13px]">
              <h2 className="font-display text-base font-semibold">History</h2>
              <div className="font-mono text-xs text-muted">
                <div>created · {lk.memberName(report.created_by)} · {formatDateTime(report.created_at, lk.tz)}</div>
                <div>edited · {lk.memberName(report.updated_by)} · {formatDateTime(report.updated_at, lk.tz)}</div>
                {report.submitted_at && <div>submitted · {lk.memberName(report.submitted_by)} · {formatDateTime(report.submitted_at, lk.tz)}</div>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setShowHistory(true)}>
                  Full history
                </Button>
                {!deleted && (
                  <Button size="sm" variant="danger" onClick={() => setTrashing(true)}>
                    Move to Trash
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted">One shared team report per day — any of the three members can edit or submit it.</p>
            </section>
          )}
        </aside>
      </div>

      {report && (
        <Dialog open={showHistory} onClose={() => setShowHistory(false)} title={`History · ${report.code}`} wide>
          <RecordHistory table="daily_reports" id={report.id} lk={lk as Lookups} />
        </Dialog>
      )}
      {report && (
        <ConfirmDialog
          open={trashing}
          title={`Move ${report.code} to Trash?`}
          message="It can be restored from Trash. While it is in Trash, a new team report can be created for this date."
          confirmLabel="Move to Trash"
          danger
          reason="optional"
          onClose={() => setTrashing(false)}
          onConfirm={async (reason) => {
            await softDelete('daily_reports', report.id, reason);
            setSaved(JSON.stringify(draft));
            await refresh();
            navigate('/reports');
          }}
        />
      )}
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        message="Your changes to this report have not been saved."
        confirmLabel="Leave"
        danger
        onClose={() => {
          if (!leaving.current) blocker.reset?.();
          leaving.current = false;
        }}
        onConfirm={() => {
          leaving.current = true;
          blocker.proceed?.();
        }}
      />
    </div>
  );
}
