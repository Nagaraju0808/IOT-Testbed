import { useState } from 'react';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRefreshAll } from '@/hooks/useData';
import type { Lookups } from '@/hooks/useLookups';
import { saveRecord } from '@/services/api';
import type { ClockCheck } from '@/types/db';
import { evaluateOffset, formatOffsetMs, parseChronyTracking, toMs, type OffsetUnit } from '@/utils/clock';
import { isoToLocalInput, localInputToIso } from '@/utils/time';
import { OFFSET_UNITS, SERVICE_STATE, SYNC_SERVICES } from '@/features/options';

export function ClockForm({ lk, original, onSaved, onCancel }: { lk: Lookups; original: ClockCheck | null; onSaved: (c: ClockCheck) => void; onCancel: () => void }) {
  const toast = useToast();
  const refresh = useRefreshAll();
  const threshold = lk.settings.clockThresholdMs;
  const [s, setS] = useState(() => ({
    device_id: original?.device_id ?? '',
    machine_label: original?.machine_label ?? '',
    checked_at: isoToLocalInput(original?.checked_at ?? new Date().toISOString(), lk.tz),
    sync_service: original?.sync_service ?? 'chrony',
    offset_value: original?.offset_value != null ? String(original.offset_value) : '',
    offset_unit: (original?.offset_unit ?? 'ms') as OffsetUnit,
    threshold_ms: original?.threshold_ms != null ? String(original.threshold_ms) : threshold != null ? String(threshold) : '',
    service_state: original?.service_state ?? 'unknown',
    verification_method: original?.verification_method ?? 'chronyc tracking',
    raw_output: original?.raw_output ?? '',
    responsible_id: original?.responsible_id ?? lk.me ?? '',
    notes: original?.notes ?? '',
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [parsedNote, setParsedNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const set = (k: keyof typeof s, v: string) => setS((p) => ({ ...p, [k]: v }));

  const offsetNum = s.offset_value.trim() === '' ? null : Number(s.offset_value);
  const thrNum = s.threshold_ms.trim() === '' ? null : Number(s.threshold_ms);
  const preview = evaluateOffset(offsetNum === null || Number.isNaN(offsetNum) ? null : toMs(offsetNum, s.offset_unit), thrNum && thrNum > 0 ? thrNum : null);

  const parse = () => {
    const p = parseChronyTracking(s.raw_output);
    if (p.systemTimeOffsetS === undefined) {
      setParsedNote('Could not find a “System time” line. Paste the full output of `chronyc tracking`, or type the offset.');
      return;
    }
    setS((prev) => ({
      ...prev,
      sync_service: 'chrony',
      offset_value: String(Number((p.systemTimeOffsetS! * 1000).toPrecision(6))),
      offset_unit: 'ms',
      service_state: p.synchronised === true ? 'synchronised' : p.synchronised === false ? 'unsynchronised' : prev.service_state,
      verification_method: 'chronyc tracking (System time)',
    }));
    setParsedNote(
      `Read System time offset ${(p.systemTimeOffsetS * 1000).toFixed(4)} ms` +
        (p.leapStatus ? ` · Leap status: ${p.leapStatus}` : '') +
        (p.referenceId ? ` · Reference: ${p.referenceId}` : ''),
    );
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!s.device_id && !s.machine_label.trim()) errs.device_id = 'Choose a device or type a machine name.';
    const at = localInputToIso(s.checked_at, lk.tz);
    if (!at) errs.checked_at = 'Enter when the check was made.';
    if (offsetNum !== null && Number.isNaN(offsetNum)) errs.offset_value = 'Enter a number (negative if the clock is behind).';
    if (thrNum !== null && (Number.isNaN(thrNum) || thrNum <= 0)) errs.threshold_ms = 'Threshold must be a positive number of milliseconds.';
    if (!s.responsible_id) errs.responsible_id = 'Choose who made the check.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    setSaveError(null);
    try {
      const row = await saveRecord<ClockCheck>('clock_checks', original?.id ?? null, {
        device_id: s.device_id || null,
        machine_label: s.machine_label.trim() || null,
        checked_at: at,
        sync_service: s.sync_service,
        offset_value: offsetNum,
        offset_unit: s.offset_unit,
        threshold_ms: thrNum,
        service_state: s.service_state,
        verification_method: s.verification_method.trim() || null,
        raw_output: s.raw_output.trim() || null,
        responsible_id: s.responsible_id,
        notes: s.notes.trim() || null,
      });
      toast.success(`${row.code} saved`);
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
      {threshold === null && (
        <Notice tone="warning" title="No approved threshold configured">
          Set the approved clock-offset threshold in Settings. Until then, enter the threshold you are using for this check or leave it empty
          (the check will be recorded as “no threshold set”).
        </Notice>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField label="Machine / device" placeholder="— not in inventory —" options={lk.devices.map((d) => ({ value: d.id, label: d.name }))} value={s.device_id} onChange={(e) => set('device_id', e.target.value)} error={errors.device_id} />
        <TextField label="Machine name (if not in inventory)" value={s.machine_label} onChange={(e) => set('machine_label', e.target.value)} />
        <TextField label={`Checked at (${lk.tz})`} type="datetime-local" required value={s.checked_at} onChange={(e) => set('checked_at', e.target.value)} error={errors.checked_at} />
        <SelectField label="Synchronisation service" options={SYNC_SERVICES} value={s.sync_service} onChange={(e) => set('sync_service', e.target.value)} />
        <TextAreaField
          wrapClass="sm:col-span-2"
          label="Paste `chronyc tracking` output (optional)"
          mono
          rows={5}
          value={s.raw_output}
          onChange={(e) => set('raw_output', e.target.value)}
          placeholder={'Reference ID    : C0A80101 (192.168.1.1)\nSystem time     : 0.000812345 seconds slow of NTP time\nLeap status     : Normal'}
        />
        <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={parse} disabled={!s.raw_output.trim()}>
            Read offset from output
          </Button>
          {parsedNote && <span className="text-xs text-muted">{parsedNote}</span>}
        </div>
        <TextField label="Measured offset" type="number" step="any" mono value={s.offset_value} onChange={(e) => set('offset_value', e.target.value)} help="Leave empty if no measurement was taken. Negative = clock behind." error={errors.offset_value} />
        <SelectField label="Unit" options={OFFSET_UNITS} value={s.offset_unit} onChange={(e) => set('offset_unit', e.target.value as OffsetUnit)} />
        <TextField label="Threshold (ms)" type="number" step="any" mono value={s.threshold_ms} onChange={(e) => set('threshold_ms', e.target.value)} help={threshold != null ? `Team setting: ${threshold} ms` : 'Not configured in Settings'} error={errors.threshold_ms} />
        <SelectField label="Service state reported by the tool" options={SERVICE_STATE} value={s.service_state} onChange={(e) => set('service_state', e.target.value)} />
        <TextField label="Verification method" value={s.verification_method} onChange={(e) => set('verification_method', e.target.value)} />
        <SelectField label="Responsible member" required placeholder="Choose…" options={lk.members.map((m) => ({ value: m.user_id, label: m.display_name }))} value={s.responsible_id} onChange={(e) => set('responsible_id', e.target.value)} error={errors.responsible_id} />
        <TextAreaField wrapClass="sm:col-span-2" label="Notes" rows={2} value={s.notes} onChange={(e) => set('notes', e.target.value)} />
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-3.5 text-sm">
        <span className="lbl">Result that will be stored</span>
        <StatusBadge value={preview} />
        <span className="font-mono text-[13px] text-ink-2">
          {offsetNum !== null && !Number.isNaN(offsetNum) ? formatOffsetMs(toMs(offsetNum, s.offset_unit)) : 'no measurement'} / {thrNum ? `${thrNum} ms` : 'no threshold'}
        </span>
      </div>
      {saveError && <Notice tone="error" title="Not saved">{saveError}</Notice>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" loading={saving}>
          {original ? 'Save changes' : 'Save check'}
        </Button>
      </div>
    </form>
  );
}
