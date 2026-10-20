import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Icon } from './Icon';
import { TextAreaField } from './Field';

/**
 * Modal dialog built on the native <dialog> element (focus trapping,
 * Esc to close and inert background come from the browser).
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal?.();
    if (!open && d.open) d.close?.();
  }, [open]);

  if (!open) return null;
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`m-auto w-[calc(100%-24px)] ${wide ? 'max-w-4xl' : 'max-w-xl'} max-h-[calc(100dvh-24px)] overflow-hidden rounded-2xl border border-line-strong bg-card p-0 text-ink backdrop:bg-black/60`}
      aria-labelledby="dialog-title"
    >
      <div className="flex max-h-[calc(100dvh-24px)] flex-col">
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <h2 id="dialog-title" className="flex-1 font-display text-lg font-semibold">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-hover hover:text-ink" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </dialog>
  );
}

/** Confirmation with an optional (or required) reason, used for Trash moves, relabels, etc. */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger,
  reason,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  reason?: 'optional' | 'required';
  onConfirm: (reason: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setText('');
      setError(null);
    }
  }, [open]);

  const submit = async () => {
    if (reason === 'required' && !text.trim()) {
      setError('A reason is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(text.trim());
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={submit} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm text-ink-2">
        <div>{message}</div>
        {reason && (
          <TextAreaField
            label={reason === 'required' ? 'Reason (required)' : 'Reason (optional)'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={2}
            required={reason === 'required'}
          />
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-coral/10 p-3 text-sm text-coral">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
