import { StatusBadge } from '@/components/ui/Badge';
import { Mono } from '@/components/ui/Layout';
import { DECISION_STATUS, MODULES, PROBLEM_STATUS, SEVERITY } from '@/features/options';
import type { ResourceDef } from '@/features/resources/types';
import type { Decision, Problem } from '@/types/db';
import { formatDate } from '@/utils/time';

export const problemDef: ResourceDef<Problem> = {
  table: 'problems',
  title: 'Problems',
  singular: 'Problem',
  path: '/problems',
  icon: 'problem',
  eyebrow: 'Problems & decisions register',
  orderBy: 'reported_on',
  dateField: 'reported_on',
  memberField: 'responsible_id',
  describe: (p) => p.title,
  statusOf: (p) => p.status,
  search: (p) => [p.title, p.description, p.resolution, p.affected_module].join(' '),
  filters: [
    { name: 'status', label: 'Status', options: () => PROBLEM_STATUS },
    { name: 'severity', label: 'Severity', options: () => SEVERITY },
  ],
  fields: [
    { name: 'title', label: 'Title', type: 'text', required: true, wide: true },
    { name: 'description', label: 'Detailed description', type: 'textarea', rows: 4 },
    { name: 'reported_on', label: 'Date reported', type: 'date', required: true, initial: (lk) => new Date().toLocaleDateString('en-CA', { timeZone: lk.tz }) },
    { name: 'severity', label: 'Severity', type: 'select', required: true, options: SEVERITY, initial: () => 'medium' },
    { name: 'affected_module', label: 'Affected module', type: 'select', options: MODULES },
    { name: 'responsible_id', label: 'Responsible member', type: 'member', required: true, initial: (lk) => lk.me },
    { name: 'related_device_id', label: 'Related device', type: 'device' },
    { name: 'related_capture_id', label: 'Related capture', type: 'ref', refTable: 'captures' },
    { name: 'related_run_id', label: 'Related attack run', type: 'ref', refTable: 'attack_runs' },
    { name: 'status', label: 'Status', type: 'select', required: true, options: PROBLEM_STATUS, initial: () => 'open' },
    { name: 'resolution', label: 'Resolution details', type: 'textarea', required: (v) => v.status === 'resolved', showIf: (v) => v.status === 'resolved' },
    { name: 'resolved_on', label: 'Resolution date', type: 'date', required: (v) => v.status === 'resolved', showIf: (v) => v.status === 'resolved' },
  ],
  columns: (lk) => [
    { key: 'code', header: 'ID', render: (p) => <Mono className="text-muted">{p.code}</Mono>, sortValue: (p) => p.code, hideOnMobile: true },
    { key: 'title', header: 'Problem', primary: true, render: (p) => <span className="font-medium">{p.title}</span>, sortValue: (p) => p.title },
    { key: 'date', header: 'Reported', render: (p) => formatDate(p.reported_on), sortValue: (p) => p.reported_on },
    { key: 'sev', header: 'Severity', render: (p) => <StatusBadge value={p.severity} />, sortValue: (p) => ['low', 'medium', 'high', 'critical'].indexOf(p.severity) },
    { key: 'who', header: 'Responsible', render: (p) => lk.memberName(p.responsible_id), hideOnMobile: true },
    { key: 'status', header: 'Status', render: (p) => <StatusBadge value={p.status} />, sortValue: (p) => p.status },
  ],
};

export const decisionDef: ResourceDef<Decision> = {
  table: 'decisions',
  title: 'Decisions',
  singular: 'Decision',
  path: '/decisions',
  icon: 'decision',
  eyebrow: 'Problems & decisions register',
  orderBy: 'decided_on',
  dateField: 'decided_on',
  describe: (d) => d.statement,
  statusOf: (d) => d.status,
  search: (d) => [d.statement, d.rationale, d.alternatives, d.evidence, d.methodology_impact].join(' '),
  filters: [{ name: 'status', label: 'Status', options: () => DECISION_STATUS }],
  fields: [
    { name: 'decided_on', label: 'Date', type: 'date', required: true, initial: (lk) => new Date().toLocaleDateString('en-CA', { timeZone: lk.tz }) },
    { name: 'status', label: 'Status', type: 'select', required: true, options: DECISION_STATUS, initial: () => 'active' },
    { name: 'statement', label: 'Decision statement', type: 'textarea', required: true, rows: 2 },
    { name: 'rationale', label: 'Research or technical rationale', type: 'textarea' },
    { name: 'alternatives', label: 'Alternatives considered', type: 'textarea', rows: 2 },
    { name: 'evidence', label: 'Evidence supporting the decision', type: 'textarea', rows: 2 },
    { name: 'methodology_impact', label: 'Impact on experimental methodology', type: 'textarea', rows: 2 },
    { name: 'members', label: 'Responsible members', type: 'links', link: 'decision_members', refTable: 'team_members', initial: (lk) => (lk.me ? [lk.me] : []) },
    { name: 'configs', label: 'Related configuration changes', type: 'links', link: 'decision_configs', refTable: 'config_changes' },
    { name: 'runs', label: 'Related experiments (attack runs)', type: 'links', link: 'decision_runs', refTable: 'attack_runs' },
    { name: 'include_in_digest', label: 'Include in the methodology digest', type: 'boolean', initial: () => true },
  ],
  columns: () => [
    { key: 'code', header: 'ID', render: (d) => <Mono className="text-muted">{d.code}</Mono>, sortValue: (d) => d.code, hideOnMobile: true },
    { key: 'date', header: 'Date', render: (d) => formatDate(d.decided_on), sortValue: (d) => d.decided_on },
    { key: 'st', header: 'Decision', primary: true, render: (d) => <span className="line-clamp-2 font-medium">{d.statement}</span> },
    { key: 'why', header: 'Rationale', render: (d) => <span className="line-clamp-2 text-ink-3">{d.rationale || '—'}</span>, hideOnMobile: true },
    { key: 'digest', header: 'Digest', render: (d) => (d.include_in_digest ? 'Included' : '—') },
    { key: 'status', header: 'Status', render: (d) => <StatusBadge value={d.status} />, sortValue: (d) => d.status },
  ],
};
