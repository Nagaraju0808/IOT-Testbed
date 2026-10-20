import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** Page title block with optional breadcrumb, eyebrow and actions. */
export function PageHeader({
  title,
  eyebrow,
  crumbs,
  actions,
  children,
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  crumbs?: { label: string; to?: string }[];
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-end">
      <div className="min-w-0 flex-1">
        {crumbs && (
          <nav aria-label="Breadcrumb" className="mb-1 flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
            {crumbs.map((c, i) => (
              <span key={i} className="flex items-center gap-1.5">
                {i > 0 && <span aria-hidden="true">/</span>}
                {c.to ? (
                  <Link to={c.to} className="no-underline">
                    {c.label}
                  </Link>
                ) : (
                  <span>{c.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight md:text-[28px]">{title}</h1>
        {children && <div className="mt-1 text-sm text-ink-3">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ title, actions, children, className = '', tone }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; tone?: 'warning' }) {
  const toneCls = tone === 'warning' ? 'border-[#4A3A1E] bg-[#241D14]' : 'border-line bg-card';
  return (
    <section className={`flex min-w-0 flex-col gap-3.5 rounded-2xl border p-4 md:p-5 ${toneCls} ${className}`}>
      {(title || actions) && (
        <div className="flex items-center gap-3">
          {title && <h2 className="flex-1 font-display text-[17px] font-semibold">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** Filter row above lists. */
export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <div role="group" aria-label="Filters" className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-end">
      {children}
    </div>
  );
}

/** Key/value grid for detail pages. */
export function DetailGrid({ items }: { items: { label: string; value: ReactNode; wide?: boolean }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((it) => (
        <div key={it.label} className={`min-w-0 ${it.wide ? 'sm:col-span-2 lg:col-span-3' : ''}`}>
          <dt className="lbl">{it.label}</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{it.value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={`-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold ${
            value === t.value ? 'border-accent text-accent' : 'border-transparent text-ink-3 hover:text-ink'
          }`}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 font-mono text-xs text-muted">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Mono({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`font-mono text-[13px] ${className}`}>{children}</span>;
}

export function Progress({ value, tone = 'accent' }: { value: number; tone?: 'accent' | 'amber' | 'danger' }) {
  const color = tone === 'accent' ? 'bg-accent' : tone === 'amber' ? 'bg-amber' : 'bg-danger';
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="h-1.5 w-full rounded-full bg-line" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-1.5 rounded-full ${color}`} style={{ width: `${v}%` }} />
    </div>
  );
}
