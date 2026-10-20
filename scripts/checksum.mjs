#!/usr/bin/env node
/**
 * Local SHA-256 utility for capture files on the research SSD.
 * Reads the ACTUAL file contents as a stream (works for multi-GB PCAPNG).
 * Output matches `sha256sum`, plus size and a JSON line for records.
 *
 *   node scripts/checksum.mjs /media/ssd/captures/2026-10-20_ATK_SYN_med_run03.pcapng [more files]
 *
 * Pasting this value into the app stores it as "recorded". To mark it
 * "verified", use "Verify checksum from the actual file" on the capture page.
 */
import { createHash } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';

export function sha256File(path) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(path).on('data', (d) => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

const files = process.argv.slice(2);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!files.length) {
    console.error('Usage: node scripts/checksum.mjs <file> [file...]');
    process.exit(1);
  }
  for (const f of files) {
    try {
      const size = statSync(f).size;
      const sha = await sha256File(f);
      console.log(`${sha}  ${basename(f)}`);
      console.log(JSON.stringify({ filename: basename(f), sha256: sha, file_size_bytes: size, computed_at: new Date().toISOString() }));
    } catch (e) {
      console.error(`${f}: ${e.message}`);
      process.exitCode = 1;
    }
  }
}
