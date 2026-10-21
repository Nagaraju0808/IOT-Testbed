/**
 * Reference data used by forms and tables (all small tables for a
 * three-person lab). Cached by React Query.
 */
import { useMemo } from 'react';
import type { DeviceMapEntry } from '@/types/db';
import { useAuth } from './useAuth';
import { useRows, useSettings, useTeam } from './useData';

export function useLookups() {
  const { member } = useAuth();
  const me = member?.user_id ?? null;
  const team = useTeam();
  const settings = useSettings();
  const deviceMap = useRows<DeviceMapEntry>('device_map', { orderBy: 'code', ascending: true });

  const all = [team, settings, deviceMap];
  const isLoading = all.some((q) => q.isLoading);
  const error = all.find((q) => q.error)?.error ?? null;

  return useMemo(() => {
    const codes = deviceMap.data ?? [];
    const byCode = new Map(codes.map((d) => [d.code, d]));
    return {
      isLoading,
      error,
      me,
      tz: settings.settings.tz,
      members: team.members,
      memberName: team.name,
      memberById: team.byId,
      deviceMap: codes,
      deviceByCode: byCode,
      refetch: () => all.forEach((q) => void q.refetch()),
    };
  }, [me, isLoading, error, team.data, settings.data, deviceMap.data]);
}

export type Lookups = ReturnType<typeof useLookups>;

export function refOptions(lk: Lookups, table: string): { value: string; label: string }[] {
  switch (table) {
    case 'team_members':
      return lk.members.map((m) => ({ value: m.user_id, label: m.display_name }));
    case 'device_map':
      return lk.deviceMap.map((d) => ({ value: d.code, label: `${d.code} — ${d.device}` }));
    default:
      return [];
  }
}

export function refLabel(lk: Lookups, table: string, id: string | null | undefined): string {
  if (!id) return '—';
  if (table === 'team_members') return lk.memberName(id);
  if (table === 'device_map') {
    const d = lk.deviceByCode.get(id);
    return d ? `${d.code} — ${d.device}` : id;
  }
  return id;
}
