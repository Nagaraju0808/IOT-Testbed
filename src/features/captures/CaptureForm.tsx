import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ChipSelect, Segmented, SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useRefreshAll } from '@/hooks/useData';
import type { Lookups } from '@/hooks/useLookups';
import { listPlain, saveRecord } from '@/services/api';
import type { Capture, Intensity } from '@/types/db';
import { ensureUnique, missingTokens, validateFilename } from '@/utils/filename';
import { parseSha256Input } from '@/utils/sha256';
import { dateInTz, formatDuration, isoToLocalInput, localInputToIso } from '@/utils/time';
import { CAPTURE_VALIDATION, INTENSITIES, ISOLATION } from '@/features/options';
import type { Values } from '@/features/resources/types';

interface State {
  traffic_class: 'benign' | 'attack';
  phase_code: string;
  category: string;
  intensity: Intensity | '';
  run_number: string;
  started_at: string; // datetime-local in team tz
  stopped_at: string;
  devices: string[];
  network_conditions: string;
  isolation_status: string;
  dropped_packets: string;
  storage_location: string;
  file_size_bytes: string;
  sha_input: string;
  original_filename: string;
  responsible_id: string;
  validation_status: string;
  notes: string;
  customName: boolean;
  filename: string;
}

const GUARDED: (keyof State)[] = ['traffic_class', 'phase_code', 'category', 'intensity', 'isolation_status', 'started_at', 'stopped_at', 'filename', 'original_filename'];

function fromCapture(c: Capture | null, lk: Lookups, deviceIds: string[], prefill: Values): State {
  const attackPhase = lk.phases.find((p) => p.allows_attack)?.code ?? lk.phases[0]?.code ?? '';
  const nowLocal = isoToLocalInput(new Date().toISOString(), lk.tz);
  if (!c) {
    const traffic = prefill.traffic_class === 'attack' ? 'attack' : prefill.traffic_class === 'benign' ? 'benign' : 'benign';
    return {
      traffic_class: traffic,
      phase_code: (prefill.phase_code as string) || (traffic === 'attack' ? attackPhase : lk.phases[0]?.code ?? ''),
      category: (prefill.category as string) ?? '',
      intensity: ((prefill.intensity as Intensity) || '') as Intensity | '',
      run_number: (prefill.run_number as string) || '1',
      started_at: nowLocal,
      stopped_at: '',
      devices: [],
      network_conditions: '',
      isolation_status: 'unknown',
      dropped_packets: '',
      storage_location: '',
      file_size_bytes: '',
      sha_input: '',
      original_filename: '',
      responsible_id: lk.me ?? '',
      validation_status: 'unreviewed',
      notes: '',
      customName: false,
      filename: '',
    };
  }
  return {
    traffic_class: c.traffic_class,
    phase_code: c.phase_code,
    category: c.category ?? '',
    intensity: c.intensity ?? '',
    run_number: c.run_number ? String(c.run_number) : '',
    started_at: isoToLocalInput(c.started_at, c.timezone || lk.tz),
    stopped_at: isoToLocalInput(c.stopped_at, c.timezone || lk.tz),
    devices: deviceIds,
    network_conditions: c.network_conditions ?? '',
    isolation_status: c.isolation_status,
    dropped_packets: c.dropped_packets != null ? String(c.dropped_packets) : '',
    storage_location: c.storage_location ?? '',
    file_size_bytes: c.file_size_bytes != null ? String(c.file_size_bytes) : '',
    sha_input: c.sha256 ?? '',
    original_filename: c.original_filename ?? '',
    responsible_id: c.responsible_id,
    validation_status: c.validation_status,
    notes: c.notes ?? '',
    customName: true, // keep the stored name unless the user regenerates it
    filename: c.filename,
  };
}

/**
 * Capture form (Module F + M). Generates the filename from the naming
 * convention, avoids duplicates, validates phase rules and keeps the
 * original filename. Checksums entered here are marked "recorded"
 * (not verified); verification happens from the actual file.
 */
