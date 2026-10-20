/**
 * Markdown builders for the methodology digest and the weekly activity
 * report. They ONLY restate database values: no results, measurements or
 * conclusions are generated. Empty sections say so explicitly.
 */
import type {
  AttackRun,
  Capture,
  ClockCheck,
  ConfigChange,
  DailyReport,
  Decision,
  ImpactMeasurement,
  Problem,
  ResearchPhase,
  ValidationException,
} from '@/types/db';
import type { Finding } from '@/features/validation/engine';

export interface DigestInput {
  from: string;
  to: string;
  tz: string;
  generatedAt: string;
  generatedBy: string;
  phases: ResearchPhase[];
  configs: ConfigChange[];
  decisions: Decision[];
  runs: AttackRun[];
  captures: Capture[];
  impacts: ImpactMeasurement[];
  clockChecks: ClockCheck[];
  problems: Problem[];
  reports: DailyReport[];
  findings: Finding[];
  exceptions: ValidationException[];
  dateOf: (iso: string) => string; // ISO timestamp -> YYYY-MM-DD in team tz
  name: { member: (id: string | null) => string; device: (id: string | null) => string; metric: (k: string) => string; phase: (c: string) => string };
}

/** Escape Markdown table cells. */
export function md(s: unknown): string {
  if (s === null || s === undefined || s === '') return '—';
  return String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function table(headers: string[], rows: unknown[][]): string {
  if (!rows.length) return '_No records in this period._\n';
  return [`| ${headers.join(' | ')} |`, `| ${headers.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(md).join(' | ')} |`)].join('\n') + '\n';
}

const live = <T extends { deleted_at: string | null }>(rows: T[]) => rows.filter((r) => !r.deleted_at);

export function buildMethodologyDigest(d: DigestInput): string {
  const inRange = (date: string | null | undefined) => Boolean(date && date >= d.from && date <= d.to);
  const configs = live(d.configs).filter((c) => inRange(d.dateOf(c.changed_at)));
  const decisions = live(d.decisions).filter((x) => x.include_in_digest && inRange(x.decided_on));
  const runs = live(d.runs).filter((r) => inRange(r.experiment_date));
  const captures = live(d.captures).filter((c) => inRange(d.dateOf(c.started_at)));
  const runIds = new Set(runs.map((r) => r.id));
  const capIds = new Set(captures.map((c) => c.id));
  const impacts = live(d.impacts).filter((i) => (i.run_id && runIds.has(i.run_id)) || (i.capture_id && capIds.has(i.capture_id)) || (i.measured_from && inRange(d.dateOf(i.measured_from))));
  const clocks = live(d.clockChecks).filter((c) => inRange(d.dateOf(c.checked_at)));
  const openProblems = live(d.problems).filter((p) => p.status === 'open');
  const benign = captures.filter((c) => c.traffic_class === 'benign');
  const attack = captures.filter((c) => c.traffic_class === 'attack');
  const out: string[] = [];

  out.push(`# Methodology digest: ${d.from} to ${d.to}`, '');
  out.push(`Generated ${d.generatedAt} (${d.tz}) by ${d.generatedBy}. All values below are copied from the project database; nothing has been inferred.`, '');

  out.push('## 1. Experimental phases and conditions', '');
  out.push(table(['Phase', 'Label', 'Description', 'Attack experiments allowed'], d.phases.map((p) => [p.code, p.label, p.description, p.allows_attack ? 'yes' : 'no'])));
  const conditions = [...new Set(captures.map((c) => `${c.phase_code}: ${c.network_conditions ?? 'not recorded'} · isolation ${c.isolation_status}`))];
  out.push('Recorded capture conditions in this period:', '');
  out.push(conditions.length ? conditions.map((c) => `- ${c}`).join('\n') + '\n' : '_None recorded._\n');

  out.push('## 2. Configuration changes', '');
  out.push(table(['ID', 'When', 'Category', 'Target', 'Change', 'Reason', 'Verification', 'By'], configs.map((c) => [c.code, c.changed_at, c.category, c.device_id ? d.name.device(c.device_id) : c.system_name, `${c.previous_config || '∅'} → ${c.new_config}`, c.reason, c.verification, d.name.member(c.responsible_id)])));

  out.push('## 3. Decisions and rationale', '');
  if (!decisions.length) out.push('_No decisions marked for the digest in this period._\n');
  for (const x of decisions) {
    out.push(`### ${x.code} (${x.decided_on}, ${x.status})`, '', x.statement, '');
    if (x.rationale) out.push(`**Rationale:** ${x.rationale}`, '');
    if (x.alternatives) out.push(`**Alternatives considered:** ${x.alternatives}`, '');
    if (x.evidence) out.push(`**Evidence:** ${x.evidence}`, '');
    if (x.methodology_impact) out.push(`**Impact on methodology:** ${x.methodology_impact}`, '');
  }

  out.push('## 4. Experiment counts', '');
  const byStatus = (s: string) => runs.filter((r) => r.status === s).length;
  out.push(`- Captures: ${captures.length} (benign ${benign.length}, attack ${attack.length})`);
  for (const p of d.phases) out.push(`  - ${p.label}: ${captures.filter((c) => c.phase_code === p.code).length} captures`);
  out.push(`- Attack runs: ${runs.length} (planned ${byStatus('planned')}, executed ${byStatus('executed')}, validated ${byStatus('validated')}, failed ${byStatus('failed')})`, '');
  const matrix = new Map<string, Record<string, number>>();
  for (const r of runs.filter((x) => x.status === 'executed' || x.status === 'validated')) {
    const m = matrix.get(r.attack_type) ?? {};
    m[r.intensity] = (m[r.intensity] ?? 0) + 1;
    matrix.set(r.attack_type, m);
  }
  out.push('Executed/validated runs by attack type and intensity:', '');
  out.push(table(['Attack type', 'low', 'medium', 'high', 'pulsing'], [...matrix].map(([t, m]) => [t, m.low ?? 0, m.medium ?? 0, m.high ?? 0, m.pulsing ?? 0])));

  out.push('## 5. Capture metadata and checksum status', '');
  out.push(table(['File', 'Phase', 'Traffic', 'Start', 'Duration (s)', 'Dropped', 'SHA-256', 'Checksum status'], captures.map((c) => [c.filename, c.phase_code, c.traffic_class, c.started_at, c.duration_seconds, c.dropped_packets ?? 'n/a', c.sha256 ?? '—', c.checksum_status])));
  const unverified = captures.filter((c) => c.checksum_status !== 'verified').length;
  out.push(`${captures.length - unverified} of ${captures.length} checksums verified from file contents.`, '');

  out.push('## 6. Device-impact measurements', '');
  out.push(table(['ID', 'Device', 'Metric', 'Condition', 'Value', 'Run', 'Method'], impacts.map((i) => [i.code, d.name.device(i.device_id), d.name.metric(i.metric_key), i.condition, i.availability === 'measured' ? `${i.value} ${i.unit}` : i.availability.replace('_', ' '), runs.find((r) => r.id === i.run_id)?.code ?? '—', i.method])));

  out.push('## 7. Clock synchronisation', '');
  out.push(table(['ID', 'Machine', 'Checked', 'Service', 'Offset (ms)', 'Threshold (ms)', 'Result'], clocks.map((c) => [c.code, c.device_id ? d.name.device(c.device_id) : c.machine_label, c.checked_at, c.sync_service, c.offset_ms ?? 'not measured', c.threshold_ms ?? 'not set', c.sync_status])));

  out.push('## 8. Known limitations and unresolved problems', '');
  out.push(table(['ID', 'Problem', 'Severity', 'Reported'], openProblems.map((p) => [p.code, p.title, p.severity, p.reported_on])));

  out.push('## 9. Data-quality warnings and documented exceptions', '');
  const active = d.findings.filter((f) => !f.excepted);
  const excepted = d.findings.filter((f) => f.excepted);
  out.push('Active findings (a methodology concern is not proof that data is invalid):', '');
  out.push(table(['Severity', 'Type', 'Rule', 'Record', 'Finding'], active.map((f) => [f.severity, f.kind === 'data_quality' ? 'data quality' : 'methodology (review)', `${f.ruleKey} v${f.ruleVersion}`, f.recordCode, f.message])));
  out.push('Documented exceptions:', '');
  out.push(table(['Rule', 'Record', 'Finding', 'Reason'], excepted.map((f) => [`${f.ruleKey} v${f.ruleVersion}`, f.recordCode, f.message, f.exceptionReason])));
  return out.join('\n');
}

