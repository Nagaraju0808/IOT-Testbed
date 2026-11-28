import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, Progress } from '@/components/ui/Layout';
import { BATTERY_SENSOR_TEST, EVENT_SPECS, type EventType } from './data';
import { computeProgress, formatRunSheetCsv } from './logic';
import type { MainRunStore } from './storage';

export interface MainRunSummaryProps {
  store: MainRunStore;
}

const EVENT_TYPES: EventType[] = ['E1', 'E2', 'E3', 'E4'];

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function MainRunSummary({ store }: MainRunSummaryProps) {
  const progress = computeProgress(store.events, store.state.records);
  const overallPct = progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

  const handleExportCsv = () => {
    const csv = formatRunSheetCsv(store.events, store.state.records);
    triggerDownload('main_run_sheet.csv', csv, 'text/csv;charset=utf-8');
  };

  const handleExportJson = () => {
    const json = store.exportJson();
    triggerDownload('main_run_backup.json', json, 'application/json;charset=utf-8');
  };

  return (
    <div className="flex flex-col gap-5">
      {/* 40-event progress matrix */}
      <Card
        title="4-Day Run Progress Matrix"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" icon="export" onClick={handleExportCsv}>
              Export Run Sheet CSV
            </Button>
            <Button variant="ghost" size="sm" icon="backup" onClick={handleExportJson}>
              Export Full JSON Backup
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Overall + By Type */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <div className="lbl">Overall Completion</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono text-[28px] font-normal leading-none text-ink tnum">
                    {progress.completed}
                  </span>
                  <span className="font-mono text-sm text-muted tnum">/ {progress.total} events</span>
                </div>
              </div>
              <span className="font-mono text-sm text-accent tnum">{overallPct}%</span>
            </div>
            <Progress value={overallPct} tone="accent" />

            <div className="grid grid-cols-2 divide-x divide-y divide-rule border border-line rounded-md sm:grid-cols-4 sm:divide-y-0">
              {EVENT_TYPES.map((type) => {
                const stat = progress.byType[type];
                const done = stat.planned > 0 && stat.completed === stat.planned;
                return (
                  <div key={type} className="flex flex-col gap-0.5 px-3 py-2.5">
                    <span className="font-mono text-xs font-medium text-ink-3">{type}</span>
                    <span className="text-[11px] text-muted">{EVENT_SPECS[type].short}</span>
                    <span
                      className={`mt-1 font-mono text-base tnum ${
                        done ? 'text-accent' : 'text-ink'
                      }`}
                    >
                      {stat.completed}
                      <span className="text-xs text-muted">/{stat.planned}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Per-day status */}
          <div className="lg:col-span-7">
            <div className="lbl mb-2">Per-Day Status (Nov 28 – Dec 2)</div>
            <div className="divide-y divide-rule border-y border-line">
              {progress.byDay.map((day) => {
                const isDone = !day.isIdle && day.planned > 0 && day.completed === day.planned;
                return (
                  <div
                    key={day.date}
                    className="flex items-center justify-between gap-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs text-muted tnum">{day.date}</span>
                      <span className="font-medium text-ink-2 truncate">{day.label}</span>
                    </div>
                    <div className="flex items-center gap-3 flex-none">
                      {day.isIdle ? (
                        <Badge tone="neutral">Idle Day (0 events)</Badge>
                      ) : (
                        <>
                          <span className="font-mono text-xs text-ink tnum">
                            {day.completed}/{day.planned}
                          </span>
                          <Badge tone={isDone ? 'accent' : day.completed > 0 ? 'amber' : 'neutral'}>
                            {isDone ? 'Complete' : day.completed > 0 ? 'In progress' : 'Pending'}
                          </Badge>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      {/* Battery Sensors Test Reference + E4 Replug Protocol */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card
          className="lg:col-span-7"
          title="Battery Sensors Test Reference"
          actions={
            <Badge tone="accent">
              <span className="font-mono tnum">
                {BATTERY_SENSOR_TEST.packets.toLocaleString()} pkts · {BATTERY_SENSOR_TEST.dropped}{' '}
                dropped
              </span>
            </Badge>
          }
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
            <span>
              File:{' '}
              <code className="font-mono text-ink-2">{BATTERY_SENSOR_TEST.captureFile}</code>
            </span>
            <span>
              Window: <span className="font-mono text-ink-2">{BATTERY_SENSOR_TEST.window}</span>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-medium text-muted">
                  <th className="py-2 pr-3 font-medium">Sensor</th>
                  <th className="py-2 px-3 font-medium">Triggered</th>
                  <th className="py-2 px-3 font-medium">First seen</th>
                  <th className="py-2 px-3 font-medium">IP address</th>
                  <th className="py-2 px-3 text-right font-medium">Packets</th>
                  <th className="py-2 pl-3 text-right font-medium">Bytes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {BATTERY_SENSOR_TEST.sensors.map((s) => (
                  <tr key={s.code}>
                    <td className="py-2 pr-3 font-mono text-xs font-medium text-ink">{s.code}</td>
                    <td className="py-2 px-3 font-mono text-xs text-ink-2 tnum">{s.triggered}</td>
                    <td className="py-2 px-3 font-mono text-xs text-ink-2 tnum">{s.firstSeen}</td>
                    <td className="py-2 px-3 font-mono text-xs text-ink-3 tnum">{s.ip}</td>
                    <td className="py-2 px-3 text-right font-mono text-xs text-ink tnum">
                      {s.packets.toLocaleString()}
                    </td>
                    <td className="py-2 pl-3 text-right font-mono text-xs text-ink-2 tnum">
                      {s.bytes.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="border-t border-line pt-2.5 text-xs text-muted">
            <span className="font-medium text-ink-3">Rule 5:</span> {BATTERY_SENSOR_TEST.note}
          </p>
        </Card>

        <Card
          className="lg:col-span-5"
          title="E4 Full Power Cut &amp; Replug Protocol"
          actions={<Badge tone="amber">39 min total</Badge>}
        >
          <ol className="flex flex-col gap-2.5 text-sm text-ink-2">
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 font-mono text-xs text-accent tnum">+00m</span>
              <span>
                Start 10-minute quiet baseline (<span className="font-mono text-xs">10m</span>).
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 font-mono text-xs text-accent tnum">+10m</span>
              <span>
                Two people switch off <strong>Board A</strong>, <strong>Router wall switch</strong>,
                and <strong>Pi wall switch</strong> together within <span className="font-mono text-xs">5s</span>.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 font-mono text-xs text-accent tnum">+12m</span>
              <span>Power all 3 switches back on.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 font-mono text-xs text-warning tnum">+14m</span>
              <span>
                Unplug Pi&apos;s USB Ethernet adapter, wait <span className="font-mono text-xs">5s</span>,
                plug back in. Verify{' '}
                <code className="font-mono text-xs text-ink">ip -br addr</code> shows{' '}
                <code className="font-mono text-xs text-ink">eth1</code> and{' '}
                <code className="font-mono text-xs text-ink">ping -c3 8.8.8.8</code> succeeds.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 font-mono text-xs text-accent tnum">+39m</span>
              <span>25-minute recovery window ends.</span>
            </li>
          </ol>
        </Card>
      </div>
    </div>
  );
}
