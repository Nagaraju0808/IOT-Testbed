import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { SelectField, TextField } from '@/components/ui/Field';
import { Card, FilterBar, Mono, PageHeader } from '@/components/ui/Layout';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRows } from '@/hooks/useData';
import { useLookups } from '@/hooks/useLookups';
import { exportCsv, exportJson } from '@/services/exports';
import type { DailyReport } from '@/types/db';
import { formatDate, formatTime, todayInTz } from '@/utils/time';

/** Members who created, last edited or submitted a report. */
export function contributors(r: DailyReport): string[] {
  return [...new Set([r.created_by, r.updated_by, r.submitted_by].filter((x): x is string => Boolean(x)))];
}

/**
 * Daily reports: ONE shared team report per date. Any of the three members
 * can start, edit or submit it.
 */
export function ReportsPage() {
  const lk = useLookups();
  const navigate = useNavigate();
  const toast = useToast();
  const q = useRows<DailyReport>('daily_reports', { orderBy: 'report_date' });
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [member, setMember] = useState('');
  const [status, setStatus] = useState('');
  const today = todayInTz(lk.tz);
  const todays = (q.data ?? []).find((r) => r.report_date === today);

  const rows = useMemo(
    () =>
      (q.data ?? []).filter(
        (r) => (!from || r.report_date >= from) && (!to || r.report_date <= to) && (!member || contributors(r).includes(member)) && (!status || r.status === status),
      ),
    [q.data, from, to, member, status],
  );

  const openFor = (date: string) => {
    const existing = (q.data ?? []).find((r) => r.report_date === date);
    navigate(existing ? `/reports/${existing.id}` : `/reports/new?date=${date}`);
  };

  const doExport = async (fmt: 'csv' | 'json') => {
    try {
      if (fmt === 'csv') await exportCsv('daily_reports', 'daily_reports', rows);
      else await exportJson('daily_reports', 'daily_reports', { exported_at: new Date().toISOString(), rows }, rows.length);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Nine sections · one shared team report per day"
        title="Daily research reports"
        actions={
          <>
            <Button icon="export" disabled={!rows.length} onClick={() => doExport('csv')}>
              CSV
            </Button>
            <Button icon="export" disabled={!rows.length} onClick={() => doExport('json')}>
              JSON
            </Button>
            <Button variant="primary" icon="plus" onClick={() => openFor(today)}>
              Today's report
            </Button>
          </>
        }
      >
        Any of the three team members can start, edit or submit the day's report. Who wrote and submitted it is kept in its history.
      </PageHeader>

      <Card title={`Today · ${formatDate(today)}`}>
        <button type="button" onClick={() => openFor(today)} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-3.5 text-left hover:bg-hover">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Team report</span>
            <span className="block text-xs text-muted">
              {todays
                ? todays.status === 'submitted'
                  ? `Submitted ${formatTime(todays.submitted_at, lk.tz)} by ${lk.memberName(todays.submitted_by)}`
                  : `Draft · last edited ${formatTime(todays.updated_at, lk.tz)} by ${lk.memberName(todays.updated_by)}`
                : 'Not started — anyone on the team can start it'}
            </span>
          </span>
          {todays && <span className="text-xs text-muted">{contributors(todays).map((id) => lk.memberName(id)).join(', ')}</span>}
          <StatusBadge value={todays ? todays.status : 'pending'} />
        </button>
      </Card>

      <FilterBar>
        <TextField wrapClass="sm:w-40" label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <TextField wrapClass="sm:w-40" label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <SelectField
          wrapClass="sm:w-48"
          label="Contributor"
          placeholder="Anyone"
          options={lk.members.map((m) => ({ value: m.user_id, label: m.display_name }))}
          value={member}
          onChange={(e) => setMember(e.target.value)}
        />
        <SelectField
          wrapClass="sm:w-40"
          label="Status"
          placeholder="All"
          options={[
            { value: 'draft', label: 'Draft' },
            { value: 'submitted', label: 'Submitted' },
          ]}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        />
      </FilterBar>

      <section className="card p-2 md:p-3">
        {q.isLoading || lk.isLoading ? (
          <LoadingBlock />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <DataTable
            caption="Daily reports"
            rows={rows}
            rowKey={(r) => r.id}
            onRowClick={(r) => navigate(`/reports/${r.id}`)}
            empty={<EmptyState icon="report" title={q.data?.length ? 'No reports match' : 'No reports yet'} />}
            columns={[
              { key: 'date', header: 'Date', primary: true, render: (r) => <span className="font-medium">{formatDate(r.report_date)}</span>, sortValue: (r) => r.report_date },
              { key: 'hours', header: 'Hours', render: (r) => <Mono>{r.total_hours ?? '—'}</Mono>, sortValue: (r) => r.total_hours },
              { key: 'work', header: 'Work done', render: (r) => <span className="line-clamp-1 text-ink-3">{r.work_done || '—'}</span>, hideOnMobile: true },
              { key: 'by', header: 'Contributors', render: (r) => contributors(r).map((id) => lk.memberName(id)).join(', ') },
              { key: 'sub', header: 'Submitted by', render: (r) => (r.submitted_by ? lk.memberName(r.submitted_by) : '—'), hideOnMobile: true },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge value={r.status} />, sortValue: (r) => r.status },
              { key: 'code', header: 'ID', render: (r) => <Mono className="text-muted">{r.code}</Mono>, hideOnMobile: true },
            ]}
          />
        )}
      </section>
    </div>
  );
}
