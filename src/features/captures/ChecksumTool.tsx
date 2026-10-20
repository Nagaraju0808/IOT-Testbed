import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { TextAreaField } from '@/components/ui/Field';
import { Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRefreshAll } from '@/hooks/useData';
import { saveRecord } from '@/services/api';
import type { Capture } from '@/types/db';
import { formatBytes, sha256OfBlob } from '@/utils/sha256';

/**
 * Verify (or compute) a capture's SHA-256 from the actual file on the SSD.
 * The file is hashed locally in the browser and never uploaded.
 *  - no stored checksum  -> store it as "verified"
 *  - stored checksum     -> compare: match = "verified", differ = "mismatch"
 */
export function ChecksumTool({ capture }: { capture: Capture }) {
  const toast = useToast();
  const refresh = useRefreshAll();
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ hash: string; file: File } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const pick = async (file: File) => {
    setError(null);
    setResult(null);
    abort.current = new AbortController();
    setProgress(0);
    try {
      const hash = await sha256OfBlob(file, (p) => setProgress(p.bytesRead / p.totalBytes), abort.current.signal);
      setResult({ hash, file });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message);
    } finally {
      setProgress(null);
      if (input.current) input.current.value = '';
    }
  };

  const matches = result && capture.sha256 ? result.hash === capture.sha256 : null;
  const nameDiffers = result && result.file.name !== capture.filename && result.file.name !== capture.original_filename;
  const needsReason = Boolean(result && capture.sha256 && !matches);

  const save = async () => {
    if (!result) return;
    if (needsReason && !reason.trim()) {
      setError('Explain the mismatch before saving (e.g. “file was re-exported”, or “SSD copy corrupted”).');
      return;
    }
    setSaving(true);
    try {
      const values: Record<string, unknown> = {
        file_size_bytes: result.file.size,
        file_presence: 'verified',
        checksum_method: `Computed in browser from file contents (hash-wasm) · file: ${result.file.name}`,
      };
      if (!capture.sha256) {
        values.sha256 = result.hash;
        values.checksum_status = 'verified';
      } else if (matches) {
        values.checksum_status = 'verified';
      } else {
        // keep the original value; record the mismatch with a reason
        values.checksum_status = 'mismatch';
        values.change_reason = reason.trim();
      }
      await saveRecord('captures', capture.id, values);
      await refresh();
      toast.success(matches === false ? 'Mismatch recorded' : 'Checksum verified from file contents');
      setResult(null);
      setReason('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
      <div>
        <div className="font-semibold">Verify checksum from the actual file</div>
        <p className="mt-0.5 text-sm text-muted">
          Choose the capture file on the research SSD. It is read and hashed locally in this browser — nothing is uploaded.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" className="sr-only" id={`sum-${capture.id}`} onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
        <label htmlFor={`sum-${capture.id}`} className="inline-flex h-[42px] cursor-pointer items-center rounded-xl border border-line-strong px-4 text-sm font-semibold text-ink-2 hover:bg-hover">
          Choose file…
        </label>
        {progress !== null && (
          <>
            <span className="font-mono text-sm text-ink-2" role="status">
              Hashing… {Math.round(progress * 100)}%
            </span>
            <Button size="sm" onClick={() => abort.current?.abort()}>
              Cancel
            </Button>
          </>
        )}
      </div>

      {result && (
        <div className="flex flex-col gap-3">
          <div className="break-all font-mono text-[13px]">{result.hash}</div>
          <div className="text-xs text-muted">
            {result.file.name} · {formatBytes(result.file.size)}
          </div>
          {nameDiffers && (
            <Notice tone="warning">The chosen file's name differs from this record's filename. Make sure it is the right file.</Notice>
          )}
          {capture.sha256 ? (
            matches ? (
              <Notice tone="success">Matches the stored checksum.</Notice>
            ) : (
              <>
                <Notice tone="error" title="Does not match the stored checksum">
                  The stored value is kept. Saving records the mismatch and your explanation in the history.
                </Notice>
                <TextAreaField label="Explanation (required)" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
              </>
            )
          ) : (
            <Notice tone="info">No checksum stored yet. Saving stores this value as verified.</Notice>
          )}
          <div>
            <Button variant="primary" onClick={save} loading={saving}>
              {matches === false ? 'Record mismatch' : 'Save verification'}
            </Button>
          </div>
        </div>
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
