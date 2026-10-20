/**
 * Conversion between database rows and form state for the generic
 * resource form. Kept separate (and pure) so it can be unit tested.
 */
import { isoToLocalInput, localInputToIso } from '@/utils/time';
import type { FieldDef, Values } from './types';

export type FormState = Record<string, string | boolean | string[]>;

export function toFormValue(field: FieldDef, value: unknown, tz: string): string | boolean | string[] {
  switch (field.type) {
    case 'boolean':
      return Boolean(value);
    case 'links':
      return Array.isArray(value) ? (value as string[]) : [];
    case 'tags':
      return Array.isArray(value) ? (value as string[]).join(', ') : '';
    case 'datetime':
      return isoToLocalInput(value as string | null, tz);
    case 'time':
      return typeof value === 'string' ? value.slice(0, 5) : '';
    default:
      return value === null || value === undefined ? '' : String(value);
  }
}

export function fromFormValue(field: FieldDef, value: string | boolean | string[], tz: string): unknown {
  switch (field.type) {
    case 'boolean':
      return Boolean(value);
    case 'links':
      return value as string[];
    case 'tags':
      return String(value)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    case 'number': {
      const s = String(value).trim();
      return s === '' ? null : Number(s);
    }
    case 'integer': {
      const s = String(value).trim();
      return s === '' ? null : Number.parseInt(s, 10);
    }
    case 'datetime': {
      const s = String(value).trim();
      return s === '' ? null : localInputToIso(s, tz);
    }
    default: {
      const s = String(value);
      return s.trim() === '' ? null : s;
    }
  }
}

export function isRequired(field: FieldDef, v: Values): boolean {
  return typeof field.required === 'function' ? field.required(v) : Boolean(field.required);
}

export function isVisible(field: FieldDef, v: Values): boolean {
  return field.showIf ? field.showIf(v) : true;
}

/** Parse the whole form into typed values (used by showIf/validate and saving). */
export function parseForm(fields: FieldDef[], state: FormState, tz: string): Values {
  const out: Values = {};
  for (const f of fields) out[f.name] = fromFormValue(f, state[f.name] ?? (f.type === 'boolean' ? false : f.type === 'links' ? [] : ''), tz);
  return out;
}

export function basicErrors(fields: FieldDef[], state: FormState, tz: string): Record<string, string> {
  const v = parseForm(fields, state, tz);
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (!isVisible(f, v)) continue;
    const raw = state[f.name];
    const val = v[f.name];
    if (isRequired(f, v)) {
      const empty = val === null || val === undefined || (Array.isArray(val) && val.length === 0) || (f.type !== 'boolean' && val === '');
      if (empty) {
        errors[f.name] = `${f.label} is required.`;
        continue;
      }
    }
    if ((f.type === 'number' || f.type === 'integer') && typeof raw === 'string' && raw.trim() !== '') {
      if (Number.isNaN(Number(raw))) errors[f.name] = 'Enter a number.';
      else if (f.type === 'integer' && !/^-?\d+$/.test(raw.trim())) errors[f.name] = 'Enter a whole number.';
      else if (f.min !== undefined && Number(raw) < f.min) errors[f.name] = `Must be at least ${f.min}.`;
      else if (f.max !== undefined && Number(raw) > f.max) errors[f.name] = `Must be at most ${f.max}.`;
    }
    if (f.type === 'datetime' && typeof raw === 'string' && raw.trim() !== '' && val === null) errors[f.name] = 'Enter a valid date and time.';
  }
  return errors;
}

/** Fields whose form value differs from the original form value. */
export function changedFields(fields: FieldDef[], original: FormState, current: FormState): string[] {
  return fields
    .filter((f) => JSON.stringify(original[f.name] ?? null) !== JSON.stringify(current[f.name] ?? null))
    .map((f) => f.name);
}
