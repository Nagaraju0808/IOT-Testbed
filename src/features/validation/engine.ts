/**
 * Research-methodology validation engine (Module L).
 *
 * Pure functions: given the current records and the configurable rules,
 * return findings. The engine NEVER modifies data. A finding is either
 *   - kind "data_quality": a confirmed data-quality failure (e.g. a run with
 *     no capture link, an unverified checksum), or
 *   - kind "methodology": a concern that needs human review; it does not by
 *     itself mean the dataset is invalid.
 * Findings matching an active documented exception are marked `excepted`.
 */
import type {
  AttackRun,
  Capture,
  ClockCheck,
  ConfigChange,
  DailyReport,
  ImpactMeasurement,
  ValidationException,
  ValidationRule,
} from '@/types/db';

export interface ValidationInput {
  rules: ValidationRule[];
  exceptions: ValidationException[];
  runs: AttackRun[];
  runSources: { run_id: string; device_id: string }[];
  captures: Capture[];
  impacts: ImpactMeasurement[];
  clockChecks: ClockCheck[];
  configs: ConfigChange[];
  reports: DailyReport[];
  reportConfigs: { report_id: string; config_change_id: string }[];
  clockThresholdMs: number | null;
  machineName?: (check: ClockCheck) => string;
  now?: Date;
}

export interface Finding {
  id: string; // stable key: rule + record (+ suffix)
  ruleKey: string;
  ruleVersion: number;
  ruleTitle: string;
  severity: ValidationRule['severity'];
  kind: ValidationRule['kind'];
  table: string | null;
  recordId: string | null;
  recordCode: string | null;
  message: string;
  explanation: string;
  resolution: string;
  excepted: boolean;
  exceptionId: string | null;
  exceptionReason: string | null;
  notConfigured?: boolean;
}

const EXECUTED = new Set(['executed', 'validated']);
const live = <T extends { deleted_at: string | null }>(rows: T[]) => rows.filter((r) => !r.deleted_at);

type Emit = (f: Omit<Finding, 'id' | 'ruleKey' | 'ruleVersion' | 'ruleTitle' | 'severity' | 'kind' | 'explanation' | 'resolution' | 'excepted' | 'exceptionId' | 'exceptionReason'> & { suffix?: string }) => void;

