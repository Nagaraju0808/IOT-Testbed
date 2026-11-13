/**
 * Captures: one row per hourly capture file, with the values of
 * correction_summary.csv (timestamp correction per file). Uploading the CSV
 * creates the missing captures and updates the rest, in one transaction.
 */
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Dialog } from '@/components/ui/Dialog';
import { SelectField } from '@/components/ui/Field';
import { Mono, PageHeader } from '@/components/ui/Layout';
import { EmptyState, ErrorState, LoadingBlock, Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRefreshAll, useRows } from '@/hooks/useData';
import { useLookups } from '@/hooks/useLookups';
import { importCorrectionSummary } from '@/services/api';
import { exportCsv } from '@/services/exports';
import type { Capture } from '@/types/db';
import { parseCsv } from '@/utils/csv';
import { formatDateTime, localInputToIso } from '@/utils/time';

export const SUMMARY_COLUMNS = [
  'file', 'duration_min', 'packets', 'exchanges_used', 'exchanges_per_min', 'max_gap_s', 'offset_min_ms', 'offset_max_ms',
  'drift_ppm', 'residual_median_ms', 'residual_max_ms', 'status', 'warnings',
] as const;

/**
 * Local start time written in a capture file name, e.g. dumpcap's
 * "ben_00003_20261116100000.pcapng" or "2026-11-16_10-00-00.pcapng".
 * Returns YYYY-MM-DDTHH:MM:SS or null.
 */
export function startFromFilename(name: string): string | null {
  let m = /(20\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(name);
  if (!m) m = /(20\d{2})-(\d{2})-(\d{2})[_T ](\d{2})[-:.]?(\d{2})(?:[-:.]?(\d{2}))?/.exec(name);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || +h > 23 || +mi > 59 || +(s ?? 0) > 59) return null;
  return `${y}-${mo}-${d}T${h}:${mi}:${s ?? '00'}`;
}

export interface ParsedSummary {
  rows: Record<string, unknown>[];
  problems: string[];
}

/** Parse correction_summary.csv into rows for import_correction_summary (pure, unit-tested). */
export function parseCorrectionSummary(text: string, tz: string): ParsedSummary {
  const table = parseCsv(text).filter((r) => r.some((c) => c.trim() !== ''));
  if (!table.length) return { rows: [], problems: ['The file is empty.'] };
  const header = table[0].map((h) => h.trim().toLowerCase());
  const missing = SUMMARY_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) return { rows: [], problems: [`Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}`] };
  const rows: Record<string, unknown>[] = [];
  const problems: string[] = [];
  table.slice(1).forEach((cells, i) => {
    const v = Object.fromEntries(header.map((h, j) => [h, (cells[j] ?? '').trim()]));
    const filename = String(v.file).split(/[\\/]/).pop() ?? '';
    if (!/^[A-Za-z0-9._-]{5,200}$/.test(filename)) {
      problems.push(`Line ${i + 2}: "${v.file}" is not a valid file name (letters, digits, . _ - only).`);
      return;
    }
    for (const k of SUMMARY_COLUMNS.slice(1, 11)) {
      if (v[k] !== '' && !Number.isFinite(Number(v[k]))) {
        problems.push(`Line ${i + 2}: ${k} "${v[k]}" is not a number.`);
        return;
      }
    }
    const local = startFromFilename(filename);
    const started = local ? localInputToIso(local, tz) : null;
    const minutes = v.duration_min !== '' ? Number(v.duration_min) : 60;
    const stopped = started ? new Date(Date.parse(started) + Math.max(minutes, 1 / 60) * 60000).toISOString() : null;
    const { file: _file, ...values } = v;
    rows.push({ ...values, filename, started_at: started, stopped_at: stopped });
  });
  return { rows, problems };
}

function statusTone(s: string | null): 'accent' | 'amber' | 'danger' | 'neutral' {
  if (s === 'PASS') return 'accent';
  if (s === 'WARN') return 'amber';
  if (s === 'FAIL' || s === 'ERROR') return 'danger';
  return 'neutral';
}

const num = (v: number | null, digits?: number) => (v == null ? '' : digits === undefined ? String(v) : Number(v).toFixed(digits));

