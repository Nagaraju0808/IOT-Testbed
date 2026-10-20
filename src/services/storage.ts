/**
 * Supporting documents in the PRIVATE "research-files" bucket.
 *  - Object names are generated here (<table>/<record id>/<uuid>.<ext>);
 *    the user's filename is only kept as metadata.
 *  - Files are opened through short-lived signed URLs, never public URLs.
 *  - PCAP/PCAPNG files are rejected: they stay on the research SSD.
 */
import { supabase } from '@/lib/supabase';
import { ApiError, insertRows } from './api';
import type { Attachment } from '@/types/db';

export const BUCKET = 'research-files';
export const MAX_BYTES = 10 * 1024 * 1024;

export const ALLOWED_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'text/csv': 'csv',
  'application/json': 'json',
};

const EXT_TYPES: Record<string, string> = { md: 'text/markdown', markdown: 'text/markdown', csv: 'text/csv', txt: 'text/plain', json: 'application/json' };

export function detectMime(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (/^(pcap|pcapng|cap)$/.test(ext)) return null;
  if (file.type && ALLOWED_TYPES[file.type]) return file.type;
  return EXT_TYPES[ext] ?? null;
}

export function validateUpload(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (/^(pcap|pcapng|cap)$/.test(ext)) return 'Packet captures must stay on the research SSD. Record their metadata in the Capture log.';
  if (!detectMime(file)) return 'Unsupported file type. Allowed: PNG, JPEG, WebP, GIF, PDF, TXT, Markdown, CSV, JSON.';
  if (file.size === 0) return 'The file is empty.';
  if (file.size > MAX_BYTES) return 'Files must be 10 MB or smaller.';
  return null;
}

export async function uploadAttachment(entityTable: string, entityId: string, file: File, description: string): Promise<Attachment> {
  const problem = validateUpload(file);
  if (problem) throw new Error(problem);
  const mime = detectMime(file)!;
  const path = `${entityTable}/${entityId}/${crypto.randomUUID()}.${ALLOWED_TYPES[mime]}`;
  const { error } = await supabase().storage.from(BUCKET).upload(path, file, { contentType: mime, upsert: false });
  if (error) throw new ApiError(error);
  const [row] = await insertRows<Attachment>('attachments', [
    {
      storage_path: path,
      original_name: file.name.slice(0, 200),
      mime_type: mime,
      size_bytes: file.size,
      entity_table: entityTable,
      entity_id: entityId,
      description: description || null,
    },
  ]);
  return row;
}

/** Signed URL valid for 5 minutes. */
export async function signedUrl(path: string): Promise<string> {
  const { data, error } = await supabase().storage.from(BUCKET).createSignedUrl(path, 300);
  if (error) throw new ApiError(error);
  return data.signedUrl;
}