type RuleImpl = (rule: ValidationRule, input: Required<Pick<ValidationInput, 'now'>> & ValidationInput, emit: Emit) => void;

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export const RULES: Record<string, RuleImpl> = {
  R01_MIN_SOURCE_NODES(rule, input, emit) {
    const min = num(rule.params.min_source_nodes);
    if (min === null) {
      emit({ table: null, recordId: null, recordCode: null, notConfigured: true,
        message: 'Minimum source-node count is not configured yet. Set it in Settings › Validation rules.' });
      return;
    }
    const counts = new Map<string, number>();
    for (const s of input.runSources) counts.set(s.run_id, (counts.get(s.run_id) ?? 0) + 1);
    for (const run of live(input.runs)) {
      if (!EXECUTED.has(run.status)) continue;
      const n = counts.get(run.id) ?? 0;
      if (n < min) {
        emit({ table: 'attack_runs', recordId: run.id, recordCode: run.code,
          message: `${run.code} used ${n} source node${n === 1 ? '' : 's'}; the design requires at least ${min}.` });
      }
    }
  },

  R02_BENIGN_BACKGROUND(rule, input, emit) {
    if (rule.params.required === false) return;
    for (const run of live(input.runs)) {
      if (!EXECUTED.has(run.status) || run.benign_background === 'running') continue;
      emit({ table: 'attack_runs', recordId: run.id, recordCode: run.code,
        message: run.benign_background === 'not_running'
          ? `${run.code} was recorded with benign background traffic NOT running.`
          : `${run.code} has no record of whether benign background traffic was running.` });
    }
  },

  R03_INTENSITY_BALANCE(rule, input, emit) {
    const required = Array.isArray(rule.params.required_tiers) ? (rule.params.required_tiers as string[]) : [];
    const minPerTier = num(rule.params.min_runs_per_tier);
    if (required.length === 0) return;
    const byType = new Map<string, Map<string, number>>();
    for (const run of live(input.runs)) {
      if (!EXECUTED.has(run.status)) continue;
      const type = run.attack_type.trim();
      const tiers = byType.get(type) ?? new Map<string, number>();
      tiers.set(run.intensity, (tiers.get(run.intensity) ?? 0) + 1);
      byType.set(type, tiers);
    }
    for (const [type, tiers] of byType) {
      const present = [...tiers.keys()];
      const missing = required.filter((t) => !tiers.has(t));
      const key = `type:${type}`;
      if (present.length === 1 && present[0] === 'high' && required.length > 1) {
        emit({ table: 'attack_runs', recordId: null, recordCode: type, suffix: key,
          message: `All executed "${type}" runs are high intensity. The planned matrix also requires: ${missing.join(', ')}.` });
      } else if (missing.length) {
        emit({ table: 'attack_runs', recordId: null, recordCode: type, suffix: key,
          message: `"${type}" has no executed runs for tier(s): ${missing.join(', ')}.` });
      }
      if (minPerTier !== null) {
        const short = required.filter((t) => (tiers.get(t) ?? 0) > 0 && (tiers.get(t) ?? 0) < minPerTier);
        if (short.length) {
          emit({ table: 'attack_runs', recordId: null, recordCode: type, suffix: `${key}:min`,
            message: `"${type}" has fewer than ${minPerTier} runs for tier(s): ${short.join(', ')}.` });
        }
      }
    }
  },

  R04_ISOLATION_CONFIRMED(rule, input, emit) {
    if (rule.params.required === false) return;
    for (const run of live(input.runs)) {
      if (EXECUTED.has(run.status) && !run.isolation_confirmed) {
        emit({ table: 'attack_runs', recordId: run.id, recordCode: run.code,
          message: `${run.code} has no internet-isolation confirmation.` });
      }
    }
  },

  R05_CAPTURE_LINK(_rule, input, emit) {
    const captures = new Map(live(input.captures).map((c) => [c.id, c]));
    for (const run of live(input.runs)) {
      if (!EXECUTED.has(run.status)) continue;
      if (!run.capture_id) {
        emit({ table: 'attack_runs', recordId: run.id, recordCode: run.code, message: `${run.code} is not linked to a capture record.` });
      } else if (!captures.has(run.capture_id)) {
        emit({ table: 'attack_runs', recordId: run.id, recordCode: run.code,
          message: `${run.code} links to a capture that is in Trash or not accessible.` });
      }
    }
  },

  R06_CHECKSUM(rule, input, emit) {
    const acceptRecorded = rule.params.accept_recorded === true;
    for (const c of live(input.captures)) {
      if (c.checksum_status === 'verified') continue;
      if (c.checksum_status === 'recorded' && acceptRecorded) continue;
      const msg =
        c.checksum_status === 'pending' ? `${c.filename} has no SHA-256 checksum yet.`
        : c.checksum_status === 'mismatch' ? `${c.filename}: the file's checksum did NOT match the stored value.`
        : `${c.filename}: checksum was entered manually and has not been verified from the file contents.`;
      emit({ table: 'captures', recordId: c.id, recordCode: c.code, message: msg });
    }
  },

  R07_CLOCK_OFFSET(rule, input, emit) {
    if (input.clockThresholdMs === null) {
      emit({ table: null, recordId: null, recordCode: null, notConfigured: true,
        message: 'The approved clock-offset threshold is not configured. Set it in Settings before relying on clock checks.' });
    }
    const maxAge = num(rule.params.max_age_hours);
    const name = input.machineName ?? ((c: ClockCheck) => c.machine_label ?? c.device_id ?? '?');
    const latest = new Map<string, ClockCheck>();
    for (const c of live(input.clockChecks)) {
      const key = c.device_id ?? `label:${(c.machine_label ?? '').toLowerCase()}`;
      const prev = latest.get(key);
      if (!prev || c.checked_at > prev.checked_at) latest.set(key, c);
    }
    for (const c of latest.values()) {
      const m = name(c);
      if (c.sync_status === 'exceeds_threshold') {
        emit({ table: 'clock_checks', recordId: c.id, recordCode: c.code,
          message: `${m}: offset ${c.offset_ms} ms exceeds the ${c.threshold_ms} ms threshold.` });
      } else if (c.sync_status === 'not_measured') {
        emit({ table: 'clock_checks', recordId: c.id, recordCode: c.code, message: `${m}: latest check has no measured offset.` });
      } else if (c.sync_status === 'no_threshold') {
        emit({ table: 'clock_checks', recordId: c.id, recordCode: c.code, message: `${m}: latest check was recorded without a threshold.` });
      }
      if (maxAge !== null) {
        const ageH = (input.now.getTime() - new Date(c.checked_at).getTime()) / 3_600_000;
        if (ageH > maxAge) {
          emit({ table: 'clock_checks', recordId: c.id, recordCode: c.code, suffix: 'stale',
            message: `${m}: latest clock check is ${Math.floor(ageH)} h old (limit ${maxAge} h).` });
        }
      }
    }
  },

  R08_IMPACT_OBSERVATIONS(rule, input, emit) {
    if (rule.params.required === false) return;
    const withImpact = new Set(live(input.impacts).map((i) => i.run_id).filter(Boolean));
    for (const run of live(input.runs)) {
      if (EXECUTED.has(run.status) && !withImpact.has(run.id)) {
        emit({ table: 'attack_runs', recordId: run.id, recordCode: run.code,
          message: `${run.code} has no device-impact observations (not even "unavailable").` });
      }
    }
  },

  R09_TIMESTAMP_CONFLICT(rule, input, emit) {
    const tol = (num(rule.params.tolerance_seconds) ?? 0) * 1000;
    const captures = new Map(live(input.captures).map((c) => [c.id, c]));
    for (const run of live(input.runs)) {
      const cap = run.capture_id ? captures.get(run.capture_id) : undefined;
      if (!cap) continue;
      const problems: string[] = [];
      if (run.started_at && new Date(cap.started_at).getTime() > new Date(run.started_at).getTime() + tol) {
        problems.push('capture started after the run started');
      }
      if (run.ended_at && new Date(cap.stopped_at).getTime() < new Date(run.ended_at).getTime() - tol) {
        problems.push('capture stopped before the run ended');
      }
      if (run.started_at && new Date(run.started_at).getTime() > new Date(cap.stopped_at).getTime()) {
        problems.push('run started after the capture stopped');
      }
      if (cap.phase_code !== run.phase_code) problems.push(`capture is phase ${cap.phase_code}, run is phase ${run.phase_code}`);
      if (cap.traffic_class !== 'attack') problems.push('linked capture is labelled benign');
      if (cap.intensity && cap.intensity !== run.intensity) problems.push(`capture intensity ${cap.intensity} ≠ run intensity ${run.intensity}`);
      if (problems.length) {
        emit({ table: 'attack_runs', recordId: run.id, recordCode: run.code,
          message: `${run.code} ↔ ${cap.filename}: ${problems.join('; ')}.` });
      }
    }
  },

  R10_INCOMPLETE_RECORDS(rule, input, emit) {
    const days = num(rule.params.pending_config_days) ?? 2;
    for (const c of live(input.configs)) {
      const age = (input.now.getTime() - new Date(c.changed_at).getTime()) / 86_400_000;
      if (c.verification === 'pending' && age > days) {
        emit({ table: 'config_changes', recordId: c.id, recordCode: c.code,
          message: `${c.code} has been pending verification for ${Math.floor(age)} days.` });
      }
    }
    for (const r of live(input.runs)) {
      if (EXECUTED.has(r.status) && (!r.tool_name || !r.tool_version)) {
        emit({ table: 'attack_runs', recordId: r.id, recordCode: r.code, suffix: 'tool',
          message: `${r.code} is missing the tool name or version.` });
      }
    }
    const linked = new Set(input.reportConfigs.map((l) => l.report_id));
    for (const rep of live(input.reports)) {
      if (rep.status === 'submitted' && !rep.no_config_change && !linked.has(rep.id)) {
        emit({ table: 'daily_reports', recordId: rep.id, recordCode: rep.code,
          message: `${rep.code} (${rep.report_date}): section 3 links no configuration change and "no change" is not ticked.` });
      }
    }
  },
};

