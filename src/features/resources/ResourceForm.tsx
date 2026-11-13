import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ChipSelect, SelectField, TextAreaField, TextField, type Option } from '@/components/ui/Field';
import { Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRefreshAll } from '@/hooks/useData';
import { refOptions, type Lookups } from '@/hooks/useLookups';
import { saveRecord } from '@/services/api';
import { basicErrors, changedFields, fromFormValue, isRequired, isVisible, parseForm, toFormValue, type FormState } from './formValues';
import type { FieldDef, ResourceDef, Values } from './types';

function optionsFor(field: FieldDef, lk: Lookups, v: Values): Option[] {
  if (field.options) return typeof field.options === 'function' ? field.options(lk, v) : field.options;
  if (field.type === 'member') return refOptions(lk, 'team_members');
  if (field.type === 'ref' && field.refTable) return refOptions(lk, field.refTable);
  return [];
}

function initialState<T extends { id: string; code: string }>(def: ResourceDef<T>, lk: Lookups, original: T | null, prefill: Values): FormState {
  const state: FormState = {};
  for (const f of def.fields) {
    const raw = original ? (original as unknown as Values)[f.name] : f.name in prefill ? prefill[f.name] : f.initial?.(lk);
    state[f.name] = toFormValue(f, raw);
  }
  return state;
}

function FieldInput({ field, value, onChange, error, lk, values, locked }: { field: FieldDef; value: string; onChange: (v: string) => void; error?: string; lk: Lookups; values: Values; locked: boolean }) {
  const required = isRequired(field, values);
  const common = { label: field.label, help: field.help, error, required, placeholder: field.placeholder, disabled: locked };
  switch (field.type) {
    case 'codes':
      return (
        <ChipSelect
          label={`${field.label}${required ? ' *' : ''}`}
          help={field.help}
          error={error}
          options={lk.deviceMap.map((d) => ({ value: d.code, label: d.code }))}
          value={value ? value.split(',') : []}
          onChange={(v) => !locked && onChange(v.join(','))}
        />
      );
    case 'textarea':
      return <TextAreaField {...common} mono={field.mono} rows={field.rows ?? 3} value={value} onChange={(e) => onChange(e.target.value)} />;
    case 'select':
    case 'member':
    case 'ref':
      return (
        <SelectField
          {...common}
          options={optionsFor(field, lk, values)}
          placeholder={required ? 'Choose…' : field.placeholder ?? '— none —'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    default: {
      const type = { text: 'text', number: 'number', integer: 'number', date: 'date', time: 'time' }[field.type] ?? 'text';
      return (
        <TextField
          {...common}
          type={type}
          mono={field.mono}
          min={field.min}
          max={field.max}
          step={field.type === 'time' ? 1 : field.type === 'number' ? 'any' : undefined}
          inputMode={field.type === 'number' ? 'decimal' : field.type === 'integer' ? 'numeric' : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    }
  }
}

/**
 * Schema-driven create/edit form. Only changed fields are sent; the
 * database records the old values in the history.
 */
export function ResourceForm<T extends { id: string; code: string }>({
  def,
  lk,
  original,
  prefill = {},
  onSaved,
  onCancel,
}: {
  def: ResourceDef<T>;
  lk: Lookups;
  original: T | null;
  prefill?: Values;
  onSaved: (row: T) => void;
  onCancel: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshAll();
  const [initial] = useState(() => initialState(def, lk, original, prefill));
  const [state, setState] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const needsReason = Boolean(original && def.reasonOnEdit);
  const values = useMemo(() => parseForm(def.fields, state), [state, def.fields]);
  // fields the user changed themselves are never overwritten by a suggestion
  const [touched, setTouched] = useState<Set<string>>(() => new Set(Object.keys(prefill)));

  useEffect(() => {
    if (original) return;
    const next: FormState = {};
    for (const f of def.fields) {
      if (!f.suggest || touched.has(f.name)) continue;
      const v = f.suggest(lk, values) ?? '';
      if (v !== (state[f.name] ?? '')) next[f.name] = v;
    }
    if (Object.keys(next).length) setState((s) => ({ ...s, ...next }));
  }, [values, original, def.fields, lk, touched, state]);

  const set = (name: string, v: string) => {
    setTouched((t) => (t.has(name) ? t : new Set(t).add(name)));
    setState((s) => ({ ...s, [name]: v }));
    setErrors((e) => ({ ...e, [name]: '' }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    const errs = { ...basicErrors(def.fields, state), ...(def.validate?.(values, lk, original) ?? {}) };
    if (needsReason && !reason.trim()) errs.__reason = 'Give a reason for this change.';
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return;

    const changed = original ? changedFields(def.fields, initial, state) : def.fields.map((f) => f.name);
    const payload: Values = {};
    for (const f of def.fields) {
      if (!changed.includes(f.name)) continue;
      if (original && f.fixedAfterCreate) continue;
      const val = isVisible(f, values) ? fromFormValue(f, state[f.name] ?? '') : null;
      if (original || val !== null) payload[f.name] = val;
    }
    if (original && Object.keys(payload).length === 0) {
      onSaved(original);
      return;
    }
    if (needsReason) payload.change_reason = reason.trim();
    setSaving(true);
    try {
      const row = await saveRecord<T>(def.table, original?.id ?? null, payload);
      toast.success(original ? `${row.code} updated` : `${row.code} saved`);
      await refresh();
      onSaved(row);
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {def.fields.map((f) =>
          isVisible(f, values) ? (
            <div key={f.name} className={f.wide || f.type === 'textarea' ? 'sm:col-span-2' : ''}>
              <FieldInput
                field={f}
                value={state[f.name] ?? ''}
                onChange={(v) => set(f.name, v)}
                error={errors[f.name]}
                lk={lk}
                values={values}
                locked={Boolean(original && f.fixedAfterCreate)}
              />
            </div>
          ) : null,
        )}
      </div>
      {needsReason && (
        <TextAreaField
          label="Reason for this change"
          required
          rows={2}
          value={reason}
          error={errors.__reason}
          help="Kept with the old values in the history, so the schedule never changes silently."
          onChange={(e) => {
            setReason(e.target.value);
            setErrors((x) => ({ ...x, __reason: '' }));
          }}
        />
      )}
      {original && !needsReason && <p className="text-xs text-muted">Old values are kept in this record's History.</p>}
      {Object.values(errors).some(Boolean) && <Notice tone="error">Please fix the highlighted fields.</Notice>}
      {saveError && <Notice tone="error" title="Not saved">{saveError}</Notice>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" loading={saving}>
          {original ? 'Save changes' : `Save ${def.singular.toLowerCase()}`}
        </Button>
      </div>
    </form>
  );
}
