/**
 * React Query wrappers around services/api. Query keys start with the
 * table name so a save can refresh everything that depends on it.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { listPlain, listRows, type ListOptions } from '@/services/api';
import type { AppSetting, Device, MetricDefinition, ResearchPhase, TeamMember } from '@/types/db';
import { DEFAULT_NAMING, type NamingConfig } from '@/utils/filename';
import { DEFAULT_TZ } from '@/utils/time';

export function useRows<T>(table: string, opts: ListOptions = {}, enabled = true) {
  return useQuery({ queryKey: [table, 'rows', opts], queryFn: () => listRows<T>(table, opts), enabled });
}

export function usePlain<T>(table: string, opts: Omit<ListOptions, 'includeDeleted' | 'onlyDeleted'> = {}, enabled = true) {
  return useQuery({ queryKey: [table, 'plain', opts], queryFn: () => listPlain<T>(table, opts), enabled });
}

/** After any write, refetch all cached queries (datasets are small). */
export function useRefreshAll() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries();
}

export function useSaveMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const refresh = useRefreshAll();
  return useMutation({ mutationFn: fn, onSuccess: () => refresh() });
}

export function useTeam() {
  const q = usePlain<TeamMember>('team_members', { orderBy: 'display_name', ascending: true });
  const byId = useMemo(() => new Map((q.data ?? []).map((m) => [m.user_id, m])), [q.data]);
  return {
    ...q,
    members: q.data ?? [],
    byId,
    name: (id: string | null | undefined) => (id ? byId.get(id)?.display_name ?? 'Unknown member' : '—'),
  };
}

export function useDevices(includeDeleted = false) {
  const q = useRows<Device>('devices', { orderBy: 'name', ascending: true, includeDeleted });
  const byId = useMemo(() => new Map((q.data ?? []).map((d) => [d.id, d])), [q.data]);
  return { ...q, devices: q.data ?? [], byId, name: (id: string | null | undefined) => (id ? byId.get(id)?.name ?? 'Unknown device' : '—') };
}

export function usePhases() {
  const q = usePlain<ResearchPhase>('research_phases', { orderBy: 'sort_order', ascending: true });
  const byCode = useMemo(() => new Map((q.data ?? []).map((p) => [p.code, p])), [q.data]);
  return { ...q, phases: q.data ?? [], byCode, label: (code: string | null | undefined) => (code ? byCode.get(code)?.label ?? code : '—') };
}

export function useMetricDefs() {
  const q = usePlain<MetricDefinition>('metric_definitions', { orderBy: 'sort_order', ascending: true });
  const byKey = useMemo(() => new Map((q.data ?? []).map((m) => [m.key, m])), [q.data]);
  return { ...q, metrics: q.data ?? [], byKey };
}

export interface Settings {
  tz: string;
  clockThresholdMs: number | null;
  naming: NamingConfig;
  scheduleStart: string | null;
  raw: AppSetting[];
}

export function settingsFromRows(rows: AppSetting[]): Settings {
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const str = (k: string) => (typeof map.get(k) === 'string' ? (map.get(k) as string) : null);
  const n = map.get('clock.threshold_ms');
  const tokens = map.get('naming.intensity_tokens');
  return {
    tz: str('app.timezone') ?? DEFAULT_TZ,
    clockThresholdMs: typeof n === 'number' && n > 0 ? n : null,
    naming: {
      attackPattern: str('naming.attack_pattern') ?? DEFAULT_NAMING.attackPattern,
      benignPattern: str('naming.benign_pattern') ?? DEFAULT_NAMING.benignPattern,
      extension: str('naming.extension') ?? DEFAULT_NAMING.extension,
      intensityTokens:
        tokens && typeof tokens === 'object' ? { ...DEFAULT_NAMING.intensityTokens, ...(tokens as object) } : DEFAULT_NAMING.intensityTokens,
    },
    scheduleStart: str('schedule.start_date'),
    raw: rows,
  };
}

export function useSettings() {
  const q = usePlain<AppSetting>('app_settings', { orderBy: 'key', ascending: true });
  const settings = useMemo(() => settingsFromRows(q.data ?? []), [q.data]);
  return { ...q, settings };
}
