/**
 * React Query wrappers around services/api. Query keys start with the
 * table name so a save can refresh everything that depends on it.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { listPlain, listRows, type ListOptions } from '@/services/api';
import type { AppSetting, TeamMember } from '@/types/db';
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

export interface Settings {
  tz: string;
}

export function settingsFromRows(rows: AppSetting[]): Settings {
  const tz = rows.find((r) => r.key === 'app.timezone')?.value;
  return { tz: typeof tz === 'string' ? tz : DEFAULT_TZ };
}

export function useSettings() {
  const q = usePlain<AppSetting>('app_settings', { orderBy: 'key', ascending: true });
  const settings = useMemo(() => settingsFromRows(q.data ?? []), [q.data]);
  return { ...q, settings };
}
