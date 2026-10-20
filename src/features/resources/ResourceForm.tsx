import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox, ChipSelect, SelectField, TextAreaField, TextField, type Option } from '@/components/ui/Field';
import { Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRefreshAll } from '@/hooks/useData';
import { refOptions, type Lookups } from '@/hooks/useLookups';
import { listPlain, saveRecord, type LinkSpec } from '@/services/api';
import { LINK_TABLES } from './links';
import { basicErrors, changedFields, fromFormValue, isRequired, isVisible, parseForm, toFormValue, type FormState } from './formValues';
import type { FieldDef, ResourceDef, Values } from './types';

function optionsFor(field: FieldDef, lk: Lookups, v: Values): Option[] {
  if (field.options) return typeof field.options === 'function' ? field.options(lk, v) : field.options;
  switch (field.type) {
    case 'member':
      return refOptions(lk, 'team_members');
    case 'device':
      return refOptions(lk, 'devices');
    case 'phase':
      return lk.phases.map((p) => ({ value: p.code, label: p.label }));
    case 'ref':
    case 'links':
      return field.refTable ? refOptions(lk, field.refTable) : [];
    default:
      return [];
  }
}

/** Load the current link-table ids for every 'links' field of a record. */
export async function loadLinkIds(fields: FieldDef[], id: string): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const f of fields) {
    if (f.type !== 'links' || !f.link) continue;
    const spec = LINK_TABLES[f.link];
    const rows = await listPlain<Record<string, string>>(f.link, { eq: { [spec.parent]: id } });
    out[f.name] = rows.map((r) => r[spec.child]);
  }
  return out;
}

export function initialState<T extends { id: string; code: string }>(def: ResourceDef<T>, lk: Lookups, original: T | null, linkIds: Record<string, string[]>, prefill: Values = {}): FormState {
  const state: FormState = {};
  for (const f of def.fields) {
    let raw: unknown;
    if (original) raw = f.type === 'links' ? linkIds[f.name] ?? [] : (original as unknown as Values)[f.name];
    else raw = f.name in prefill ? prefill[f.name] : f.initial ? f.initial(lk) : undefined;
    state[f.name] = toFormValue(f, raw, lk.tz);
  }
  return state;
}

