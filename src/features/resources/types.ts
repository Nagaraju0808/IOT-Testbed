import type { ReactNode } from 'react';
import type { Column } from '@/components/ui/DataTable';
import type { Option } from '@/components/ui/Field';
import type { IconName } from '@/components/ui/Icon';
import type { Lookups } from '@/hooks/useLookups';

export type Values = Record<string, unknown>;

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'integer'
  | 'date'
  | 'time' // HH:MM:SS
  | 'select'
  | 'member' // team_members.user_id
  | 'ref' // a value from another list, see refTable
  | 'codes'; // several Device map codes (text[])

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean | ((v: Values) => boolean);
  options?: Option[] | ((lk: Lookups, v: Values) => Option[]);
  /** list used by 'ref' fields */
  refTable?: 'device_map' | 'team_members' | 'activity_schedule';
  help?: ReactNode;
  placeholder?: string;
  mono?: boolean;
  rows?: number;
  wide?: boolean;
  showIf?: (v: Values) => boolean;
  /** default for new records */
  initial?: (lk: Lookups) => unknown;
  /** value filled in from the other fields of a new record, until the user changes this field */
  suggest?: (lk: Lookups, v: Values) => string | null;
  /** value cannot be changed after the record is created */
  fixedAfterCreate?: boolean;
  min?: number;
  max?: number;
}

export interface FilterDef {
  name: string;
  label: string;
  options: (lk: Lookups) => Option[];
  /** custom predicate; default compares String(row[name]) === value */
  test?: (row: Values, value: string) => boolean;
}

export interface ResourceDef<T extends { id: string; code: string }> {
  table: string;
  title: string;
  singular: string;
  path: string;
  icon: IconName;
  eyebrow?: string;
  intro?: ReactNode;
  fields: FieldDef[];
  columns: (lk: Lookups) => Column<T>[];
  search: (row: T, lk: Lookups) => string;
  filters?: FilterDef[];
  /** column used for the date-range filter */
  dateField?: keyof T & string;
  /** column used for the member filter */
  memberField?: keyof T & string;
  orderBy: string;
  ascending?: boolean;
  /** secondary sort (applied in the browser) */
  sort?: (a: T, b: T) => number;
  describe: (row: T, lk: Lookups) => string;
  /** extra validation (field -> message). The database validates again. */
  validate?: (v: Values, lk: Lookups, original: T | null) => Record<string, string>;
  /** edits must give a reason (sent as change_reason, kept in the history) */
  reasonOnEdit?: boolean;
  /** context panel shown beside the History card */
  aside?: (row: T, lk: Lookups) => ReactNode;
  /** extra overview content */
  overviewExtra?: (row: T, lk: Lookups) => ReactNode;
  /** CSV column order/headers matching the spreadsheet */
  csv?: (lk: Lookups) => { header: string; value: (row: T) => unknown }[];
}