export function CaptureForm({ lk, original, prefill = {}, onSaved, onCancel }: { lk: Lookups; original: Capture | null; prefill?: Values; onSaved: (c: Capture) => void; onCancel: () => void }) {
  const toast = useToast();
  const refresh = useRefreshAll();
  const [deviceIds, setDeviceIds] = useState<string[] | null>(original ? null : []);
  const [s, setS] = useState<State | null>(null);
  const [initial, setInitial] = useState<State | null>(null);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!original) return;
    listPlain<{ device_id: string }>('capture_devices', { eq: { capture_id: original.id } })
      .then((rows) => setDeviceIds(rows.map((r) => r.device_id)))
      .catch((e) => setSaveError((e as Error).message));
  }, [original]);

  useEffect(() => {
    if (deviceIds === null || s) return;
    const st = fromCapture(original, lk, deviceIds, prefill);
    setS(st);
    setInitial(st);
  }, [deviceIds, original, lk, prefill, s]);

  const phase = s ? lk.phaseByCode.get(s.phase_code) : undefined;
  const otherNames = useMemo(() => lk.captures.filter((c) => c.id !== original?.id).map((c) => c.filename), [lk.captures, original]);

  const generated = useMemo(() => {
    if (!s) return null;
    const startIso = localInputToIso(s.started_at, lk.tz);
    const input = {
      date: startIso ? dateInTz(startIso, lk.tz) : '',
      trafficClass: s.traffic_class,
      phaseToken: phase?.filename_token ?? '',
      category: s.category,
      intensity: (s.intensity || null) as Intensity | null,
      run: s.run_number ? Number(s.run_number) : null,
    };
    const missing = missingTokens(input, lk.settings.naming);
    if (missing.length) return { missing, filename: null as string | null, adjusted: false, run: input.run };
    const u = ensureUnique(input, otherNames, lk.settings.naming);
    return { missing, filename: u.filename, adjusted: u.adjusted, run: u.run };
  }, [s, lk.tz, lk.settings.naming, phase, otherNames]);

  if (!s || !initial) return <p className="py-6 text-center text-muted">Loading…</p>;

  const set = <K extends keyof State>(k: K, v: State[K]) => {
    setS((p) => ({ ...(p as State), [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };

  const filename = s.customName ? s.filename : generated?.filename ?? '';
  const nameCheck = filename ? validateFilename(filename, s.traffic_class, lk.settings.naming) : null;
  const duplicate = filename && otherNames.some((n) => n.toLowerCase() === filename.toLowerCase());
  const startIso = localInputToIso(s.started_at, lk.tz);
  const stopIso = s.stopped_at ? localInputToIso(s.stopped_at, lk.tz) : null;
  const durationS = startIso && stopIso ? Math.round((Date.parse(stopIso) - Date.parse(startIso)) / 1000) : null;
  const sha = s.sha_input.trim() ? parseSha256Input(s.sha_input) : null;

  const warnings: string[] = [];
  if (s.traffic_class === 'attack' && phase && !phase.allows_attack) warnings.push(`${phase.label} is benign-only. Attack captures belong to a phase that allows attacks.`);
  if (s.traffic_class === 'attack' && s.isolation_status !== 'isolated') warnings.push('Attack capture logged without “isolated from the internet”.');
  if (s.devices.length === 0) warnings.push('No devices marked active.');
  if (!sha) warnings.push('No checksum yet — verify it from the file after saving.');

  const current: State = { ...s, filename };
  const changedGuarded = original ? GUARDED.filter((k) => JSON.stringify(current[k]) !== JSON.stringify(initial[k])) : [];
  const shaChanged = Boolean(original?.sha256 && sha?.hash && sha.hash !== original.sha256);
  const needReason = changedGuarded.length > 0 || shaChanged;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!phase) errs.phase_code = 'Choose a phase.';
    if (!startIso) errs.started_at = 'Enter the start time.';
    if (!stopIso) errs.stopped_at = 'Enter the stop time.';
    if (startIso && stopIso && Date.parse(stopIso) <= Date.parse(startIso)) errs.stopped_at = 'Stop must be after start.';
    if (!filename) errs.filename = generated?.missing.length ? `Fill in: ${generated.missing.join(', ')}` : 'A filename is required.';
    else if (!/^[A-Za-z0-9._-]{5,200}$/.test(filename)) errs.filename = 'Use only letters, digits, dot, dash and underscore.';
    else if (duplicate) errs.filename = 'Another capture already uses this filename.';
    if (s.traffic_class === 'attack' && !s.intensity) errs.intensity = 'Choose the intensity tier.';
    if (s.traffic_class === 'attack' && phase && !phase.allows_attack) errs.phase_code = 'This phase does not allow attack captures.';
    if (s.sha_input.trim() && !sha?.hash) errs.sha_input = 'Paste a 64-character SHA-256 (or the sha256sum line).';
    if (s.dropped_packets && !/^\d+$/.test(s.dropped_packets)) errs.dropped_packets = 'Whole number, or leave empty if unknown.';
    if (s.file_size_bytes && !/^\d+$/.test(s.file_size_bytes)) errs.file_size_bytes = 'Size in bytes (whole number).';
    if (!s.responsible_id) errs.responsible_id = 'Choose who is responsible.';
    if (needReason && !reason.trim()) errs.reason = 'Explain why recorded capture details are changing.';
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return;

    const values: Values = {
      filename,
      original_filename: s.original_filename.trim() || null,
      traffic_class: s.traffic_class,
      phase_code: s.phase_code,
      category: s.category.trim() || null,
      intensity: s.traffic_class === 'attack' ? s.intensity || null : null,
      run_number: s.run_number ? Number(s.run_number) : null,
      started_at: startIso,
      stopped_at: stopIso,
      timezone: original?.timezone ?? lk.tz,
      network_conditions: s.network_conditions.trim() || null,
      isolation_status: s.isolation_status,
      dropped_packets: s.dropped_packets ? Number(s.dropped_packets) : null,
      storage_location: s.storage_location.trim() || null,
      file_size_bytes: s.file_size_bytes ? Number(s.file_size_bytes) : null,
      responsible_id: s.responsible_id,
      validation_status: s.validation_status,
      notes: s.notes.trim() || null,
    };
    if (sha?.hash && sha.hash !== original?.sha256) {
      values.sha256 = sha.hash;
      values.checksum_status = 'recorded';
      values.checksum_method = 'Entered manually (e.g. pasted sha256sum output) — not verified by the app';
    } else if (!sha && !original?.sha256) {
      values.sha256 = null;
      values.checksum_status = 'pending';
    }
    if (needReason) values.change_reason = reason.trim();
    if (original) {
      // only send what changed, so untouched experimental fields are never rewritten
      for (const k of Object.keys(values)) {
        const before = (original as unknown as Values)[k];
        if (JSON.stringify(before ?? null) === JSON.stringify(values[k] ?? null)) delete values[k];
      }
      if (startIso && isoToLocalInput(original.started_at, original.timezone || lk.tz) === s.started_at) delete values.started_at;
      if (stopIso && isoToLocalInput(original.stopped_at, original.timezone || lk.tz) === s.stopped_at) delete values.stopped_at;
      if (needReason) values.change_reason = reason.trim();
    }

    setSaving(true);
    setSaveError(null);
    try {
      const row = await saveRecord<Capture>('captures', original?.id ?? null, values, [{ table: 'capture_devices', ids: s.devices }]);
      toast.success(original ? `${row.code} updated` : `${row.code} saved as ${row.filename}`);
      await refresh();
      onSaved(row);
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(filename);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Could not copy — select the name and copy it manually.');
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 rounded-xl border border-accent/40 bg-accent/5 p-3.5">
        <span className="lbl">File name {s.customName ? '(custom)' : '(auto)'}</span>
        {s.customName ? (
          <TextField label="Filename" mono value={s.filename} onChange={(e) => set('filename', e.target.value)} error={errors.filename} />
        ) : (
          <div className="break-all font-mono text-[15px] text-accent-soft" aria-live="polite">
            {filename || <span className="text-muted">Fill in {generated?.missing.join(', ')} to generate the name</span>}
          </div>
        )}
        {!s.customName && errors.filename && <p className="text-xs text-coral">{errors.filename}</p>}
        {generated?.adjusted && !s.customName && <p className="text-xs text-amber">Run number bumped to {generated.run} because the name was already taken.</p>}
        {nameCheck && !nameCheck.valid && <p className="text-xs text-amber">{nameCheck.message}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon="copy" onClick={copy} disabled={!filename}>
            {copied ? 'Copied' : 'Copy'}
          </Button>
          {s.customName ? (
            <Button size="sm" icon="refresh" onClick={() => setS({ ...s, customName: false, run_number: generated?.run ? String(generated.run) : s.run_number })}>
              Use generated name
            </Button>
          ) : (
            <Button size="sm" icon="edit" onClick={() => setS({ ...s, customName: true, filename })}>
              Custom name
            </Button>
          )}
        </div>
        <p className="text-xs text-muted">The name is a record label only. The app does not create or check files on disk.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Segmented
          label="Traffic"
          value={s.traffic_class}
          onChange={(v) => {
            const attackPhase = lk.phases.find((p) => p.allows_attack)?.code;
            setS({ ...s, traffic_class: v, intensity: v === 'benign' ? '' : s.intensity, phase_code: v === 'attack' && !phase?.allows_attack && attackPhase ? attackPhase : s.phase_code });
          }}
          options={[
            { value: 'benign', label: 'Benign' },
            { value: 'attack', label: 'Attack' },
          ]}
        />
        <SelectField
          label="Phase"
          required
          options={lk.phases.map((p) => ({ value: p.code, label: `${p.label}${p.allows_attack ? '' : ' (benign only)'}` }))}
          value={s.phase_code}
          onChange={(e) => set('phase_code', e.target.value)}
          error={errors.phase_code}
        />
        <TextField label="Protocol / category" value={s.category} onChange={(e) => set('category', e.target.value)} placeholder="e.g. SYN, UDP, MQTT" help="Used as {category} in the filename." />
        <TextField label="Run number" type="number" min={1} value={s.run_number} onChange={(e) => set('run_number', e.target.value)} />
        {s.traffic_class === 'attack' && (
          <div className="sm:col-span-2">
            <Segmented label="Intensity" value={(s.intensity || 'low') as Intensity} onChange={(v) => set('intensity', v)} options={INTENSITIES.map((i) => ({ value: i.value as Intensity, label: i.label }))} />
            {errors.intensity && <p className="mt-1 text-xs text-coral">{errors.intensity}</p>}
          </div>
        )}
        <TextField label={`Start (${lk.tz})`} type="datetime-local" required value={s.started_at} onChange={(e) => set('started_at', e.target.value)} error={errors.started_at} />
        <TextField label={`Stop (${lk.tz})`} type="datetime-local" required value={s.stopped_at} onChange={(e) => set('stopped_at', e.target.value)} error={errors.stopped_at} />
        <div className="flex flex-col gap-1.5">
          <span className="lbl">Duration (calculated)</span>
          <div className="font-mono text-base">{durationS && durationS > 0 ? formatDuration(durationS) : '—'}</div>
        </div>
        <SelectField label="Isolation status" options={ISOLATION} value={s.isolation_status} onChange={(e) => set('isolation_status', e.target.value)} />
        <div className="sm:col-span-2">
          <ChipSelect label="Devices active" options={lk.devices.map((d) => ({ value: d.id, label: d.name }))} value={s.devices} onChange={(v) => set('devices', v)} emptyText="Add devices to the inventory first." />
        </div>
        <TextAreaField wrapClass="sm:col-span-2" label="Network conditions" rows={2} value={s.network_conditions} onChange={(e) => set('network_conditions', e.target.value)} placeholder="e.g. college LAN via mirror port; broadband router only" />
        <TextField label="Dropped packets" type="number" min={0} mono value={s.dropped_packets} onChange={(e) => set('dropped_packets', e.target.value)} help="Leave empty if the tool did not report it." error={errors.dropped_packets} />
        <TextField label="Storage location" mono value={s.storage_location} onChange={(e) => set('storage_location', e.target.value)} placeholder="SSD-01:/captures/2026-10/" />
        <TextField label="File size (bytes)" type="number" min={0} mono value={s.file_size_bytes} onChange={(e) => set('file_size_bytes', e.target.value)} error={errors.file_size_bytes} />
        <TextField label="Original filename (if different)" mono value={s.original_filename} onChange={(e) => set('original_filename', e.target.value)} />
        <TextField
          wrapClass="sm:col-span-2"
          label="SHA-256 (optional)"
          mono
          value={s.sha_input}
          onChange={(e) => set('sha_input', e.target.value)}
          placeholder="paste sha256sum output"
          help="A pasted value is stored as “recorded”, not verified. Use “Verify checksum from file” on the capture page to verify it from the file contents."
          error={errors.sha_input}
        />
        <SelectField label="Responsible member" required options={lk.members.map((m) => ({ value: m.user_id, label: m.display_name }))} value={s.responsible_id} onChange={(e) => set('responsible_id', e.target.value)} error={errors.responsible_id} placeholder="Choose…" />
        <SelectField label="Validation status" options={CAPTURE_VALIDATION} value={s.validation_status} onChange={(e) => set('validation_status', e.target.value)} />
        <TextAreaField wrapClass="sm:col-span-2" label="Notes" rows={2} value={s.notes} onChange={(e) => set('notes', e.target.value)} />
      </div>

      {warnings.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-amber/35 bg-amber/8 p-3.5 text-sm text-amber-soft">
          {warnings.map((w) => (
            <div key={w} className="flex gap-2">
              <Icon name="problem" size={15} className="mt-0.5 flex-none" /> {w}
            </div>
          ))}
        </div>
      )}

      {original && needReason && (
        <TextAreaField
          label="Reason for changing recorded capture details (required)"
          help={`Changed: ${[...changedGuarded, ...(shaChanged ? ['sha256'] : [])].join(', ')}. Old and new values are kept in the history.`}
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={errors.reason}
        />
      )}

      {saveError && <Notice tone="error" title="Not saved">{saveError}</Notice>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" loading={saving}>
          {original ? 'Save changes' : 'Save capture'}
        </Button>
      </div>
    </form>
  );
}
