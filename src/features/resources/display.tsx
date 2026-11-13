import type { ReactNode } from 'react';
import type { Option } from '@/components/ui/Field';
import { refLabel, type Lookups } from '@/hooks/useLookups';
import { formatDate } from '@/utils/time';
import type { FieldDef, Values } from './types';

/** Render a stored value for read-only display. */
export function displayValue(field: FieldDef, value: unknown, lk: Lookups, row: Values): ReactNode {
  if (value === null || value === undefined || value === '') return <span className="text-muted">—</span>;
  switch (field.type) {
    case 'date':
      return formatDate(value as string);
    case 'time':
      return <span className="font-mono text-[13px]">{String(value).slice(0, 8)}</span>;
    case 'member':
      return lk.memberName(value as string);
    case 'ref':
      return refLabel(lk, field.refTable ?? '', value as string);
    case 'codes':
      return (
        <span className="flex flex-col gap-0.5">
          {(Array.isArray(value) ? value : [value]).map((c) => (
            <span key={String(c)}>{refLabel(lk, 'device_map', String(c))}</span>
          ))}
        </span>
      );
    case 'select': {
      const opts = typeof field.options === 'function' ? field.options(lk, row) : field.options;
      return (opts as Option[] | undefined)?.find((o) => o.value === String(value))?.label ?? String(value);
    }
    default:
      return field.mono ? <span className="font-mono text-[13px]">{String(value)}</span> : String(value);
  }
}