export function FieldInput({ field, value, onChange, error, lk, values }: { field: FieldDef; value: string | boolean | string[]; onChange: (v: string | boolean | string[]) => void; error?: string; lk: Lookups; values: Values }) {
  const required = isRequired(field, values);
  const common = { label: field.label, help: field.help, error, required, placeholder: field.placeholder };
  switch (field.type) {
    case 'textarea':
      return <TextAreaField {...common} mono={field.mono} rows={field.rows ?? 3} value={value as string} onChange={(e) => onChange(e.target.value)} />;
    case 'boolean':
      return <Checkbox label={field.label} help={field.help} checked={Boolean(value)} onChange={onChange} />;
    case 'select':
    case 'member':
    case 'device':
    case 'phase':
    case 'ref':
      return (
        <SelectField
          {...common}
          options={optionsFor(field, lk, values)}
          placeholder={required ? 'Choose…' : field.placeholder ?? '— none —'}
          value={value as string}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case 'links':
      return <ChipSelect label={field.label} help={field.help} error={error} options={optionsFor(field, lk, values)} value={value as string[]} onChange={onChange} />;
    default: {
      const type = { text: 'text', number: 'number', integer: 'number', date: 'date', time: 'time', datetime: 'datetime-local', tags: 'text' }[field.type] ?? 'text';
      return (
        <TextField
          {...common}
          type={type}
          mono={field.mono}
          min={field.min}
          max={field.max}
          step={field.step ?? (field.type === 'number' ? 'any' : undefined)}
          inputMode={field.type === 'number' ? 'decimal' : field.type === 'integer' ? 'numeric' : undefined}
          value={value as string}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    }
  }
}

/**
 * Schema-driven create/edit form. Saves through save_record (one
 * transaction for the record and its links). Guarded fields on existing
 * records require a reason, which the database stores in the history.
 */
export function ResourceForm<T extends { id: string; code: string }>({
  def,
  lk,
  original,
  prefill,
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
  const [linkIds, setLinkIds] = useState<Record<string, string[]> | null>(original ? null : {});
  const [state, setState] = useState<FormState | null>(null);
  const [initial, setInitial] = useState<FormState | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!original) return;
    loadLinkIds(def.fields, original.id)
      .then(setLinkIds)
      .catch((e) => setSaveError((e as Error).message));
  }, [def.fields, original]);

  useEffect(() => {
    if (linkIds === null || state) return;
    const s = initialState(def, lk, original, linkIds, prefill);
    setState(s);
    setInitial(s);
  }, [linkIds, def, lk, original, prefill, state]);

  const values = useMemo(() => (state ? parseForm(def.fields, state, lk.tz) : {}), [state, def.fields, lk.tz]);

  if (!state || !initial) return <p className="py-6 text-center text-muted">Loading…</p>;

  const changed = original ? changedFields(def.fields, initial, state) : [];
  const guardedChanged = def.fields.filter((f) => f.guarded && changed.includes(f.name));
  const needReason = Boolean(original && guardedChanged.length > 0 && (def.reasonRequired ? def.reasonRequired(original, values) : true));

  const set = (name: string, v: string | boolean | string[]) => {
    setState((s) => ({ ...(s as FormState), [name]: v }));
    setErrors((e) => {
      const { [name]: _drop, ...rest } = e;
      void _drop;
      return rest;
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    const errs = { ...basicErrors(def.fields, state, lk.tz), ...(def.validate?.(values, lk, original) ?? {}) };
    if (needReason && !reason.trim()) errs.__reason = 'Explain why these experimental details are changing.';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    const payload: Values = {};
    const links: LinkSpec[] = [];
    for (const f of def.fields) {
      if (original && !changed.includes(f.name)) continue;
      const visible = isVisible(f, values);
      const val = visible ? fromFormValue(f, state[f.name], lk.tz) : f.type === 'links' ? [] : f.type === 'boolean' ? false : null;
      if (f.type === 'links') {
        if (f.link) links.push({ table: f.link, ids: val as string[] });
      } else if (original || val !== null) payload[f.name] = val;
    }
    if (needReason || (original && reason.trim())) payload.change_reason = reason.trim();

    setSaving(true);
    try {
      const row = await saveRecord<T>(def.table, original?.id ?? null, payload, links);
      toast.success(original ? `${row.code} updated` : `${row.code} created`);
      await refresh();
      onSaved(row);
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  let lastSection: string | undefined;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {def.fields.map((f) => {
          if (!isVisible(f, values)) return null;
          const heading = f.section && f.section !== lastSection ? f.section : null;
          if (f.section) lastSection = f.section;
          return (
            <div key={f.name} className={`contents`}>
              {heading && <h3 className="mt-2 border-t border-line pt-4 font-display text-[15px] font-semibold sm:col-span-2">{heading}</h3>}
              <div className={f.wide || f.type === 'textarea' || f.type === 'links' ? 'sm:col-span-2' : ''}>
                <FieldInput field={f} value={state[f.name]} onChange={(v) => set(f.name, v)} error={errors[f.name]} lk={lk} values={values} />
              </div>
            </div>
          );
        })}
      </div>

      {original && (guardedChanged.length > 0 || reason) && (
        <div className="rounded-xl border border-amber/35 bg-amber/8 p-3.5">
          <TextAreaField
            label={needReason ? 'Reason for changing recorded experimental details (required)' : 'Reason for change (optional)'}
            help={`Changed: ${guardedChanged.map((f) => f.label).join(', ') || '—'}. The old value, new value and reason are kept in the record history.`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            error={errors.__reason}
            rows={2}
            required={needReason}
          />
        </div>
      )}

      {Object.keys(errors).length > 0 && <Notice tone="error">Please fix the highlighted fields.</Notice>}
      {saveError && <Notice tone="error" title="Not saved">{saveError}</Notice>}

      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" loading={saving}>
          {original ? 'Save changes' : `Create ${def.singular.toLowerCase()}`}
        </Button>
      </div>
    </form>
  );
}
