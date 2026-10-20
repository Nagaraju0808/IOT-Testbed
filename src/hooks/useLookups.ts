/**
 * Reference data used by forms and tables across modules (all small
 * tables for a three-person lab). Cached by React Query.
 */
import { useMemo } from 'react';
import type { AttackRun, Capture, ConfigChange, Decision, Problem } from '@/types/db';
import { useAuth } from './useAuth';
import { useDevices, useMetricDefs, usePhases, useRows, useSettings, useTeam } from './useData';

export function useLookups() {
  const { member } = useAuth();
  const me = member?.user_id ?? null;
  const team = useTeam();
  const devices = useDevices();
  const phases = usePhases();
  const settings = useSettings();
  const metrics = useMetricDefs();
  const captures = useRows<Capture>('captures', { orderBy: 'started_at', ascending: false });
  const runs = useRows<AttackRun>('attack_runs', { orderBy: 'experiment_date', ascending: false });
  const configs = useRows<ConfigChange>('config_changes', { orderBy: 'changed_at', ascending: false });
  const problems = useRows<Problem>('problems', { orderBy: 'reported_on', ascending: false });
  const decisions = useRows<Decision>('decisions', { orderBy: 'decided_on', ascending: false });

  const all = [team, devices, phases, settings, metrics, captures, runs, configs, problems, decisions];
  const isLoading = all.some((q) => q.isLoading);
  const error = all.find((q) => q.error)?.error ?? null;

  return useMemo(() => {
    const byId = <T extends { id: string }>(rows: T[] | undefined) => new Map((rows ?? []).map((r) => [r.id, r]));
    const captureMap = byId(captures.data);
    const runMap = byId(runs.data);
    const configMap = byId(configs.data);
    const problemMap = byId(problems.data);
    const decisionMap = byId(decisions.data);
    return {
      isLoading,
      error,
      me,
      tz: settings.settings.tz,
      settings: settings.settings,
      members: team.members,
      memberName: team.name,
      memberById: team.byId,
      devices: devices.devices,
      deviceName: devices.name,
      deviceById: devices.byId,
      phases: phases.phases,
      phaseLabel: phases.label,
      phaseByCode: phases.byCode,
      metrics: metrics.metrics,
      metricByKey: metrics.byKey,
      captures: captures.data ?? [],
      captureById: captureMap,
      runs: runs.data ?? [],
      runById: runMap,
      configs: configs.data ?? [],
      configById: configMap,
      problems: problems.data ?? [],
      problemById: problemMap,
      decisions: decisions.data ?? [],
      decisionById: decisionMap,
      refetch: () => all.forEach((q) => void q.refetch()),
    };
  }, [me, isLoading, error, team.data, devices.data, phases.data, settings.data, metrics.data, captures.data, runs.data, configs.data, problems.data, decisions.data]);
}

export type Lookups = ReturnType<typeof useLookups>;

/** Human label for a referenced record. */
export function refLabel(lk: Lookups, table: string, id: string | null | undefined): string {
  if (!id) return '—';
  switch (table) {
    case 'captures':
      return lk.captureById.get(id)?.filename ?? 'Capture (in Trash or missing)';
    case 'attack_runs': {
      const r = lk.runById.get(id);
      return r ? `${r.code} · ${r.attack_type} · ${r.intensity}` : 'Run (in Trash or missing)';
    }
    case 'config_changes': {
      const c = lk.configById.get(id);
      return c ? `${c.code} · ${c.new_config.slice(0, 60)}` : 'Config change (in Trash or missing)';
    }
    case 'problems': {
      const p = lk.problemById.get(id);
      return p ? `${p.code} · ${p.title}` : 'Problem (in Trash or missing)';
    }
    case 'decisions': {
      const d = lk.decisionById.get(id);
      return d ? `${d.code} · ${d.statement.slice(0, 60)}` : 'Decision (in Trash or missing)';
    }
    case 'devices':
      return lk.deviceName(id);
    case 'team_members':
      return lk.memberName(id);
    default:
      return id;
  }
}

export function refOptions(lk: Lookups, table: string): { value: string; label: string }[] {
  switch (table) {
    case 'captures':
      return lk.captures.map((c) => ({ value: c.id, label: `${c.filename}` }));
    case 'attack_runs':
      return lk.runs.map((r) => ({ value: r.id, label: refLabel(lk, 'attack_runs', r.id) }));
    case 'config_changes':
      return lk.configs.map((c) => ({ value: c.id, label: refLabel(lk, 'config_changes', c.id) }));
    case 'problems':
      return lk.problems.map((p) => ({ value: p.id, label: refLabel(lk, 'problems', p.id) }));
    case 'decisions':
      return lk.decisions.map((d) => ({ value: d.id, label: refLabel(lk, 'decisions', d.id) }));
    case 'devices':
      return lk.devices.map((d) => ({ value: d.id, label: d.name }));
    case 'team_members':
      return lk.members.map((m) => ({ value: m.user_id, label: m.display_name }));
    default:
      return [];
  }
}