export function runValidation(input: ValidationInput): Finding[] {
  const now = input.now ?? new Date();
  const findings: Finding[] = [];
  const exceptions = live(input.exceptions);

  for (const rule of input.rules) {
    if (!rule.enabled) continue;
    const impl = RULES[rule.key];
    if (!impl) continue;
    impl(rule, { ...input, now }, (f) => {
      const exc = f.recordId
        ? exceptions.find((e) => e.rule_key === rule.key && e.record_id === f.recordId)
        : undefined;
      findings.push({
        id: `${rule.key}:${f.recordId ?? f.recordCode ?? 'global'}${f.suffix ? ':' + f.suffix : ''}`,
        ruleKey: rule.key,
        ruleVersion: rule.version,
        ruleTitle: rule.title,
        severity: f.notConfigured ? 'info' : rule.severity,
        kind: rule.kind,
        table: f.table,
        recordId: f.recordId,
        recordCode: f.recordCode,
        message: f.message,
        explanation: rule.description,
        resolution: rule.resolution_hint,
        excepted: Boolean(exc),
        exceptionId: exc?.id ?? null,
        exceptionReason: exc?.reason ?? null,
        notConfigured: f.notConfigured,
      });
    });
  }
  const order = { error: 0, warning: 1, info: 2 };
  return findings.sort((a, b) => Number(a.excepted) - Number(b.excepted) || order[a.severity] - order[b.severity]);
}

export function summarize(findings: Finding[]) {
  const active = findings.filter((f) => !f.excepted);
  return {
    errors: active.filter((f) => f.severity === 'error').length,
    warnings: active.filter((f) => f.severity === 'warning').length,
    info: active.filter((f) => f.severity === 'info').length,
    excepted: findings.length - active.length,
    dataQuality: active.filter((f) => f.kind === 'data_quality' && f.severity !== 'info').length,
    methodology: active.filter((f) => f.kind === 'methodology' && f.severity !== 'info').length,
  };
}
