import { useRef, useState } from 'react';
import { useRows, useRefreshAll } from '@/hooks/useData';
import type { Lookups } from '@/hooks/useLookups';
import { restoreRow, softDelete } from '@/services/api';
import { signedUrl, uploadAttachment, validateUpload, MAX_BYTES } from '@/services/storage';
import type { Attachment } from '@/types/db';
import { formatBytes } from '@/utils/sha256';
import { formatDateTime } from '@/utils/time';
import { Button } from './ui/Button';
import { ConfirmDialog } from './ui/Dialog';
import { TextField } from './ui/Field';
import { Icon } from './ui/Icon';
import { EmptyState, ErrorState, LoadingBlock, Notice } from './ui/States';
import { useToast } from './ui/Toast';

export function AttachmentsPanel({ table, id, lk }: { table: string; id: string; lk: Lookups }) {
  const q = useRows<Attachment>('attachments', { eq: { entity_table: table, entity_id: id }, includeDeleted: true, orderBy: 'created_at' });
  const refresh = useRefreshAll();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trash, setTrash] = useState<Attachment | null>(null);

  const upload = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await uploadAttachment(table, id, file, desc);
      toast.success('File attached');
      setFile(null);
      setDesc('');
      if (input.current) input.current.value = '';
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const open = async (a: Attachment) => {
    try {
      const url = await signedUrl(a.storage_path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const rows = q.data ?? [];
  const active = rows.filter((r) => !r.deleted_at);
  const deleted = rows.filter((r) => r.deleted_at);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="att-file" className="lbl">
            Add screenshot or document
          </label>
          <input
            id="att-file"
            ref={input}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.md,.csv,.json"
            className="text-sm text-ink-2 file:mr-3 file:rounded-lg file:border file:border-line-strong file:bg-field file:px-3 file:py-1.5 file:text-ink-2"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              setError(f ? validateUpload(f) : null);
            }}
          />
          <p className="text-xs text-muted">
            Private storage, up to {formatBytes(MAX_BYTES)}. PCAP/PCAPNG files stay on the research SSD.
          </p>
        </div>
        <TextField label="Description (optional)" value={desc} onChange={(e) => setDesc(e.target.value)} />
        {error && <Notice tone="error">{error}</Notice>}
        <div>
          <Button variant="primary" icon="plus" onClick={upload} loading={busy} disabled={!file || Boolean(error)}>
            Upload
          </Button>
        </div>
      </div>

      {q.isLoading ? (
        <LoadingBlock />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : active.length === 0 ? (
        <EmptyState icon="file" title="No attachments" />
      ) : (
        <ul className="flex flex-col gap-2">
          {active.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-3 text-sm">
              <Icon name="file" className="text-muted" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{a.original_name}</div>
                <div className="text-xs text-muted">
                  {formatBytes(a.size_bytes)} · {lk.memberName(a.created_by)} · {formatDateTime(a.created_at, lk.tz)}
                  {a.description && ` · ${a.description}`}
                </div>
              </div>
              <Button size="sm" onClick={() => open(a)}>
                Open
              </Button>
              <Button size="sm" variant="danger" onClick={() => setTrash(a)}>
                Trash
              </Button>
            </li>
          ))}
        </ul>
      )}

      {deleted.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted">{deleted.length} attachment(s) in Trash</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {deleted.map((a) => (
              <li key={a.id} className="flex items-center gap-3 rounded-xl border border-line p-3 opacity-80">
                <span className="flex-1 truncate">{a.original_name}</span>
                <Button
                  size="sm"
                  icon="restore"
                  onClick={async () => {
                    try {
                      await restoreRow('attachments', a.id);
                      await refresh();
                      toast.success('Attachment restored');
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  }}
                >
                  Restore
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <ConfirmDialog
        open={Boolean(trash)}
        title="Move attachment to Trash?"
        message="The file stays in private storage and can be restored from Trash."
        confirmLabel="Move to Trash"
        danger
        reason="optional"
        onClose={() => setTrash(null)}
        onConfirm={async (reason) => {
          if (!trash) return;
          await softDelete('attachments', trash.id, reason);
          await refresh();
          toast.success('Moved to Trash');
        }}
      />
    </div>
  );
}
