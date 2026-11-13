/**
 * Generic data access. Every call runs with the signed-in user's session,
 * so Supabase RLS decides what is visible. Nothing here uses a secret key.
 */
import { supabase } from '@/lib/supabase';
import { friendlyError } from './errors';
import { PREVIEW, previewGet, previewImportCaptures, previewList, previewSave, previewSetSetting } from '@/lib/preview';

export class ApiError extends Error {
  constructor(public original: unknown) {
    super(friendlyError(original));
  }
}

function check<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw new ApiError(res.error);
  return res.data as T;
}

export interface ListOptions {
  /** include records in Trash */
  includeDeleted?: boolean;
  /** only records in Trash */
  onlyDeleted?: boolean;
  orderBy?: string;
  ascending?: boolean;
  eq?: Record<string, string | number | boolean | null>;
  gte?: Record<string, string>;
  lte?: Record<string, string>;
  inList?: Record<string, string[]>;
  limit?: number;
  select?: string;
}

const PAGE = 1000;

/** Fetch all rows of a table (paged), filtered on the server. */
export async function listRows<T>(table: string, opts: ListOptions = {}): Promise<T[]> {
  if (PREVIEW) return previewList<T>(table, opts);
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase().from(table).select(opts.select ?? '*');
    if (opts.onlyDeleted) q = q.not('deleted_at', 'is', null);
    else if (!opts.includeDeleted) q = q.is('deleted_at', null);
    for (const [k, v] of Object.entries(opts.eq ?? {})) q = v === null ? q.is(k, null) : q.eq(k, v);
    for (const [k, v] of Object.entries(opts.gte ?? {})) q = q.gte(k, v);
    for (const [k, v] of Object.entries(opts.lte ?? {})) q = q.lte(k, v);
    for (const [k, v] of Object.entries(opts.inList ?? {})) q = q.in(k, v);
    if (opts.orderBy) q = q.order(opts.orderBy, { ascending: opts.ascending ?? false });
    const to = opts.limit ? Math.min(from + PAGE, opts.limit) - 1 : from + PAGE - 1;
    const data = check(await q.range(from, to)) as T[];
    rows.push(...data);
    if (data.length < PAGE || (opts.limit && rows.length >= opts.limit)) break;
  }
  return rows;
}

/** Tables without soft-delete columns (link/history/config tables). */
export async function listPlain<T>(table: string, opts: Omit<ListOptions, 'includeDeleted' | 'onlyDeleted'> = {}): Promise<T[]> {
  if (PREVIEW) return previewList<T>(table, opts, false);
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase().from(table).select(opts.select ?? '*');
    for (const [k, v] of Object.entries(opts.eq ?? {})) q = v === null ? q.is(k, null) : q.eq(k, v);
    for (const [k, v] of Object.entries(opts.gte ?? {})) q = q.gte(k, v);
    for (const [k, v] of Object.entries(opts.lte ?? {})) q = q.lte(k, v);
    for (const [k, v] of Object.entries(opts.inList ?? {})) q = q.in(k, v);
    if (opts.orderBy) q = q.order(opts.orderBy, { ascending: opts.ascending ?? false });
    const to = opts.limit ? Math.min(from + PAGE, opts.limit) - 1 : from + PAGE - 1;
    const data = check(await q.range(from, to)) as T[];
    rows.push(...data);
    if (data.length < PAGE || (opts.limit && rows.length >= opts.limit)) break;
  }
  return rows;
}

export async function getRow<T>(table: string, id: string): Promise<T | null> {
  if (PREVIEW) return previewGet<T>(table, id);
  return check(await supabase().from(table).select('*').eq('id', id).maybeSingle()) as T | null;
}

export interface LinkSpec {
  table: string;
  ids: string[];
}

/**
 * Insert (id = null) or update a record and replace its link rows in ONE
 * database transaction (see save_record in supabase/migrations).
 */
export async function saveRecord<T>(table: string, id: string | null, values: Record<string, unknown>, links: LinkSpec[] = []): Promise<T> {
  if (PREVIEW) return previewSave<T>(table, id, values);
  return check(await supabase().rpc('save_record', { p_table: table, p_id: id, p_values: values, p_links: links })) as T;
}

export async function updateRow<T>(table: string, match: Record<string, string>, values: Record<string, unknown>): Promise<T[]> {
  let q = supabase().from(table).update(values);
  for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
  return check(await q.select()) as T[];
}

/** Move to Trash (soft delete). */
export async function softDelete(table: string, id: string, reason: string): Promise<void> {
  if (PREVIEW) return void previewSave(table, id, { deleted_at: new Date().toISOString(), delete_reason: reason || null });
  check(await supabase().from(table).update({ deleted_at: new Date().toISOString(), delete_reason: reason || null }).eq('id', id).select('id'));
}

/** Restore from Trash. Fails (with a clear message) if it would duplicate a unique value. */
export async function restoreRow(table: string, id: string): Promise<void> {
  if (PREVIEW) return void previewSave(table, id, { deleted_at: null });
  check(await supabase().from(table).update({ deleted_at: null }).eq('id', id).select('id'));
}

export async function logEvent(action: 'export' | 'validation_run' | 'backup', table: string, details: Record<string, unknown>) {
  if (PREVIEW) return;
  check(await supabase().rpc('log_event', { p_action: action, p_table: table, p_details: details }));
}

export async function insertRows<T>(table: string, rows: Record<string, unknown>[]): Promise<T[]> {
  return check(await supabase().from(table).insert(rows).select()) as T[];
}

/** Change one app setting (value is stored as JSON). Audited by the database. */
export async function updateSetting(key: string, value: unknown): Promise<void> {
  if (PREVIEW) return void previewSetSetting(key, value);
  const rows = check(await supabase().from('app_settings').update({ value }).eq('key', key).select('key')) as unknown[];
  if (!rows.length) throw new ApiError(new Error(`Setting ${key} not found`));
}

/** Create or update one capture per file of correction_summary.csv, in one transaction. */
export async function importCorrectionSummary(rows: Record<string, unknown>[], phase: string): Promise<{ created: number; updated: number }> {
  if (PREVIEW) return previewImportCaptures(rows);
  return check(await supabase().rpc('import_correction_summary', { p_rows: rows, p_phase: phase })) as { created: number; updated: number };
}