function UploadDialog({ open, onClose, existing }: { open: boolean; onClose: () => void; existing: Set<string> }) {
  const lk = useLookups();
  const toast = useToast();
  const refresh = useRefreshAll();
  const [parsed, setParsed] = useState<ParsedSummary | null>(null);
  const [fileName, setFileName] = useState('');
  const [phase, setPhase] = useState('A');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setParsed(null);
    setFileName('');
    setError(null);
    onClose();
  };

  const read = async (f: File | undefined) => {
    setError(null);
    if (!f) return;
    if (f.size > 5_000_000) return setError('That file is larger than 5 MB; correction_summary.csv should be a few KB.');
    setFileName(f.name);
    setParsed(parseCorrectionSummary(await f.text(), lk.tz));
  };

  const rows = parsed?.rows ?? [];
  const newOnes = rows.filter((r) => !existing.has(String(r.filename).toLowerCase()));
  const noTime = newOnes.filter((r) => !r.started_at);
  const counts = rows.reduce<Record<string, number>>((c, r) => ({ ...c, [String(r.status || '?').toUpperCase()]: (c[String(r.status || '?').toUpperCase()] ?? 0) + 1 }), {});

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await importCorrectionSummary(rows, phase);
      toast.success(`${r.created} capture${r.created === 1 ? '' : 's'} added, ${r.updated} updated`);
      await refresh();
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Upload correction_summary.csv"
      wide
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={submit} loading={busy} disabled={!rows.length || noTime.length > 0 || Boolean(parsed?.problems.length)}>
            Import {rows.length || ''} file{rows.length === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-ink-3">
          Columns: <span className="font-mono text-[12px]">{SUMMARY_COLUMNS.join(', ')}</span>. One capture per file: existing captures (same file name) get the new values, new
          files are added as benign captures, with the start time read from the file name (IST) and the duration from duration_min.
        </p>
        <label className="flex flex-col gap-1.5">
          <span className="lbl">CSV file</span>
          <input type="file" accept=".csv,text/csv" className="text-sm text-ink-2 file:mr-3 file:rounded-full file:border-0 file:bg-hover file:px-3 file:py-1.5 file:text-ink" onChange={(e) => read(e.target.files?.[0])} />
        </label>
        <SelectField
          label="Phase for new captures"
          options={[
            { value: 'A', label: 'Phase A · College benign' },
            { value: 'B', label: 'Phase B · Broadband' },
          ]}
          value={phase}
          onChange={(e) => setPhase(e.target.value)}
          wrapClass="sm:w-72"
        />
        {parsed && (
          <div className="flex flex-col gap-2 rounded-md bg-hover p-3">
            <p>
              <b>{fileName}</b>: {rows.length} file{rows.length === 1 ? '' : 's'} · {newOnes.length} new · {rows.length - newOnes.length} already in the list
            </p>
            <p className="flex flex-wrap gap-2">
              {Object.entries(counts).map(([s, n]) => (
                <Badge key={s} tone={statusTone(s)}>
                  {s} {n}
                </Badge>
              ))}
            </p>
          </div>
        )}
        {parsed?.problems.length ? (
          <Notice tone="error" title="Fix the file first">
            <ul className="list-disc pl-5">
              {parsed.problems.slice(0, 8).map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </Notice>
        ) : null}
        {noTime.length > 0 && (
          <Notice tone="error" title="Start time not found">
            No date and time in the name of {noTime.map((r) => String(r.filename)).slice(0, 4).join(', ')}
            {noTime.length > 4 ? ` and ${noTime.length - 4} more` : ''}. Name files like ben_00001_20261116090000.pcapng (dumpcap) or add the captures first.
          </Notice>
        )}
        {error && <Notice tone="error" title="Not imported">{error}</Notice>}
      </div>
    </Dialog>
  );
}

