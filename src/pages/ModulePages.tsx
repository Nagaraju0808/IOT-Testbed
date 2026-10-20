/**
 * Routes for modules that use the generic list/detail pages.
 */
import { Link, useLocation } from 'react-router-dom';
import { ClockForm } from '@/features/clock/ClockForm';
import { ClockOverview } from '@/features/clock/ClockOverview';
import { clockDef } from '@/features/clock/def';
import { configDef } from '@/features/config/def';
import { deviceDef } from '@/features/devices/def';
import { impactDef } from '@/features/impact/def';
import { ImpactComparison } from '@/features/impact/ImpactComparison';
import { decisionDef, problemDef } from '@/features/problems/defs';
import { ResourceDetailPage } from '@/features/resources/ResourceDetailPage';
import { ResourceListPage } from '@/features/resources/ResourceListPage';
import { runDef } from '@/features/runs/def';
import { useLookups } from '@/hooks/useLookups';
import { LinkButton } from '@/components/ui/Button';

export const DevicesPage = () => <ResourceListPage def={deviceDef} />;
export const DeviceDetailPage = () => <ResourceDetailPage def={deviceDef} />;
export const ConfigPage = () => <ResourceListPage def={configDef} />;
export const ConfigDetailPage = () => <ResourceDetailPage def={configDef} />;
export const RunsPage = () => <ResourceListPage def={runDef} />;
export const RunDetailPage = () => <ResourceDetailPage def={runDef} />;
export const ImpactPage = () => <ResourceListPage def={impactDef} above={(rows, lk) => <ImpactComparison rows={rows} lk={lk} />} />;
export const ImpactDetailPage = () => <ResourceDetailPage def={impactDef} />;

function RegisterTabs() {
  const { pathname } = useLocation();
  const tab = (to: string, label: string) => (
    <Link
      to={to}
      className={`rounded-lg px-3 py-1.5 text-sm font-semibold no-underline ${pathname.startsWith(to) ? 'bg-accent/10 text-accent' : 'text-ink-3 hover:bg-hover'}`}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Register sections" className="flex gap-1">
      {tab('/problems', 'Problems')}
      {tab('/decisions', 'Decisions')}
    </nav>
  );
}

export const ProblemsPage = () => <ResourceListPage def={problemDef} headerActions={<RegisterTabs />} />;
export const ProblemDetailPage = () => <ResourceDetailPage def={problemDef} />;
export const DecisionsPage = () => (
  <ResourceListPage
    def={decisionDef}
    headerActions={
      <>
        <RegisterTabs />
        <LinkButton to="/exports?digest=1" icon="file">
          Methodology digest
        </LinkButton>
      </>
    }
  />
);
export const DecisionDetailPage = () => <ResourceDetailPage def={decisionDef} />;

export function ClockPage() {
  const lk = useLookups();
  return (
    <ResourceListPage
      def={clockDef}
      above={(rows) => <ClockOverview checks={rows} lk={lk} />}
      createForm={({ onSaved, onCancel }) => <ClockForm lk={lk} original={null} onSaved={onSaved} onCancel={onCancel} />}
    />
  );
}

export function ClockDetailPage() {
  const lk = useLookups();
  return <ResourceDetailPage def={clockDef} editForm={({ original, onSaved, onCancel }) => <ClockForm lk={lk} original={original} onSaved={onSaved} onCancel={onCancel} />} />;
}
