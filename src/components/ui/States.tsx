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
    <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-coral/40 bg-coral/8 p-5 text-sm">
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
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line-strong text-muted">
        <Icon name={icon} size={22} />
      </div>
      <div className="font-display text-base font-semibold">{title}</div>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
      {action}
    </div>
  );
}

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'warning' | 'error' | 'success'; title?: ReactNode; children: ReactNode }) {
  const styles = {
    info: 'border-blue/35 bg-blue/8 text-blue-soft',
    warning: 'border-amber/35 bg-amber/8 text-amber-soft',
    error: 'border-coral/40 bg-coral/8 text-[#FFA79B]',
    success: 'border-accent/35 bg-accent/8 text-accent-soft',
  }[tone];
  const icon: IconName = tone === 'success' ? 'check' : tone === 'info' ? 'info' : 'problem';
  return (
    <div role={tone === 'error' ? 'alert' : undefined} className={`flex gap-3 rounded-xl border p-3.5 text-sm ${styles}`}>
      <Icon name={icon} size={16} className="mt-0.5 flex-none" />
      <div className="min-w-0 flex-1">
        {title && <div className="mb-0.5 font-semibold">{title}</div>}
        <div className="text-ink-2">{children}</div>
      </div>
    </div>
  );
}