export function CapturesPage() {
  const lk = useLookups();
  const toast = useToast();
  const q = useRows<Capture>('captures', { orderBy: 'started_at', ascending: false });
  const [uploading, setUploading] = useState(false);
  const rows = q.data ?? [];
  const existing = useMemo(() => new Set(rows.map((r) => r.filename.toLowerCase())), [rows]);
  const counts = rows.reduce<Record<string, number>>((c, r) => (r.correction_status ? { ...c, [r.correction_status]: (c[r.correction_status] ?? 0) + 1 } : c), {});

  const columns: Column<Capture>[] = [
    { key: 'code', header: 'Code', render: (r) => <Mono className="text-muted">{r.code}</Mono>, sortValue: (r) => r.code, hideOnMobile: true },
    {
      key: 'file',
      header: 'File',
      primary: true,
      render: (r) => (
        <span className="flex flex-col">
          <Mono className="break-all">{r.filename}</Mono>
          <span className="text-xs text-muted">{formatDateTime(r.started_at, lk.tz)}</span>
        </span>
      ),
      sortValue: (r) => r.started_at,
    },
    { key: 'status', header: 'Status', render: (r) => (r.correction_status ? <Badge tone={statusTone(r.correction_status)}>{r.correction_status}</Badge> : <span className="text-muted">not corrected</span>), sortValue: (r) => r.correction_status ?? '' },
    { key: 'dur', header: 'Min', className: 'text-right', render: (r) => <Mono>{num(r.corr_duration_min, 1)}</Mono>, hideOnMobile: true },
    { key: 'pk', header: 'Packets', className: 'text-right', render: (r) => <Mono>{r.corr_packets?.toLocaleString('en-IN') ?? ''}</Mono>, sortValue: (r) => r.corr_packets },
    { key: 'ex', header: 'Exch. /min', className: 'text-right', render: (r) => <Mono>{num(r.exchanges_per_min, 2)}</Mono>, hideOnMobile: true },
    { key: 'gap', header: 'Max gap s', className: 'text-right', render: (r) => <Mono>{num(r.max_gap_s, 1)}</Mono>, sortValue: (r) => r.max_gap_s },
    { key: 'off', header: 'Offset ms (min / max)', className: 'text-right', render: (r) => <Mono>{r.offset_min_ms == null ? '' : `${num(r.offset_min_ms, 1)} / ${num(r.offset_max_ms, 1)}`}</Mono>, hideOnMobile: true },
    { key: 'drift', header: 'Drift ppm', className: 'text-right', render: (r) => <Mono>{num(r.drift_ppm, 2)}</Mono>, hideOnMobile: true },
    { key: 'res', header: 'Residual ms (med / max)', className: 'text-right', render: (r) => <Mono>{r.residual_median_ms == null ? '' : `${num(r.residual_median_ms, 2)} / ${num(r.residual_max_ms, 2)}`}</Mono>, hideOnMobile: true },
    { key: 'warn', header: 'Warnings', render: (r) => <span className="line-clamp-2 text-ink-3">{r.correction_warnings ?? ''}</span>, hideOnMobile: true },
  ];

  const download = async () => {
    try {
      await exportCsv('captures', 'captures', rows, [
        { header: 'code', value: (r) => r.code },
        { header: 'file', value: (r) => r.filename },
        { header: 'started_ist', value: (r) => formatDateTime(r.started_at, lk.tz, false) },
        { header: 'duration_min', value: (r) => r.corr_duration_min },
        { header: 'packets', value: (r) => r.corr_packets },
        { header: 'exchanges_used', value: (r) => r.exchanges_used },
        { header: 'exchanges_per_min', value: (r) => r.exchanges_per_min },
        { header: 'max_gap_s', value: (r) => r.max_gap_s },
        { header: 'offset_min_ms', value: (r) => r.offset_min_ms },
        { header: 'offset_max_ms', value: (r) => r.offset_max_ms },
        { header: 'drift_ppm', value: (r) => r.drift_ppm },
        { header: 'residual_median_ms', value: (r) => r.residual_median_ms },
        { header: 'residual_max_ms', value: (r) => r.residual_max_ms },
        { header: 'status', value: (r) => r.correction_status },
        { header: 'warnings', value: (r) => r.correction_warnings },
      ]);
      toast.success(`Downloaded ${rows.length} rows`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Captures"
        eyebrow="Hourly capture files and their timestamp correction"
        actions={
          <>
            <Button icon="export" onClick={download} disabled={!rows.length}>
              Export CSV
            </Button>
            <Button variant="primary" icon="file" onClick={() => setUploading(true)}>
              Upload correction_summary.csv
            </Button>
          </>
        }
      >
        Every morning: run correct_timestamps.py on yesterday's files, then upload its correction_summary.csv here.
      </PageHeader>

      <section className="card p-2 md:p-3" aria-label="Captures">
        {q.isLoading || lk.isLoading ? (
          <LoadingBlock />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <>
            <p className="flex flex-wrap items-center gap-2 px-2 pb-2 pt-1 text-xs text-muted">
              {rows.length} file{rows.length === 1 ? '' : 's'}
              {Object.entries(counts).map(([s, n]) => (
                <Badge key={s} tone={statusTone(s)}>
                  {s} {n}
                </Badge>
              ))}
            </p>
            <DataTable
              caption="Captures"
              rows={rows}
              columns={columns}
              rowKey={(r) => r.id}
              empty={
                <EmptyState icon="capture" title="No captures yet" action={<Button variant="primary" onClick={() => setUploading(true)}>Upload correction_summary.csv</Button>}>
                  Upload the correction summary to add the hourly files.
                </EmptyState>
              }
            />
          </>
        )}
      </section>

      <UploadDialog open={uploading} onClose={() => setUploading(false)} existing={existing} />
    </div>
  );
}
