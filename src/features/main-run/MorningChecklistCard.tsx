import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox, TextField } from '@/components/ui/Field';
import { Card } from '@/components/ui/Layout';
import { MORNING_CHECKLIST_ITEMS, VISIBLE_DEVICES_8 } from './data';
import { nowHmsInIst, type MainRunStore } from './storage';

export interface MorningChecklistCardProps {
  date: string;
  dayLabel: string;
  defaultCaptureFile: string;
  store: MainRunStore;
}

const PHASE_LABEL: Record<'morning' | 'during' | 'eod', string> = {
  morning: 'Morning',
  during: 'During run',
  eod: 'End of day',
};

const CHRONYC_CMD = 'chronyc tracking';
const W32TM_CMD = 'w32tm /stripchart /computer:192.168.0.50 /samples:3 /dataonly';

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      });
    }
  };

  return (
    <Button
      variant="ghost"
      size="sm"
      icon={copied ? 'check' : 'copy'}
      onClick={handleCopy}
      aria-label={`Copy ${label}`}
    >
      {copied ? 'Copied' : label}
    </Button>
  );
}

export function MorningChecklistCard({
  date,
  dayLabel,
  defaultCaptureFile,
  store,
}: MorningChecklistCardProps) {
  const dayChecks = store.state.checklists[date] ?? {};
  const dayDevices = store.state.devicesOnline[date] ?? {};
  const meta = store.state.dailyMeta[date] ?? {
    captureFile: defaultCaptureFile,
    captureStart: '',
    captureStop: '',
    droppedPackets: '',
    labDrivePath: '',
    chronycOffset: '',
    w32tmOffset: '',
  };

  const checkedCount = MORNING_CHECKLIST_ITEMS.filter((item) => Boolean(dayChecks[item.id])).length;
  const onlineCount = VISIBLE_DEVICES_8.filter((dev) => Boolean(dayDevices[dev])).length;
  const captureFile = meta.captureFile || defaultCaptureFile;
  const dumpcapCmd = `dumpcap -i "Ethernet 2" -b duration:3600 -w ${captureFile}`;

  return (
    <Card
      title={
        <span className="flex flex-wrap items-center gap-2.5">
          <span>Daily Checklist &amp; Capture Setup</span>
          <span className="font-mono text-xs font-normal text-muted">{dayLabel}</span>
        </span>
      }
      actions={
        <div className="flex items-center gap-2">
          <Badge tone={checkedCount === MORNING_CHECKLIST_ITEMS.length ? 'accent' : 'neutral'}>
            <span className="font-mono tnum">
              {checkedCount}/{MORNING_CHECKLIST_ITEMS.length}
            </span>{' '}
            checks
          </Badge>
          <Badge tone={onlineCount === VISIBLE_DEVICES_8.length ? 'accent' : 'amber'}>
            <span className="font-mono tnum">
              {onlineCount}/{VISIBLE_DEVICES_8.length}
            </span>{' '}
            devices
          </Badge>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left column: 7-item checklist + 8 visible devices */}
        <div className="flex min-w-0 flex-col gap-5">
          <div>
            <h3 className="mb-2.5 text-[13px] font-medium text-ink-3">
              Morning &amp; End-of-Day Protocol
            </h3>
            <div className="divide-y divide-rule border-y border-line">
              {MORNING_CHECKLIST_ITEMS.map((item) => {
                const checked = Boolean(dayChecks[item.id]);
                return (
                  <div key={item.id} className="flex items-start justify-between gap-3 py-2.5">
                    <Checkbox
                      checked={checked}
                      onChange={() => store.toggleChecklist(date, item.id)}
                      label={
                        <span className={checked ? 'text-muted line-through' : 'text-ink'}>
                          {item.label}
                        </span>
                      }
                      help={item.detail}
                    />
                    <span className="flex-none pt-0.5 text-[11px] text-muted">
                      {PHASE_LABEL[item.phase]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="lbl">8 Visible Devices Online</span>
              <span className="font-mono text-xs text-muted tnum">
                {onlineCount}/{VISIBLE_DEVICES_8.length}
              </span>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="8 Visible Devices Online">
              {VISIBLE_DEVICES_8.map((device) => {
                const on = Boolean(dayDevices[device]);
                return (
                  <button
                    key={device}
                    type="button"
                    aria-pressed={on}
                    onClick={() => store.toggleDeviceOnline(date, device)}
                    className={`h-[32px] rounded-full border px-3 text-[13px] font-medium transition-colors ${
                      on
                        ? 'border-accent bg-accent/12 text-accent'
                        : 'border-line-strong text-ink-3 hover:bg-hover'
                    }`}
                  >
                    {device}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right column: Clock Offsets + Capture (dumpcap) */}
        <div className="flex min-w-0 flex-col gap-5">
          <div className="rounded-md border border-line bg-field/40 p-3.5">
            <h3 className="mb-3 text-[13px] font-medium text-ink-3">Clock Offsets</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <TextField
                  label="Pi (chronyc tracking)"
                  placeholder="e.g. +0.000412 s"
                  mono
                  value={meta.chronycOffset}
                  onChange={(e) => store.updateDailyMeta(date, { chronycOffset: e.target.value })}
                />
                <div className="flex items-center justify-between gap-2">
                  <code className="truncate font-mono text-[11px] text-muted">{CHRONYC_CMD}</code>
                  <CopyButton text={CHRONYC_CMD} label="Copy" />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <TextField
                  label="Monitor laptop (w32tm)"
                  placeholder="e.g. +0.0032145 s"
                  mono
                  value={meta.w32tmOffset}
                  onChange={(e) => store.updateDailyMeta(date, { w32tmOffset: e.target.value })}
                />
                <div className="flex items-center justify-between gap-2">
                  <code className="truncate font-mono text-[11px] text-muted" title={W32TM_CMD}>
                    {W32TM_CMD}
                  </code>
                  <CopyButton text={W32TM_CMD} label="Copy" />
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-md border border-line bg-field/40 p-3.5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[13px] font-medium text-ink-3">Capture (dumpcap)</h3>
              <CopyButton text={dumpcapCmd} label="Copy command" />
            </div>

            <div className="mb-3 rounded border border-line bg-card px-3 py-2 font-mono text-xs text-ink-2 break-all">
              {dumpcapCmd}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                label="Capture file"
                mono
                wrapClass="sm:col-span-2"
                value={meta.captureFile}
                placeholder={defaultCaptureFile}
                onChange={(e) => store.updateDailyMeta(date, { captureFile: e.target.value })}
              />

              <div className="flex items-end gap-1.5">
                <TextField
                  label="Capture start (IST)"
                  mono
                  wrapClass="flex-1"
                  placeholder="HH:MM:SS"
                  value={meta.captureStart}
                  onChange={(e) => store.updateDailyMeta(date, { captureStart: e.target.value })}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="mb-0.5"
                  onClick={() => store.updateDailyMeta(date, { captureStart: nowHmsInIst() })}
                >
                  Now
                </Button>
              </div>

              <div className="flex items-end gap-1.5">
                <TextField
                  label="Capture stop (IST)"
                  mono
                  wrapClass="flex-1"
                  placeholder="HH:MM:SS"
                  value={meta.captureStop}
                  onChange={(e) => store.updateDailyMeta(date, { captureStop: e.target.value })}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="mb-0.5"
                  onClick={() => store.updateDailyMeta(date, { captureStop: nowHmsInIst() })}
                >
                  Now
                </Button>
              </div>

              <TextField
                label="Dropped packets"
                mono
                placeholder="0"
                value={meta.droppedPackets}
                onChange={(e) => store.updateDailyMeta(date, { droppedPackets: e.target.value })}
              />

              <TextField
                label="Lab drive backup path / status"
                mono
                placeholder="D:\lab_backup\... (verified)"
                value={meta.labDrivePath}
                onChange={(e) => store.updateDailyMeta(date, { labDrivePath: e.target.value })}
              />
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
