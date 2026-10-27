import type { ReactNode } from 'react';
import { Button, Spinner } from './Button';
import { Icon, type IconName } from './Icon';

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-12 text-muted">
      <Spinner />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-md bg-[#2c1a20] p-5 text-sm">
      <div className="flex items-center gap-2 font-semibold text-[#FFA79B]">
        <Icon name="problem" size={16} /> Could not load data
      </div>
      <p className="text-ink-2">{msg}</p>
      {onRetry && (
        <Button size="sm" icon="refresh" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ icon = 'file', title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <Icon name={icon} size={20} className="text-muted" />
      <div className="text-base font-semibold">{title}</div>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
      {action}
    </div>
  );
}

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'warning' | 'error' | 'success'; title?: ReactNode; children: ReactNode }) {
  const styles = {
    info: 'bg-hover text-ink',
    warning: 'bg-[#2a2416] text-warning',
    error: 'bg-[#2c1a20] text-negative',
    success: 'bg-[#1b2828] text-[#5fc39c]',
  }[tone];
  const icon: IconName = tone === 'success' ? 'check' : tone === 'info' ? 'info' : 'problem';
  return (
    <div role={tone === 'error' ? 'alert' : undefined} className={`flex gap-3 rounded-md p-3.5 text-sm ${styles}`}>
      <Icon name={icon} size={16} className="mt-0.5 flex-none" />
      <div className="min-w-0 flex-1">
        {title && <div className="mb-0.5 font-semibold">{title}</div>}
        <div className="text-ink-2">{children}</div>
      </div>
    </div>
  );
}
