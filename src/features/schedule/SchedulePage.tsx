import { useState } from 'react';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Checkbox, SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { Card, PageHeader, Progress } from '@/components/ui/Layout';
import { EmptyState, ErrorState, LoadingBlock, Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRefreshAll, useRows } from '@/hooks/useData';
import { useLookups, type Lookups } from '@/hooks/useLookups';
import { insertRows, saveRecord, softDelete } from '@/services/api';
import { exportCsv } from '@/services/exports';
import type { ChecklistItem, Milestone } from '@/types/db';
import { formatDate, todayInTz } from '@/utils/time';
import { checklistProgress, currentWeek, scheduleStats } from './progress';

const STATUSES = [
  { value: 'not_started', label: 'Not started' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'completed', label: 'Completed' },
];

function MilestoneForm({ lk, original, onDone }: { lk: Lookups; original: Milestone; onDone: () => void }) {
  const toast = useToast();
  const refresh = useRefreshAll();
  const [m, setM] = useState<Milestone>({ ...original, checklist: [...original.checklist] });
  const [newItem, setNewItem] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const useChecklist = m.checklist.length > 0;
  const progress = useChecklist ? checklistProgress(m) : m.progress;
  const set = <K extends keyof Milestone>(k: K, v: Milestone[K]) => setM((p) => ({ ...p, [k]: v }));

  const save = async () => {
    setError(null);
    if (!m.title.trim()) return setError('Title is required.');
    if (m.status === 'completed' && progress !== 100) return setError('Completed milestones need 100% progress (tick every checklist item).');
    if (m.start_date && m.due_date && m.due_date < m.start_date) return setError('Due date cannot be before the start date.');
    setSaving(true);
    try {
      await saveRecord('milestones', m.id, {
        week_number: m.week_number,
        title: m.title,
        planned_activities: m.planned_activities,
        start_date: m.start_date || null,
        due_date: m.due_date || null,
        responsible_id: m.responsible_id || null,
        checklist: m.checklist,
        progress,
        status: m.status,
        dependencies: m.dependencies,
        risks: m.risks,
        notes: m.notes,
        completion_evidence: m.completion_evidence,
        is_placeholder: m.is_placeholder,
      });
      await refresh();
      toast.success(`${m.code} saved`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {m.is_placeholder && <Notice tone="warning">This is an editable placeholder. Replace it with the team's agreed milestone, then untick “placeholder”.</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Week" options={Array.from({ length: 8 }, (_, i) => ({ value: String(i + 1), label: `Week ${i + 1}` }))} value={String(m.week_number)} onChange={(e) => set('week_number', Number(e.target.value))} />
        <SelectField label="Status" options={STATUSES} value={m.status} onChange={(e) => set('status', e.target.value as Milestone['status'])} />
        <TextField wrapClass="sm:col-span-2" label="Milestone title" required value={m.title} onChange={(e) => set('title', e.target.value)} />
        <TextAreaField wrapClass="sm:col-span-2" label="Planned activities" value={m.planned_activities} onChange={(e) => set('planned_activities', e.target.value)} />
        <TextField label="Start date" type="date" value={m.start_date ?? ''} onChange={(e) => set('start_date', e.target.value || null)} />
        <TextField label="Due date" type="date" value={m.due_date ?? ''} onChange={(e) => set('due_date', e.target.value || null)} />
        <SelectField label="Responsible member" placeholder="— unassigned —" options={lk.members.map((x) => ({ value: x.user_id, label: x.display_name }))} value={m.responsible_id ?? ''} onChange={(e) => set('responsible_id', e.target.value || null)} />
        <TextField
          label="Progress %"
          type="number"
          min={0}
          max={100}
          value={String(progress)}
          disabled={useChecklist}
          help={useChecklist ? 'Calculated from the checklist.' : 'Add checklist items to calculate it automatically.'}
          onChange={(e) => set('progress', Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
        />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="lbl mb-1">Completion checklist</legend>
        {m.checklist.map((c, i) => (
          <div key={i} className="flex items-center gap-2">
            <Checkbox label={c.text} checked={c.done} onChange={(v) => set('checklist', m.checklist.map((x, j) => (j === i ? { ...x, done: v } : x)))} />
            <button type="button" className="ml-auto text-xs text-muted hover:text-coral" onClick={() => set('checklist', m.checklist.filter((_, j) => j !== i))}>
              Remove
            </button>
          </div>
        ))}
        <div className="flex gap-2">
          <input className="inp" aria-label="New checklist item" placeholder="Add a checklist item" value={newItem} onChange={(e) => setNewItem(e.target.value)} />
          <Button
            onClick={() => {
              if (!newItem.trim()) return;
              set('checklist', [...m.checklist, { text: newItem.trim(), done: false } as ChecklistItem]);
              setNewItem('');
            }}
          >
            Add
          </Button>
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextAreaField label="Dependencies" rows={2} value={m.dependencies} onChange={(e) => set('dependencies', e.target.value)} />
        <TextAreaField label="Risks" rows={2} value={m.risks} onChange={(e) => set('risks', e.target.value)} />
        <TextAreaField label="Completion evidence" rows={2} value={m.completion_evidence} onChange={(e) => set('completion_evidence', e.target.value)} />
        <TextAreaField label="Notes" rows={2} value={m.notes} onChange={(e) => set('notes', e.target.value)} />
      </div>
      <Checkbox label="This is still a placeholder (not the agreed plan)" checked={m.is_placeholder} onChange={(v) => set('is_placeholder', v)} />
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <Button
          variant="danger"
          onClick={async () => {
            await softDelete('milestones', m.id, 'Removed from schedule');
            await refresh();
            onDone();
          }}
        >
          Move to Trash
        </Button>
        <Button onClick={onDone}>Cancel</Button>
        <Button variant="primary" onClick={save} loading={saving}>
          Save
        </Button>
      </div>
    </div>
  );
}

export function SchedulePage() {
  const lk = useLookups();
  const toast = useToast();
  const refresh = useRefreshAll();
  const q = useRows<Milestone>('milestones', { orderBy: 'week_number', ascending: true });
  const [editing, setEditing] = useState<Milestone | null>(null);
  const [busy, setBusy] = useState(false);
  const today = todayInTz(lk.tz);

  if (q.isLoading || lk.isLoading) return <LoadingBlock />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const ms = q.data ?? [];
  const stats = scheduleStats(ms, today);
  const week = currentWeek(lk.settings.scheduleStart, today);

  const createPlaceholders = async () => {
    setBusy(true);
    try {
      await insertRows(
        'milestones',
        Array.from({ length: 8 }, (_, i) => ({
          week_number: i + 1,
          title: `[Placeholder] Week ${i + 1} milestone — edit me`,
          planned_activities: 'To be agreed by the team.',
          is_placeholder: true,
        })),
      );
      await refresh();
      toast.success('Eight placeholder milestones created');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const addMilestone = async (weekNo: number) => {
    try {
      const [row] = await insertRows<Milestone>('milestones', [{ week_number: weekNo, title: `New week ${weekNo} milestone`, is_placeholder: true }]);
      await refresh();
      setEditing(row);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Eight-week research plan"
        title="Schedule"
        actions={
          <Button
            icon="export"
            disabled={!ms.length}
            onClick={async () => {
              try {
                await exportCsv('schedule_progress', 'milestones', ms, [
                  { header: 'week', value: (m) => m.week_number },
                  { header: 'code', value: (m) => m.code },
                  { header: 'title', value: (m) => m.title },
                  { header: 'status', value: (m) => m.status },
                  { header: 'progress_percent', value: (m) => m.progress },
                  { header: 'start_date', value: (m) => m.start_date },
                  { header: 'due_date', value: (m) => m.due_date },
                  { header: 'responsible', value: (m) => lk.memberName(m.responsible_id) },
                  { header: 'overdue', value: (m) => Boolean(m.status !== 'completed' && m.due_date && m.due_date < today) },
                  { header: 'placeholder', value: (m) => m.is_placeholder },
                  { header: 'completion_evidence', value: (m) => m.completion_evidence },
                ]);
              } catch (e) {
                toast.error((e as Error).message);
              }
            }}
          >
            Progress report (CSV)
          </Button>
        }
      >
        {lk.settings.scheduleStart ? `Plan started ${formatDate(lk.settings.scheduleStart)}.` : 'The plan start date is not set (Settings › schedule.start_date).'}{' '}
        Milestones and dates are only what the team enters — nothing is invented.
      </PageHeader>

      {ms.length === 0 ? (
        <Card>
          <EmptyState
            icon="schedule"
            title="No milestones yet"
            action={
              <Button variant="primary" onClick={createPlaceholders} loading={busy}>
                Create 8 editable placeholders
              </Button>
            }
          >
            The final eight-week schedule has not been supplied. Create clearly marked placeholders and edit them once the team agrees the plan.
          </EmptyState>
        </Card>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ['Overall progress', `${stats.overall}%`],
              ['Completed', `${stats.completed}/${stats.total}`],
              ['Overdue', String(stats.overdue.length)],
              ['Blocked', String(stats.blocked.length)],
            ].map(([l, v]) => (
              <div key={l} className="card p-4">
                <div className="text-[13px] font-semibold text-ink-3">{l}</div>
                <div className="mt-1 font-display text-2xl font-bold">{v}</div>
              </div>
            ))}
          </section>
          <Progress value={stats.overall} />
          {stats.placeholders > 0 && <Notice tone="warning">{stats.placeholders} milestone(s) are still placeholders.</Notice>}
          {(stats.overdue.length > 0 || stats.upcoming.length > 0) && (
            <div className="grid gap-4 md:grid-cols-2">
              <Card title="Overdue">
                {stats.overdue.length ? stats.overdue.map((m) => <p key={m.id} className="text-sm text-danger">{m.code} · {m.title} — due {formatDate(m.due_date)}</p>) : <p className="text-sm text-muted">Nothing overdue.</p>}
              </Card>
              <Card title="Due in the next 7 days">
                {stats.upcoming.length ? stats.upcoming.map((m) => <p key={m.id} className="text-sm">{m.code} · {m.title} — {formatDate(m.due_date)}</p>) : <p className="text-sm text-muted">Nothing due this week.</p>}
              </Card>
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {stats.weeks.map((w) => (
              <Card key={w.week} title={<span className={week === w.week ? 'text-amber' : ''}>Week {w.week}{week === w.week ? ' · now' : ''}</span>} actions={<Button size="sm" variant="subtle" icon="plus" onClick={() => addMilestone(w.week)} aria-label={`Add milestone to week ${w.week}`} />}>
                {ms.filter((m) => m.week_number === w.week).length === 0 && <p className="text-sm text-muted">No milestones.</p>}
                {ms
                  .filter((m) => m.week_number === w.week)
                  .map((m) => {
                    const overdue = m.status !== 'completed' && m.due_date && m.due_date < today;
                    return (
                      <button key={m.id} type="button" onClick={() => setEditing(m)} className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-3 text-left hover:bg-hover">
                        <span className="text-sm font-semibold">{m.title}</span>
                        <span className="flex flex-wrap gap-1.5">
                          <StatusBadge value={m.status} />
                          {m.is_placeholder && <StatusBadge value="draft" title="Placeholder" />}
                          {overdue && <StatusBadge value="failed" title="Overdue" />}
                        </span>
                        <Progress value={m.progress} tone={m.status === 'blocked' ? 'danger' : 'accent'} />
                        <span className="text-xs text-muted">
                          {m.progress}% · {m.due_date ? `due ${formatDate(m.due_date)}` : 'no due date'} · {m.responsible_id ? lk.memberName(m.responsible_id) : 'unassigned'}
                        </span>
                      </button>
                    );
                  })}
              </Card>
            ))}
          </div>
        </>
      )}

      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} title={editing ? `${editing.code} · Week ${editing.week_number}` : ''} wide>
        {editing && <MilestoneForm lk={lk} original={editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </div>
  );
}
