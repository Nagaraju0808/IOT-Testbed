/** Option lists shared by forms and filters. Values match the SQL check constraints. */
import type { Option } from '@/components/ui/Field';
import { ACTIONS, CHECK_VALUES, METHODS } from './sheets/data';

export const DEVICE_STATUS: Option[] = [
  { value: 'online', label: 'Online' },
  { value: 'offline', label: 'Offline' },
  { value: 'unknown', label: 'Not recorded' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'retired', label: 'Retired' },
];

export const ACTION_OPTIONS: Option[] = ACTIONS.map((a) => ({ value: a, label: a }));
export const METHOD_OPTIONS: Option[] = METHODS.map((m) => ({ value: m, label: m }));
export const CHECK_OPTIONS: Option[] = CHECK_VALUES;
export const YES_NO: Option[] = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];
export const SCRIPTED: Option[] = [
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' },
];