export function buildWeeklyReport(d: DigestInput): string {
  const inRange = (date: string | null | undefined) => Boolean(date && date >= d.from && date <= d.to);
  const reports = live(d.reports).filter((r) => inRange(r.report_date)).sort((a, b) => a.report_date.localeCompare(b.report_date));
  const out: string[] = [`# Weekly activity report: ${d.from} to ${d.to}`, '', `Generated ${d.generatedAt} (${d.tz}) by ${d.generatedBy} from database records.`, ''];
  const hours = reports.reduce((s, r) => s + (Number(r.total_hours) || 0), 0);
  out.push(`- Team reports: ${reports.length} (${reports.filter((r) => r.status === 'submitted').length} submitted), ${hours} recorded hours`);
  out.push(`- Captures: ${live(d.captures).filter((c) => inRange(d.dateOf(c.started_at))).length}`);
  out.push(`- Attack runs: ${live(d.runs).filter((r) => inRange(r.experiment_date)).length}`);
  out.push(`- Configuration changes: ${live(d.configs).filter((c) => inRange(d.dateOf(c.changed_at))).length}`);
  out.push(`- Problems opened: ${live(d.problems).filter((p) => inRange(p.reported_on)).length}, resolved: ${live(d.problems).filter((p) => inRange(p.resolved_on)).length}`);
  out.push(`- Decisions: ${live(d.decisions).filter((x) => inRange(x.decided_on)).length}`, '');
  out.push('## Daily reports', '');
  if (!reports.length) out.push('_No reports in this period._');
  for (const r of reports) {
    out.push(`### ${r.report_date} — ${r.status}${r.submitted_by ? ` (submitted by ${d.name.member(r.submitted_by)})` : ''}`, '');
    out.push(`Hours: ${r.total_hours ?? '—'}`, '');
    if (r.work_done) out.push(`**Work done:** ${r.work_done}`, '');
    if (r.outcomes) out.push(`**Outcomes:** ${r.outcomes}`, '');
    if (r.impact) out.push(`**Impact:** ${r.impact}`, '');
    if (r.problems_text) out.push(`**Problems:** ${r.problems_text}`, '');
    if (r.decisions_text) out.push(`**Decisions:** ${r.decisions_text}`, '');
    if (r.next_step) out.push(`**Next step:** ${r.next_step}`, '');
  }
  return out.join('\n');
}
