import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Avatar } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { Icon, LogoMark, Wordmark, type IconName } from '@/components/ui/Icon';
import { useAuth } from '@/hooks/useAuth';
import { PREVIEW } from '@/lib/preview';

/*
 * Shell: a labelled sidebar on the page ground (230px), divided from the
 * canvas by one 1px line. The active item is marked only by the style's
 * selection line: 1px of accent under the label, as wide as the label.
 * Canvas: fluid, 32px side padding, 24px gap everywhere.
 */
const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Today', icon: 'dashboard' },
  { to: '/run-log', label: 'Run log', icon: 'report' },
  { to: '/progress', label: 'Progress', icon: 'run' },
  { to: '/checklist', label: 'Daily checklist', icon: 'validation' },
  { to: '/schedule', label: 'Schedule', icon: 'schedule' },
  { to: '/captures', label: 'Captures', icon: 'capture' },
  { to: '/device-map', label: 'Device map', icon: 'config' },
  { to: '/devices', label: 'Device tracker', icon: 'device' },
];

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { member, signOut } = useAuth();
  const location = useLocation();
  const isActive = (to: string) => (to === '/' ? location.pathname === '/' : location.pathname.startsWith(to));
  const item = (n: { to: string; label: string; icon: IconName }) => (
    <NavLink
      key={n.to}
      to={n.to}
      onClick={onNavigate}
      aria-current={isActive(n.to) ? 'page' : undefined}
      className={`flex h-[34px] items-center gap-2.5 px-2 text-sm no-underline ${isActive(n.to) ? 'text-ink' : 'text-muted hover:text-ink'}`}
    >
      <Icon name={n.icon} size={16} strokeWidth={1.5} />
      <span className={`py-1.5 ${isActive(n.to) ? 'sel' : ''}`}>{n.label}</span>
    </NavLink>
  );

  return (
    <nav aria-label="Pages" className="flex h-full flex-col px-4 pb-5 pt-6">
      <div className="flex items-center gap-2.5 px-2">
        <LogoMark size={28} />
        <span className="flex min-w-0 flex-col leading-tight">
          <Wordmark className="text-base" />
          <span className="text-xs text-muted">GCET IoT lab</span>
        </span>
      </div>
      <div className="mt-5 px-2">
        <LinkButton to="/run-log?new=1" variant="primary" icon="plus" size="sm" className="w-full">
          Log event
        </LinkButton>
      </div>
      <div className="mt-6 flex flex-col gap-0.5">{NAV.map(item)}</div>
      <div className="mt-auto flex flex-col gap-3">
        {item({ to: '/help', label: 'How to use', icon: 'info' })}
        {member && (
          <div className="flex items-center gap-2.5 border-t border-line px-2 pt-4">
            <Avatar initials={member.initials} size={28} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{member.display_name}</div>
              <div className="text-xs text-muted">{member.role_label === 'research_lead' ? 'Research lead' : 'Student researcher'}</div>
            </div>
            <button type="button" onClick={() => signOut()} className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-ink" aria-label="Sign out" title="Sign out">
              <Icon name="logout" size={16} />
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}

export function AppLayout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-[#131217]">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh w-[230px] flex-none border-r border-line lg:block">
        <Sidebar />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 bg-bg lg:hidden" role="dialog" aria-modal="true" aria-label="Pages">
          <button type="button" className="absolute right-3 top-3 rounded-md p-2.5 text-ink hover:bg-hover" aria-label="Close menu" onClick={() => setOpen(false)}>
            <Icon name="close" />
          </button>
          <Sidebar onNavigate={() => setOpen(false)} />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* phone and tablet: a 48px bar with the menu, the product and the one primary action */}
        <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-line bg-bg px-3 lg:hidden">
          <button type="button" className="rounded-md p-2.5 text-ink hover:bg-hover" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}>
            <Icon name="menu" />
          </button>
          <LogoMark size={24} />
          <Wordmark className="text-[15px]" />
          <div className="ml-auto">
            <LinkButton to="/run-log?new=1" variant="primary" icon="plus" size="sm">
              Log event
            </LinkButton>
          </div>
        </header>
        {PREVIEW && (
          <div className="bg-[#2a2416] px-4 py-2 text-center text-xs text-warning">Preview data (local development only) — not real events.</div>
        )}
        <main id="main" className="w-full flex-1 px-5 pb-10 pt-5 md:px-8 md:pt-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
