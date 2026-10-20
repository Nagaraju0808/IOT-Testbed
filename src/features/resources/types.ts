import type { ReactNode } from 'react';
import type { Column } from '@/components/ui/DataTable';
import type { Option } from '@/components/ui/Field';
import type { IconName } from '@/components/ui/Icon';
import type { Lookups } from '@/hooks/useLookups';
import type { LinkTable } from './links';

export type Values = Record<string, unknown>;

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'integer'
  | 'date'
  | 'time'
  | 'datetime' // stored as timestamptz, edited in the team timezone
  | 'select'
  | 'boolean'
  | 'member' // team_members.user_id
  | 'device'
  | 'phase'
  | 'ref' // single foreign key, see refTable
  | 'links' // many-to-many through a link table (chips)
  | 'tags'; // text[] edited as comma-separated values

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean | ((v: Values) => boolean);
  options?: Option[] | ((lk: Lookups, v: Values) => Option[]);
  /** referenced table for 'ref' / 'links' */
  refTable?: 'captures' | 'attack_runs' | 'config_changes' | 'problems' | 'decisions' | 'devices' | 'team_members';
  link?: LinkTable;
  help?: ReactNode;
  placeholder?: string;
  mono?: boolean;
  rows?: number;
  wide?: boolean;
  showIf?: (v: Values) => boolean;
  /** default for new records */
  initial?: (lk: Lookups) => unknown;
  /** changing this on an existing record needs a reason (stored as change_reason) */
  guarded?: boolean;
  min?: number;
  max?: number;
  step?: string;
  /** group heading shown above this field */
  section?: string;
}

export interface FilterDef {
  name: string;
  label: string;
  options: (lk: Lookups) => Option[];
  /** custom predicate; default compares row[name] === value */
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
  describe: (row: T, lk: Lookups) => string;
  /** status shown next to the detail title */
  statusOf?: (row: T) => string | null;
  /** extra validation (field -> message). The database validates again. */
  validate?: (v: Values, lk: Lookups, original: T | null) => Record<string, string>;
  /** do guarded-field changes need a reason for this record? (default: yes when editing) */
  reasonRequired?: (original: T, v: Values) => boolean;
  /** extra content for the detail page "Related" tab */
  related?: (row: T, lk: Lookups) => ReactNode;
  /** extra overview content (e.g. tools) */
  overviewExtra?: (row: T, lk: Lookups) => ReactNode;
  /** custom form instead of the generic one */
  customForm?: boolean;
}
