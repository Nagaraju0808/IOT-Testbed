/**
 * Conversion between database rows and form state for the generic
 * resource form. Pure functions, unit-tested.
 */
import type { FieldDef, Values } from './types';

export type FormState = Record<string, string>;

export function toFormValue(field: FieldDef, value: unknown): string {
  if (value === null || value === undefined) return '';
  if (field.type === 'time') return String(value).slice(0, 8);
  if (field.type === 'codes') return Array.isArray(value) ? value.join(',') : String(value);
  return String(value);
}

export function fromFormValue(field: FieldDef, value: string): unknown {
  const s = value.trim();
  switch (field.type) {
    case 'number':
      return s === '' ? null : Number(s);
    case 'integer':
      return s === '' ? null : Number.parseInt(s, 10);
    case 'time':
      // accept HH:MM and HH:MM:SS
      return s === '' ? null : /^\d{2}:\d{2}$/.test(s) ? `${s}:00` : s;
    case 'codes':
      return s === '' ? null : s.split(',').map((c) => c.trim()).filter(Boolean);
    default:
      return s === '' ? null : value;
  }
}

export function isRequired(field: FieldDef, v: Values): boolean {
  return typeof field.required === 'function' ? field.required(v) : Boolean(field.required);
}

export function isVisible(field: FieldDef, v: Values): boolean {
  return field.showIf ? field.showIf(v) : true;
}

export function parseForm(fields: FieldDef[], state: FormState): Values {
  const out: Values = {};
  for (const f of fields) out[f.name] = fromFormValue(f, state[f.name] ?? '');
  return out;
}

export function basicErrors(fields: FieldDef[], state: FormState): Record<string, string> {
  const v = parseForm(fields, state);
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (!isVisible(f, v)) continue;
    const raw = (state[f.name] ?? '').trim();
    if (isRequired(f, v) && raw === '') {
      errors[f.name] = `${f.label} is required.`;
      continue;
    }
    if (raw === '') continue;
    if (f.type === 'number' || f.type === 'integer') {
      if (Number.isNaN(Number(raw))) errors[f.name] = 'Enter a number.';
      else if (f.type === 'integer' && !/^-?\d+$/.test(raw)) errors[f.name] = 'Enter a whole number.';
      else if (f.min !== undefined && Number(raw) < f.min) errors[f.name] = `Must be at least ${f.min}.`;
      else if (f.max !== undefined && Number(raw) > f.max) errors[f.name] = `Must be at most ${f.max}.`;
    }
    if (f.type === 'time' && !/^\d{2}:\d{2}(:\d{2})?$/.test(raw)) errors[f.name] = 'Use 24-hour time HH:MM:SS.';
  }
  return errors;
}

/** Fields whose form value differs from the original form value. */
export function changedFields(fields: FieldDef[], original: FormState, current: FormState): string[] {
  return fields.filter((f) => (original[f.name] ?? '') !== (current[f.name] ?? '')).map((f) => f.name);
}
