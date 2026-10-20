import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Avatar } from '@/components/ui/Badge';
import { Icon, LogoMark, Wordmark, type IconName } from '@/components/ui/Icon';
import { useAuth } from '@/hooks/useAuth';
import { useRows } from '@/hooks/useData';
import type { DailyReport, Problem } from '@/types/db';
import { todayInTz } from '@/utils/time';
import { useSettings } from '@/hooks/useData';

const NAV: { to: string; label: string; icon: IconName; group?: string }[] = [
  { to: '/', label: 'Dashboard', icon: 'dashboard' },
  { to: '/reports', label: 'Daily report', icon: 'report' },
  { to: '/devices', label: 'Devices', icon: 'device' },
  { to: '/config', label: 'Config changes', icon: 'config' },
  { to: '/captures', label: 'Captures', icon: 'capture' },
  { to: '/runs', label: 'Attack runs', icon: 'run' },
  { to: '/impact', label: 'Device impact', icon: 'impact' },
  { to: '/clock', label: 'Clock sync', icon: 'clock' },
  { to: '/problems', label: 'Problems & decisions', icon: 'problem' },
  { to: '/schedule', label: 'Schedule', icon: 'schedule' },
  { to: '/validation', label: 'Validation', icon: 'validation', group: 'Governance' },
  { to: '/exports', label: 'Exports', icon: 'export' },
  { to: '/backups', label: 'Backups', icon: 'backup' },
  { to: '/audit', label: 'Audit log', icon: 'audit' },
  { to: '/trash', label: 'Trash', icon: 'trash' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { member, signOut } = useAuth();
  const { settings } = useSettings();
  const reports = useRows<DailyReport>('daily_reports', { orderBy: 'report_date', limit: 5 });
  const problems = useRows<Problem>('problems', { eq: { status: 'open' }, orderBy: 'reported_on' });
  const today = todayInTz(settings.tz);
  const todays = reports.data?.find((r) => r.report_date === today);
  const badges: Record<string, string> = {
    '/reports': todays ? (todays.status === 'submitted' ? '✓' : 'draft') : 'todo',
    '/problems': problems.data?.length ? String(problems.data.length) : '',
  };
  const location = useLocation();
  const isActive = (to: string) => (to === '/' ? location.pathname === '/' : location.pathname.startsWith(to) || (to === '/problems' && location.pathname.startsWith('/decisions')));

  return (
    <nav aria-label="Modules" className="flex h-full flex-col gap-6 px-4 py-6">
      <div className="flex items-center gap-2.5 px-2">
        <LogoMark />
        <Wordmark className="text-lg" />
      </div>
      <div className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
        {NAV.map((n) => (
          <div key={n.to}>
            {n.group && <div className="eyebrow mb-1 mt-4 px-2.5 text-[11px]">{n.group}</div>}
            <NavLink
              to={n.to}
              onClick={onNavigate}
              className={`flex items-center gap-3 rounded-[10px] px-2.5 py-[9px] text-sm no-underline ${isActive(n.to) ? 'bg-accent/10 font-semibold text-accent' : 'text-ink-2 hover:bg-hover hover:text-ink'}`}
            >
              <Icon name={n.icon} />
              <span className="flex-1">{n.label}</span>
              {badges[n.to] && <span className="font-mono text-[11px] text-muted">{badges[n.to]}</span>}
            </NavLink>
          </div>
        ))}
      </div>
      {member && (
        <div className="flex items-center gap-2.5 rounded-xl border border-line p-3">
          <Avatar initials={member.initials} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{member.display_name}</div>
            <div className="text-xs text-muted">{member.role_label === 'research_lead' ? 'Research lead' : 'Student researcher'} · full rights</div>
          </div>
          <button type="button" onClick={() => signOut()} className="rounded-lg p-2 text-muted hover:bg-hover hover:text-ink" aria-label="Sign out" title="Sign out">
            <Icon name="logout" />
          </button>
        </div>
      )}
    </nav>
  );
}

export function AppLayout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-accent-ink">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh w-[248px] flex-none border-r border-line bg-panel lg:block">
        <Sidebar />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button type="button" className="absolute inset-0 bg-black/60" aria-label="Close navigation" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[272px] max-w-[85vw] border-r border-line bg-panel">
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur lg:px-8">
          <button type="button" className="rounded-lg p-2 text-ink-2 hover:bg-hover lg:hidden" aria-label="Open navigation" aria-expanded={open} onClick={() => setOpen(true)}>
            <Icon name="menu" />
          </button>
          <div className="flex items-center gap-2 lg:hidden">
            <LogoMark size={28} />
            <Wordmark className="text-base" />
          </div>
          <form
            role="search"
            className="relative ml-auto w-full max-w-xs"
            onSubmit={(e) => {
              e.preventDefault();
              navigate(`/search?q=${encodeURIComponent(q)}`);
            }}
          >
            <label htmlFor="global-search" className="sr-only">
              Search records
            </label>
            <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input id="global-search" type="search" className="inp h-10 min-h-0 pl-10" placeholder="Search runs, devices, hashes…" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-5 md:px-8 md:py-7">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
