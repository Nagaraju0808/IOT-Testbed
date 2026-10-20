/**
 * SHA-256 of a file's ACTUAL contents, computed locally in the browser.
 * The file is read in slices and never uploaded anywhere, so multi-GB
 * PCAPNG files on the research SSD can be hashed without leaving the
 * machine. Equivalent to `sha256sum <file>`.
 */
import { createSHA256 } from 'hash-wasm';

export const CHUNK_SIZE = 8 * 1024 * 1024;

export interface HashProgress {
  bytesRead: number;
  totalBytes: number;
}

export async function sha256OfBlob(
  blob: Blob,
  onProgress?: (p: HashProgress) => void,
  signal?: AbortSignal,
): Promise<string> {
  const hasher = await createSHA256();
  hasher.init();
  let offset = 0;
  while (offset < blob.size) {
    if (signal?.aborted) throw new DOMException('Checksum cancelled', 'AbortError');
    const end = Math.min(offset + CHUNK_SIZE, blob.size);
    const buf = new Uint8Array(await blob.slice(offset, end).arrayBuffer());
    hasher.update(buf);
    offset = end;
    onProgress?.({ bytesRead: offset, totalBytes: blob.size });
  }
  return hasher.digest('hex');
}

export const SHA256_RE = /^[0-9a-f]{64}$/;

/** Accept a pasted `sha256sum` line ("<hash>  <file>") or a bare hash. */
export function parseSha256Input(text: string): { hash: string | null; filename: string | null } {
  const m = /^\s*\\?([0-9a-fA-F]{64})(?:\s+\*?(.+?))?\s*$/.exec(text);
  if (!m) return { hash: null, filename: null };
  return { hash: m[1].toLowerCase(), filename: m[2] ?? null };
}

export function shortHash(hash: string | null | undefined): string {
  if (!hash) return '—';
  return `${hash.slice(0, 4)}…${hash.slice(-4)}`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}
