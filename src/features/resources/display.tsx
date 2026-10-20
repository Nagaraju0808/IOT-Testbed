import type { ReactNode } from 'react';
import { StatusBadge } from '@/components/ui/Badge';
import type { Option } from '@/components/ui/Field';
import { refLabel, type Lookups } from '@/hooks/useLookups';
import { formatDate, formatDateTime } from '@/utils/time';
import type { FieldDef, Values } from './types';

const STATUS_LIKE = /status|verification|availability|condition|severity|intensity|traffic_class|benign_background|isolation/;

/** Render a stored value for read-only display. */
export function displayValue(field: FieldDef, value: unknown, lk: Lookups, row: Values, linkIds?: string[]): ReactNode {
  if (field.type === 'links') {
    const ids = linkIds ?? [];
    if (!ids.length) return <span className="text-muted">None linked</span>;
    return (
      <ul className="flex flex-col gap-0.5">
        {ids.map((id) => (
          <li key={id}>{refLabel(lk, field.refTable ?? '', id)}</li>
        ))}
      </ul>
    );
  }
  if (value === null || value === undefined || value === '') return <span className="text-muted">—</span>;
  switch (field.type) {
    case 'boolean':
      return value ? 'Yes' : 'No';
    case 'datetime':
      return formatDateTime(value as string, (row.timezone as string) || lk.tz);
    case 'date':
      return formatDate(value as string);
    case 'time':
      return String(value).slice(0, 5);
    case 'member':
      return lk.memberName(value as string);
    case 'device':
      return lk.deviceName(value as string);
    case 'phase':
      return lk.phaseLabel(value as string);
    case 'ref':
      return refLabel(lk, field.refTable ?? '', value as string);
    case 'tags':
      return Array.isArray(value) && value.length ? (value as string[]).join(', ') : <span className="text-muted">—</span>;
    case 'select': {
      if (STATUS_LIKE.test(field.name)) return <StatusBadge value={String(value)} />;
      const opts = typeof field.options === 'function' ? field.options(lk, row) : field.options;
      return (opts as Option[] | undefined)?.find((o) => o.value === value)?.label ?? String(value);
    }
    default:
      return field.mono ? <span className="font-mono text-[13px]">{String(value)}</span> : String(value);
  }
}
