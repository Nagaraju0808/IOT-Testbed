/**
 * CSV downloads. Data comes from queries made with the signed-in user's
 * session (so RLS applies) and every download is recorded in the audit log.
 */
import { columnsFromRows, toCsv, type CsvColumn } from '@/utils/csv';
import { logEvent } from './api';

export function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function stamp(d = new Date()): string {
  return d.toISOString().slice(0, 16).replace(/[:T]/g, '-');
}

export async function exportCsv<T>(name: string, table: string, rows: T[], columns?: CsvColumn<T>[], extra: Record<string, unknown> = {}) {
  const cols = columns ?? (columnsFromRows(rows as Record<string, unknown>[]) as unknown as CsvColumn<T>[]);
  const csv = toCsv(rows, cols);
  await logEvent('export', table, { format: 'csv', rows: rows.length, file: `${name}.csv`, ...extra });
  downloadFile(`${name}_${stamp()}.csv`, csv, 'text/csv');
}
