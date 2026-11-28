import { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Field';
import { Card, PageHeader, Tabs } from '@/components/ui/Layout';
import { EVENT_SPECS, MAIN_RUN_DAYS, type MainRunDay, type PlannedEvent } from './data';
import {
  computeProgress,
  formatCountdown,
  getEventPhase,
  hmsToSeconds,
  type EventPhase,
  type EventRecord,
} from './logic';
import { MainRunSummary } from './MainRunSummary';
import { MorningChecklistCard } from './MorningChecklistCard';
import { nowHmsInIst, useMainRunStore } from './storage';

type TabValue = MainRunDay['date'] | 'summary';

const PHASE_STEPS: { key: EventPhase | 'back_on'; label: string; e4Only?: boolean }[] = [
  { key: 'baseline', label: 'Baseline 10m' },
  { key: 'action_due', label: 'Action' },
  { key: 'outage', label: 'Outage 2m' },
  { key: 'back_on', label: 'Back On' },
  { key: 'replug_wait', label: 'Replug Wait 2m', e4Only: true },
  { key: 'recovery', label: 'Recovery 25m' },
  { key: 'completed', label: 'Completed' },
];

function phaseTone(phase: EventPhase): 'accent' | 'amber' | 'danger' | 'neutral' {
  switch (phase) {
    case 'completed':
      return 'accent';
    case 'action_due':
    case 'replug_wait':
      return 'amber';
    case 'outage':
      return 'danger';
    default:
      return 'neutral';
  }
}

function getDayTabLabel(day: MainRunDay): string {
  switch (day.date) {
    case '2026-11-28':
      return 'Sat 28 Nov (#1–5)';
    case '2026-11-29':
      return 'Sun 29 Nov (#6–14)';
    case '2026-11-30':
      return 'Mon 30 Nov (#1–13)';
    case '2026-12-01':
      return 'Tue 1 Dec (#1–13)';
    case '2026-12-02':
      return 'Wed 2 Dec (Idle Day)';
    default:
      return day.label;
  }
}

function defaultSelectedTab(todayIso: string): TabValue {
  const match = MAIN_RUN_DAYS.find((d) => d.date === todayIso);
  return match ? match.date : MAIN_RUN_DAYS[0].date;
}

export function MainRunPage() {
  const store = useMainRunStore();
  const [nowHms, setNowHms] = useState<string>(() => nowHmsInIst());
  const [activeTab, setActiveTab] = useState<TabValue>(() =>
    defaultSelectedTab(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())),
  );
  const [focusedEventId, setFocusedEventId] = useState<string | null>(null);
  const [shiftMinutesInput, setShiftMinutesInput] = useState<string>('0');
  const [logTime, setLogTime] = useState<string>(() => nowHmsInIst());
  const [logText, setLogText] = useState<string>('');

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowHms(nowHmsInIst());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const progress = useMemo(
    () => computeProgress(store.events, store.state.records),
    [store.events, store.state.records],
  );

  const tabs = useMemo(
    () => [
      ...MAIN_RUN_DAYS.map((day) => {
        const dp = progress.byDay.find((d) => d.date === day.date);
        return {
          value: day.date as TabValue,
          label: getDayTabLabel(day),
          count: day.isIdle ? undefined : dp?.completed,
        };
      }),
      { value: 'summary' as TabValue, label: 'Summary & Sensors' },
    ],
    [progress.byDay],
  );

  const selectedDay = useMemo(
    () => MAIN_RUN_DAYS.find((d) => d.date === activeTab) ?? null,
    [activeTab],
  );

  const dayEvents = useMemo(
    () => (selectedDay ? store.events.filter((e) => e.date === selectedDay.date) : []),
    [store.events, selectedDay],
  );

  const activeEvent: PlannedEvent | null = useMemo(() => {
    if (!selectedDay || selectedDay.isIdle || dayEvents.length === 0) return null;
    if (focusedEventId) {
      const explicit = dayEvents.find((e) => e.id === focusedEventId);
      if (explicit) return explicit;
    }
    const nextIncomplete = dayEvents.find((e) => !store.state.records[e.id]?.actualRecoveryEnd);
    return nextIncomplete ?? dayEvents[dayEvents.length - 1];
  }, [selectedDay, dayEvents, focusedEventId, store.state.records]);

  const activeRecord: EventRecord | undefined = activeEvent
    ? store.state.records[activeEvent.id]
    : undefined;

  const activePhase = useMemo(
    () => (activeEvent ? getEventPhase(activeEvent, activeRecord, nowHms) : null),
    [activeEvent, activeRecord, nowHms],
  );

  const handleTabChange = (next: TabValue) => {
    setActiveTab(next);
    setFocusedEventId(null);
    setShiftMinutesInput('0');
  };

  const handleAutoCalcShift = () => {
    if (!activeEvent) return;
    const nowSec = hmsToSeconds(nowHms);
    const plannedSec = hmsToSeconds(activeEvent.baseline);
    const diffMin = Math.round((nowSec - plannedSec) / 60);
    setShiftMinutesInput(String(diffMin));
  };

  const handleApplyShift = () => {
    if (!selectedDay || !activeEvent) return;
    const delta = Number(shiftMinutesInput);
    if (!Number.isFinite(delta) || delta === 0) return;
    store.shiftEventTimes(selectedDay.date, activeEvent.id, Math.round(delta));
    setShiftMinutesInput('0');
  };

  const handleAddPreRunLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDay) return;
    const trimmed = logText.trim();
    if (!trimmed) return;
    const timeVal = logTime.trim() || nowHms;
    store.addPreRunLog(selectedDay.date, { time: timeVal, text: trimmed });
    setLogText('');
    setLogTime(nowHmsInIst());
  };

  const preRunLogs = selectedDay ? (store.state.preRunLogs[selectedDay.date] ?? []) : [];
  const highlightPreRun =
    selectedDay?.date === '2026-11-28' || selectedDay?.date === '2026-12-02';

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Main Run · 4-Day Capture"
        eyebrow="Sat 28 Nov – Wed 2 Dec 2026 · 40 events (10× E1–E4) + 1 idle day"
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-md border border-line bg-card px-3 py-1.5">
              <span className="text-xs text-muted">IST</span>
              <span className="font-mono text-sm font-medium text-ink" data-testid="ist-clock">
                {nowHms}
              </span>
            </div>
            <div className="flex items-center gap-2 rounded-md border border-line bg-card px-3 py-1.5">
              <span className="text-xs text-muted">Completed</span>
              <span className="font-mono text-sm font-medium text-accent">
                {progress.completed} / {progress.total}
              </span>
            </div>
          </div>
        }
      />

      <Tabs tabs={tabs} value={activeTab} onChange={handleTabChange} />

      {activeTab === 'summary' && <MainRunSummary store={store} />}

      {selectedDay && (
        <div className="flex flex-col gap-6">
          {/* Day brief */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
            <div>
              <h2 className="text-base font-semibold text-ink">{selectedDay.title}</h2>
              <p className="mt-0.5 text-sm text-ink-3">{selectedDay.note}</p>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted">
              <span>Capture:</span>
              <code className="rounded bg-field px-2 py-0.5 font-mono text-ink-2">
                {store.state.dailyMeta[selectedDay.date]?.captureFile || selectedDay.defaultCaptureFile}
              </code>
            </div>
          </div>

          {/* Idle day notice */}
          {selectedDay.isIdle && (
            <Card tone="warning" title="Idle Day Rules (Wed 2 Dec · 09:00–18:00)">
              <ul className="list-disc space-y-1 pl-5 text-sm text-ink-2">
                <li>No E1–E4 fault events today. Leave all 8 visible devices powered and untouched.</li>
                <li>Do NOT connect a laptop to the testbed Wi-Fi during capture.</li>
                <li>Do NOT run battery-sensor tests during this capture.</li>
                <li>Log any unexpected observation or background traffic check in the Action Log below.</li>
              </ul>
            </Card>
          )}

          {/* Live Active Event Console */}
          {!selectedDay.isIdle && activeEvent && activePhase && (
            <Card
              title={
                <span className="flex flex-wrap items-center gap-2.5">
                  <span>Live Event Console</span>
                  <span className="font-mono text-sm text-accent">
                    #{activeEvent.seq} · {EVENT_SPECS[activeEvent.type].name}
                  </span>
                  <Badge tone={phaseTone(activePhase.phase)}>{activePhase.label}</Badge>
                </span>
              }
              actions={
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-[11px] uppercase tracking-wider text-muted">
                      Phase countdown
                    </div>
                    <div className="font-mono text-xl font-semibold text-ink">
                      {formatCountdown(activePhase.remainingSec)}
                    </div>
                  </div>
                </div>
              }
            >
              {/* Action instruction */}
              <p className="text-sm text-ink-2">{EVENT_SPECS[activeEvent.type].action}</p>

              {/* Phase stepper */}
              <div className="flex flex-wrap items-center gap-1.5 border-y border-rule py-2.5 text-xs">
                {PHASE_STEPS.filter((s) => !s.e4Only || activeEvent.type === 'E4').map((step, i) => {
                  const isCurrent =
                    activePhase.phase === step.key ||
                    (step.key === 'back_on' && activePhase.phase === 'outage' && activePhase.remainingSec === 0);
                  return (
                    <span key={step.key} className="flex items-center gap-1.5">
                      {i > 0 && <span className="text-muted">→</span>}
                      <span
                        className={`rounded px-2 py-0.5 ${
                          isCurrent
                            ? 'border border-accent text-accent font-medium'
                            : 'text-muted'
                        }`}
                      >
                        {step.label}
                      </span>
                    </span>
                  );
                })}
              </div>

              {/* One-tap action buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={activePhase.phase === 'pending' ? 'primary' : 'ghost'}
                  onClick={() => store.recordTimestamp(activeEvent.id, 'actualBaseline')}
                >
                  Start Baseline
                  {activeRecord?.actualBaseline && (
                    <span className="font-mono text-xs opacity-75">
                      ({activeRecord.actualBaseline})
                    </span>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant={
                    activePhase.phase === 'baseline' || activePhase.phase === 'action_due'
                      ? 'primary'
                      : 'ghost'
                  }
                  onClick={() => store.recordTimestamp(activeEvent.id, 'actualAction')}
                >
                  Record Action
                  {activeRecord?.actualAction && (
                    <span className="font-mono text-xs opacity-75">
                      ({activeRecord.actualAction})
                    </span>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant={activePhase.phase === 'outage' ? 'primary' : 'ghost'}
                  onClick={() => store.recordTimestamp(activeEvent.id, 'actualBackOn')}
                >
                  Record Back On
                  {activeRecord?.actualBackOn && (
                    <span className="font-mono text-xs opacity-75">
                      ({activeRecord.actualBackOn})
                    </span>
                  )}
                </Button>
                {activeEvent.type === 'E4' && (
                  <Button
                    size="sm"
                    variant={activePhase.phase === 'replug_wait' ? 'primary' : 'ghost'}
                    onClick={() => store.recordTimestamp(activeEvent.id, 'actualReplug')}
                  >
                    Record E4 Replug
                    {activeRecord?.actualReplug && (
                      <span className="font-mono text-xs opacity-75">
                        ({activeRecord.actualReplug})
                      </span>
                    )}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={activePhase.phase === 'recovery' ? 'primary' : 'ghost'}
                  onClick={() => store.recordTimestamp(activeEvent.id, 'actualRecoveryEnd')}
                >
                  Record Recovery End
                  {activeRecord?.actualRecoveryEnd && (
                    <span className="font-mono text-xs opacity-75">
                      ({activeRecord.actualRecoveryEnd})
                    </span>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant="subtle"
                  disabled={!store.canUndo}
                  onClick={store.undo}
                  title="Undo last timestamp or schedule shift"
                >
                  Undo
                </Button>
              </div>

              {/* E4 inline verification */}
              {activeEvent.type === 'E4' && (
                <div className="flex flex-col gap-2 rounded-md border border-line bg-field p-3">
                  <div className="text-xs font-medium text-ink-2">
                    E4 Two-Person & USB Verification
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
                    <Checkbox
                      label="2-person 5s power-off check (Board A + router + Pi within 5s)"
                      checked={Boolean(activeRecord?.e4TwoPerson5s)}
                      onChange={(v) =>
                        store.updateEventFlags(activeEvent.id, { e4TwoPerson5s: v })
                      }
                    />
                    <Checkbox
                      label="Unplug USB → Wait 5s → Replug → Check ip -br addr (eth1) & ping -c3 8.8.8.8"
                      checked={Boolean(activeRecord?.e4UsbVerified)}
                      onChange={(v) =>
                        store.updateEventFlags(activeEvent.id, { e4UsbVerified: v })
                      }
                    />
                  </div>
                </div>
              )}

              {/* Shift Remaining Times control */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3">
                <div className="text-xs text-muted">
                  Shift remaining times from <span className="font-mono text-ink-2">#{activeEvent.seq}</span> onward (preserves event order):
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-ink-3">
                    <span>Minutes behind:</span>
                    <input
                      type="number"
                      value={shiftMinutesInput}
                      onChange={(e) => setShiftMinutesInput(e.target.value)}
                      className="inp !w-20 !min-h-8 !py-1 font-mono text-xs"
                      aria-label="Minutes behind"
                    />
                  </label>
                  <Button size="sm" variant="ghost" onClick={handleAutoCalcShift}>
                    Auto-calc from now
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={handleApplyShift}
                    disabled={!shiftMinutesInput || Number(shiftMinutesInput) === 0}
                  >
                    Shift Remaining Times
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* Interactive Run Sheet Table */}
          {!selectedDay.isIdle && (
            <Card
              title="Run Sheet"
              actions={
                <span className="text-xs text-muted">
                  Click a row to load it in the Live Console · Times in IST
                </span>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-line text-xs font-medium text-muted">
                      <th className="py-2 pr-2.5 font-mono">#</th>
                      <th className="py-2 pr-3">Event</th>
                      <th className="py-2 pr-3 font-mono">Baseline</th>
                      <th className="py-2 pr-3 font-mono">Action</th>
                      <th className="py-2 pr-3 font-mono">Back on</th>
                      <th className="py-2 pr-3 font-mono">Replug (E4)</th>
                      <th className="py-2 pr-3 font-mono">Recovery ends</th>
                      <th className="py-2 pr-3">Actual action</th>
                      <th className="py-2 pr-3">Actual back on</th>
                      <th className="py-2 pr-3">Actual replug</th>
                      <th className="py-2 pr-3">Actual recovery</th>
                      <th className="py-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dayEvents.map((ev) => {
                      const rec = store.state.records[ev.id];
                      const isFocused = activeEvent?.id === ev.id;
                      const isDone = Boolean(rec?.actualRecoveryEnd);
                      return (
                        <tr
                          key={ev.id}
                          onClick={() => setFocusedEventId(ev.id)}
                          className={`cursor-pointer border-b border-rule transition-colors hover:bg-hover ${
                            isFocused ? 'bg-hover/60 shadow-[inset_2px_0_0_var(--color-accent)]' : ''
                          }`}
                        >
                          <td className="py-2 pr-2.5 font-mono text-ink-2">{ev.seq}</td>
                          <td className="whitespace-nowrap py-2 pr-3">
                            <span
                              className={`font-medium ${
                                isDone ? 'text-accent' : 'text-ink'
                              }`}
                            >
                              {EVENT_SPECS[ev.type].name}
                            </span>
                          </td>
                          <td className="py-2 pr-3 font-mono text-ink-3">{ev.baseline}</td>
                          <td className="py-2 pr-3 font-mono text-ink-3">{ev.action}</td>
                          <td className="py-2 pr-3 font-mono text-ink-3">{ev.backOn}</td>
                          <td className="py-2 pr-3 font-mono text-muted">
                            {ev.replug ?? '—'}
                          </td>
                          <td className="py-2 pr-3 font-mono text-ink-3">{ev.recoveryEnd}</td>

                          <td className="py-2 pr-3" onClick={(e) => e.stopPropagation()}>
                            <TimeCellInput
                              value={rec?.actualAction ?? ''}
                              label={`Actual action for event #${ev.seq}`}
                              onChange={(val) =>
                                store.recordTimestamp(ev.id, 'actualAction', val)
                              }
                              onNow={() => store.recordTimestamp(ev.id, 'actualAction')}
                            />
                          </td>
                          <td className="py-2 pr-3" onClick={(e) => e.stopPropagation()}>
                            <TimeCellInput
                              value={rec?.actualBackOn ?? ''}
                              label={`Actual back on for event #${ev.seq}`}
                              onChange={(val) =>
                                store.recordTimestamp(ev.id, 'actualBackOn', val)
                              }
                              onNow={() => store.recordTimestamp(ev.id, 'actualBackOn')}
                            />
                          </td>
                          <td className="py-2 pr-3" onClick={(e) => e.stopPropagation()}>
                            {ev.type === 'E4' ? (
                              <TimeCellInput
                                value={rec?.actualReplug ?? ''}
                                label={`Actual replug for event #${ev.seq}`}
                                onChange={(val) =>
                                  store.recordTimestamp(ev.id, 'actualReplug', val)
                                }
                                onNow={() => store.recordTimestamp(ev.id, 'actualReplug')}
                              />
                            ) : (
                              <span className="font-mono text-muted">—</span>
                            )}
                          </td>
                          <td className="py-2 pr-3" onClick={(e) => e.stopPropagation()}>
                            <TimeCellInput
                              value={rec?.actualRecoveryEnd ?? ''}
                              label={`Actual recovery end for event #${ev.seq}`}
                              onChange={(val) =>
                                store.recordTimestamp(ev.id, 'actualRecoveryEnd', val)
                              }
                              onNow={() => store.recordTimestamp(ev.id, 'actualRecoveryEnd')}
                            />
                          </td>
                          <td className="min-w-[160px] py-2" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              value={rec?.notes ?? ''}
                              onChange={(e) => store.updateEventNote(ev.id, e.target.value)}
                              placeholder="Notes..."
                              aria-label={`Notes for event #${ev.seq}`}
                              className="inp !min-h-7 !px-2 !py-1 text-xs"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* Pre-Run & Unscripted Action Log */}
          <Card
            tone={highlightPreRun ? 'warning' : undefined}
            title={
              selectedDay.date === '2026-11-28'
                ? 'Pre-Run & Unscripted Action Log (16:05–19:50 pre-run window)'
                : 'Pre-Run & Unscripted Action Log'
            }
          >
            <form onSubmit={handleAddPreRunLog} className="flex flex-wrap items-end gap-2">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={logTime}
                  onChange={(e) => setLogTime(e.target.value)}
                  placeholder="HH:MM:SS"
                  aria-label="Log entry time"
                  className="inp !w-24 !min-h-8 !px-2 !py-1 font-mono text-xs"
                />
                <Button size="sm" variant="ghost" onClick={() => setLogTime(nowHmsInIst())}>
                  Now
                </Button>
              </div>
              <input
                type="text"
                value={logText}
                onChange={(e) => setLogText(e.target.value)}
                placeholder={
                  selectedDay.date === '2026-11-28'
                    ? 'e.g., 16:05 capture started; eth1 verified; ping ok...'
                    : 'Log any pre-run check, unscripted action, or anomaly...'
                }
                aria-label="Log entry description"
                className="inp !min-h-8 flex-1 !py-1 text-sm"
              />
              <Button type="submit" size="sm" variant="primary" disabled={!logText.trim()}>
                Add entry
              </Button>
            </form>

            {preRunLogs.length === 0 ? (
              <p className="text-xs text-muted">No unscripted or pre-run actions logged for {selectedDay.label} yet.</p>
            ) : (
              <ul className="divide-y divide-rule border-t border-rule">
                {preRunLogs.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="flex min-w-0 items-baseline gap-3">
                      <span className="font-mono text-xs text-ink-3">{entry.time}</span>
                      <span className="break-words text-ink">{entry.text}</span>
                    </div>
                    <Button
                      size="sm"
                      variant="subtle"
                      onClick={() => store.deletePreRunLog(selectedDay.date, entry.id)}
                      aria-label="Delete log entry"
                    >
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Morning & End-of-Day Checklist Card */}
          <MorningChecklistCard
            date={selectedDay.date}
            dayLabel={selectedDay.label}
            defaultCaptureFile={selectedDay.defaultCaptureFile}
            store={store}
          />
        </div>
      )}
    </div>
  );
}

function TimeCellInput({
  value,
  label,
  onChange,
  onNow,
}: {
  value: string;
  label: string;
  onChange: (val: string) => void;
  onNow: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="HH:MM:SS"
        aria-label={label}
        className="inp !w-[84px] !min-h-7 !px-1.5 !py-0.5 font-mono text-xs"
      />
      <button
        type="button"
        onClick={onNow}
        className="h-7 rounded border border-line-strong px-1.5 text-[11px] font-medium text-ink-2 hover:bg-hover hover:text-ink"
      >
        Now
      </button>
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label={`Clear ${label}`}
          title="Clear timestamp"
          className="h-7 rounded border border-line px-1.5 text-[11px] text-muted hover:bg-hover hover:text-ink"
        >
          ×
        </button>
      )}
    </div>
  );
}
