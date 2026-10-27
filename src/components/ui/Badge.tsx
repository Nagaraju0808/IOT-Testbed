import type { ReactNode } from 'react';

export type Tone = 'accent' | 'violet' | 'amber' | 'danger' | 'blue' | 'lime' | 'neutral';

/* pale tint with ink of the same hue; colour only where it means good, bad or attention */
const tones: Record<Tone, string> = {
  accent: 'bg-[#1b2828] text-[#5fc39c]',
  violet: 'bg-[#212023] text-[#bdbdc0]',
  amber: 'bg-[#2a2416] text-warning',
  danger: 'bg-[#2c1a20] text-negative',
  blue: 'bg-[#212023] text-[#bdbdc0]',
  lime: 'bg-[#1b2828] text-[#5fc39c]',
  neutral: 'bg-[#212023] text-[#bdbdc0]',
};

export function Badge({ tone = 'neutral', children, title, className = '' }: { tone?: Tone; children: ReactNode; title?: string; className?: string }) {
  return (
    <span title={title} className={`inline-flex flex-none items-center gap-1 whitespace-nowrap rounded px-2 py-[2px] text-xs font-medium ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}

/** Consistent label + colour for every status value used in the app. */
const STATUS: Record<string, [string, Tone]> = {
  draft: ['Draft', 'amber'],
  submitted: ['Submitted', 'accent'],
  pending: ['Pending', 'amber'],
  open: ['Open', 'danger'],
  resolved: ['Resolved', 'accent'],
  planned: ['Planned', 'blue'],
  executed: ['Executed', 'violet'],
  failed: ['Failed', 'danger'],
  validated: ['Validated', 'accent'],
  verified: ['Verified', 'accent'],
  recorded: ['Recorded (unverified)', 'amber'],
  mismatch: ['Mismatch', 'danger'],
  not_applicable: ['N/A', 'neutral'],
  online: ['Online', 'accent'],
  offline: ['Offline', 'danger'],
  unknown: ['Unknown', 'neutral'],
  maintenance: ['Maintenance', 'amber'],
  retired: ['Retired', 'neutral'],
  within_threshold: ['Within threshold', 'accent'],
  exceeds_threshold: ['Exceeds threshold', 'danger'],
  not_measured: ['Not measured', 'amber'],
  no_threshold: ['No threshold set', 'amber'],
  benign: ['Benign', 'violet'],
  attack: ['Attack', 'amber'],
  isolated: ['Isolated', 'accent'],
  not_isolated: ['Not isolated', 'danger'],
  running: ['Running', 'accent'],
  not_running: ['Not running', 'danger'],
  not_started: ['Not started', 'neutral'],
  in_progress: ['In progress', 'blue'],
  blocked: ['Blocked', 'danger'],
  completed: ['Completed', 'accent'],
  unreviewed: ['Unreviewed', 'neutral'],
  valid: ['Valid', 'accent'],
  flagged: ['Flagged', 'danger'],
  excluded: ['Excluded', 'neutral'],
  measured: ['Measured', 'accent'],
  unavailable: ['Unavailable', 'neutral'],
  baseline: ['Baseline', 'blue'],
  experimental: ['Experimental', 'amber'],
  low: ['Low', 'lime'],
  medium: ['Medium', 'blue'],
  high: ['High', 'danger'],
  critical: ['Critical', 'danger'],
  pulsing: ['Pulsing', 'violet'],
  error: ['Error', 'danger'],
  warning: ['Warning', 'amber'],
  info: ['Info', 'blue'],
  active: ['Active', 'accent'],
  proposed: ['Proposed', 'blue'],
  superseded: ['Superseded', 'neutral'],
  created: ['Created', 'amber'],
  synchronised: ['Service: synchronised', 'neutral'],
  unsynchronised: ['Service: unsynchronised', 'danger'],
};

export function statusLabel(value: string | null | undefined): string {
  if (!value) return '—';
  return STATUS[value]?.[0] ?? value.replace(/_/g, ' ');
}

export function StatusBadge({ value, title }: { value: string | null | undefined; title?: string }) {
  if (!value) return <span className="text-muted">—</span>;
  const [label, tone] = STATUS[value] ?? [value.replace(/_/g, ' '), 'neutral' as Tone];
  return (
    <Badge tone={tone} title={title}>
      {label}
    </Badge>
  );
}

export function PhaseBadge({ code, label }: { code: string; label?: string }) {
  return (
    <Badge tone={code === 'A' ? 'violet' : 'amber'} title={label}>
      {label ?? `Phase ${code}`}
    </Badge>
  );
}

export function Avatar({ initials, index = 0, size = 34 }: { initials: string; index?: number; size?: number }) {
  const palette = [
    ['#2A2257', '#C9C0FF'],
    ['#123A3A', '#8FF5E3'],
    ['#3D2A10', '#FFCF85'],
  ];
  const [bg, fg] = palette[index % palette.length];
  return (
    <div
      className="flex flex-none items-center justify-center rounded-full font-display text-[13px] font-semibold"
      style={{ width: size, height: size, background: bg, color: fg }}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}
