import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Avatar, StatusBadge } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Card, Mono } from '@/components/ui/Layout';
import { ErrorState, LoadingBlock } from '@/components/ui/States';
import { useAuth } from '@/hooks/useAuth';
import { usePlain, useRefreshAll, useRows } from '@/hooks/useData';
import type { AuditEvent, Milestone } from '@/types/db';
import { useValidation } from '@/features/validation/useValidation';
import { currentWeek, scheduleStats } from '@/features/schedule/progress';
import { TABLE_LABEL, TABLE_PATH } from '@/features/resources/links';
import { contributors } from '@/features/reports/ReportsPage';
import { formatOffsetMs } from '@/utils/clock';
import { shortHash } from '@/utils/sha256';
import { addDays, dateInTz, formatDate, formatDateTime, formatDuration, formatTime, todayInTz, tzLabel } from '@/utils/time';
import { machineKey } from '@/features/clock/ClockOverview';

function Stat({ label, value, sub, tone, to, children }: { label: string; value: ReactNode; sub?: ReactNode; tone: 'accent' | 'violet' | 'lime' | 'coral' | 'blue'; to: string; children?: ReactNode }) {
  const styles = {
    accent: 'bg-accent/9 border-accent/38 text-[#7FF0DC]',
    violet: 'bg-violet/9 border-violet/38 text-violet-soft',
    lime: 'bg-lime/9 border-lime/38 text-lime-soft',
    coral: 'bg-coral/9 border-coral/38 text-[#FFA79B]',
    blue: 'bg-blue/9 border-blue/38 text-blue-soft',
  }[tone];
  return (
    <Link to={to} className={`flex flex-col gap-2.5 rounded-2xl border p-4 no-underline hover:brightness-110 md:p-[18px] ${styles}`}>
      <div className="text-[13px] font-semibold">{label}</div>
      <div className="font-display text-[30px] font-bold leading-none text-ink md:text-[34px]">{value}</div>
      {children}
      {sub && <div className="text-[13px] text-ink-3">{sub}</div>}
    </Link>
  );
}

export function DashboardPage() {
  const { member } = useAuth();
  const v = useValidation();
  const lk = v.lk;
  const navigate = useNavigate();
  const refresh = useRefreshAll();
  const milestones = useRows<Milestone>('milestones', { orderBy: 'week_number', ascending: true });
  const audit = usePlain<AuditEvent>('audit_log', { orderBy: 'occurred_at', limit: 12 });
  const today = todayInTz(lk.tz);
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);

  const inRange = (d: string | null | undefined) => Boolean(d && d >= from && d <= to);

  const data = useMemo(() => {
    const todays = v.reports.find((r) => r.report_date === today) ?? null;
    const latestClock = new Map<string, (typeof v.clockChecks)[number]>();
    for (const c of v.clockChecks) {
      const prev = latestClock.get(machineKey(c));
      if (!prev || c.checked_at > prev.checked_at) latestClock.set(machineKey(c), c);
    }
    const clocks = [...latestClock.values()];
    const measured = clocks.filter((c) => c.offset_ms != null);
    const maxAbs = measured.length ? Math.max(...measured.map((c) => Math.abs(c.offset_ms!))) : null;
    const caps = lk.captures.filter((c) => inRange(dateInTz(c.started_at, lk.tz)));
    const runs = lk.runs.filter((r) => inRange(r.experiment_date));
    const reportsByMember = lk.members.map((m) => ({
      name: m.display_name.split(' ')[0],
      submitted: v.reports.filter((r) => r.submitted_by === m.user_id && inRange(r.report_date)).length,
      contributed: v.reports.filter((r) => r.submitted_by !== m.user_id && contributors(r).includes(m.user_id) && inRange(r.report_date)).length,
    }));
    return {
      todays,
      clocks,
      maxAbs,
      violations: clocks.filter((c) => c.sync_status === 'exceeds_threshold'),
      unmeasured: clocks.filter((c) => c.sync_status !== 'within_threshold' && c.sync_status !== 'exceeds_threshold'),
      caps,
      runs,
      reportsByMember,
      configs: lk.configs.slice(0, 5),
      openProblems: lk.problems.filter((p) => p.status === 'open'),
      openDecisions: lk.decisions.filter((d) => d.status === 'proposed'),
    };
  }, [v.reports, v.clockChecks, lk, today, from, to]);

  if (v.isLoading) return <LoadingBlock label="Loading dashboard…" />;
  if (v.error) return <ErrorState error={v.error} onRetry={() => refresh()} />;

  const sched = scheduleStats(milestones.data ?? [], today);
  const week = currentWeek(lk.settings.scheduleStart, today);
  const online = lk.devices.filter((d) => d.recorded_status === 'online');
  const offline = lk.devices.filter((d) => d.recorded_status === 'offline');
  const activeFindings = v.findings.filter((f) => !f.excepted && !f.notConfigured);
  const notConfigured = v.findings.filter((f) => f.notConfigured);
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: lk.tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="flex flex-col gap-5 md:gap-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end">
        <div className="flex-1">
          <div className="eyebrow">
            {new Intl.DateTimeFormat('en-GB', { timeZone: lk.tz, weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date()).toUpperCase()} · {tzLabel(lk.tz)}
          </div>
          <h1 className="mt-1 font-display text-[26px] font-bold tracking-tight md:text-[30px]">
            {greet}, {member?.display_name.split(' ').slice(-1)[0]}
          </h1>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <TextField wrapClass="w-36" label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <TextField wrapClass="w-36" label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <Button icon="refresh" onClick={() => refresh()} aria-label="Refresh data">
            Refresh
          </Button>
        </div>
      </header>

      <nav aria-label="Quick actions" className="flex flex-wrap gap-2">
        <Button variant="primary" icon="plus" onClick={() => navigate('/reports/today')}>
          Today's report
        </Button>
        <LinkButton to="/captures?new=1" icon="capture">
          New capture
        </LinkButton>
        <LinkButton to="/runs?new=1" icon="run">
          New attack run
        </LinkButton>
        <LinkButton to="/config?new=1" icon="config">
          New config change
        </LinkButton>
        <LinkButton to="/clock?new=1" icon="clock">
          Clock check
        </LinkButton>
      </nav>

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-5">
        <Stat
          label="Today's team report"
          tone="accent"
          to="/reports/today"
          value={<span className="text-2xl">{data.todays ? (data.todays.status === 'submitted' ? 'Submitted' : 'Draft') : 'Pending'}</span>}
          sub={data.todays ? `${contributors(data.todays).length} of ${lk.members.length} members contributed` : 'Not started yet'}
        >
          <div className="h-1.5 rounded-full bg-line">
            <div className="h-1.5 rounded-full bg-accent" style={{ width: data.todays?.status === 'submitted' ? '100%' : data.todays ? '50%' : '0%' }} />
          </div>
        </Stat>
        <Stat
          label="8-week plan"
          tone="violet"
          to="/schedule"
          value={week === null ? <span className="text-xl">Not set</span> : week === 0 ? <span className="text-xl">Starts soon</span> : week > 8 ? <span className="text-xl">Finished</span> : <>Wk {week}<span className="text-[22px] text-faint">/8</span></>}
          sub={sched.total ? `${sched.overall}% overall · ${sched.overdue.length} overdue` : 'No milestones yet'}
        >
          <div className="grid grid-cols-8 gap-[3px]" aria-hidden="true">
            {sched.weeks.map((w) => (
              <div key={w.week} className={`h-1.5 rounded-sm ${w.completed ? 'bg-accent' : w.blocked ? 'bg-danger' : week === w.week ? 'bg-amber' : 'bg-line'}`} />
            ))}
          </div>
        </Stat>
        <Stat
          label="Recorded online"
          tone="lime"
          to="/devices"
          value={<>{online.length}<span className="text-[22px] text-faint">/{lk.devices.length}</span></>}
          sub={offline.length ? <span className="text-danger">{offline.length} recorded offline · {offline[0].name}</span> : 'Last recorded status, not live'}
        />
        <Stat label="Open problems" tone="coral" to="/problems" value={data.openProblems.length} sub={`${data.openDecisions.length} decision${data.openDecisions.length === 1 ? '' : 's'} still proposed`} />
        <Stat
          label="Clock sync · latest"
          tone="blue"
          to="/clock"
          value={data.maxAbs === null ? <span className="text-xl">No data</span> : <>{formatOffsetMs(data.maxAbs).split(' ')[0]}<span className="text-[20px] text-faint"> {formatOffsetMs(data.maxAbs).split(' ')[1]} max</span></>}
          sub={
            data.violations.length ? (
              <span className="text-danger">{data.violations.length} over threshold</span>
            ) : lk.settings.clockThresholdMs === null ? (
              <span className="text-amber">Threshold not configured</span>
            ) : data.clocks.length ? (
              `${data.clocks.length - data.unmeasured.length} of ${data.clocks.length} within ${lk.settings.clockThresholdMs} ms`
            ) : (
              'No checks recorded'
            )
          }
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr_1fr]">
        <Card title="Today's team report" actions={<Link to="/reports/today" className="text-[13px] no-underline">Open</Link>}>
          <Link to="/reports/today" className="flex items-center gap-3 rounded-xl border border-line bg-panel p-3 text-ink no-underline hover:bg-hover">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{formatDate(today)}</div>
              <div className="text-xs text-muted">
                {data.todays
                  ? data.todays.status === 'submitted'
                    ? `Submitted ${formatTime(data.todays.submitted_at, lk.tz)} by ${lk.memberName(data.todays.submitted_by)}`
                    : `Draft · last edited ${formatTime(data.todays.updated_at, lk.tz)} by ${lk.memberName(data.todays.updated_by)}`
                  : 'Not started — any member can start it'}
              </div>
            </div>
            <StatusBadge value={data.todays?.status ?? 'pending'} />
          </Link>
          <div className="flex flex-col gap-1">
            {lk.members.map((m, i) => {
              const did = data.todays ? contributors(data.todays).includes(m.user_id) : false;
              return (
                <div key={m.user_id} className="flex items-center gap-3 rounded-xl px-2.5 py-1.5">
                  <Avatar initials={m.initials} index={i} size={28} />
                  <span className="min-w-0 flex-1 truncate text-sm">{m.display_name}</span>
                  <span className={`text-xs ${did ? 'text-accent' : 'text-muted'}`}>{did ? 'Contributed' : '—'}</span>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted">One shared report per day. Any of the three members can edit or submit it.</p>
        </Card>

        <Card title="Devices" actions={<Link to="/devices" className="text-[13px] no-underline">Inventory</Link>}>
          {lk.devices.length === 0 ? (
            <p className="text-sm text-muted">No devices yet. <Link to="/devices?new=1">Add the first device</Link>.</p>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {lk.devices.slice(0, 8).map((d) => (
                <li key={d.id}>
                  <Link to={`/devices/${d.id}`} className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-ink no-underline hover:bg-hover">
                    <span
                      className={`h-2 w-2 flex-none rounded-full ${d.recorded_status === 'online' ? 'bg-accent shadow-[0_0_0_3px_rgba(46,230,200,.15)]' : d.recorded_status === 'offline' ? 'bg-danger shadow-[0_0_0_3px_rgba(255,138,138,.15)]' : 'bg-line-strong'}`}
                      title={`Recorded: ${d.recorded_status}`}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm">{d.name}</span>
                    <Mono className="text-xs text-muted">{d.ip_identifier ?? ''}</Mono>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted">Dots show the last recorded status. There is no live monitoring.</p>
        </Card>

        <Card
          tone="warning"
          title={
            <span className="flex items-center gap-2">
              <Icon name="problem" className="text-amber" /> Method warnings
            </span>
          }
          actions={<span className="font-mono text-xs font-semibold text-amber">{activeFindings.length}</span>}
        >
          {activeFindings.length === 0 ? (
            <p className="text-sm text-ink-3">No active findings from the enabled rules.</p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {activeFindings.slice(0, 4).map((f) => (
                <Link key={f.id} to={f.table && f.recordId && TABLE_PATH[f.table] ? `${TABLE_PATH[f.table]}/${f.recordId}` : '/validation'} className="flex flex-col gap-1 rounded-xl bg-amber/7 p-3 text-ink no-underline hover:bg-amber/12">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    {f.ruleTitle} <StatusBadge value={f.severity} />
                  </span>
                  <span className="text-[13px] text-ink-3">{f.message}</span>
                </Link>
              ))}
            </div>
          )}
          {notConfigured.length > 0 && <p className="text-xs text-amber">{notConfigured.length} rule setting(s) not configured yet.</p>}
          <Link to="/validation" className="text-[13px] no-underline">
            {v.summary.dataQuality} data-quality · {v.summary.methodology} methodology · {v.summary.excepted} excepted →
          </Link>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card title="Latest captures" actions={<Link to="/captures" className="text-[13px] no-underline">Capture log</Link>}>
          {lk.captures.length === 0 ? (
            <p className="text-sm text-muted">No captures recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="text-left font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
                    <th className="px-2.5 py-1.5 font-medium">File</th>
                    <th className="px-2.5 py-1.5 font-medium">Phase</th>
                    <th className="px-2.5 py-1.5 font-medium">Duration</th>
                    <th className="px-2.5 py-1.5 font-medium">SHA-256</th>
                  </tr>
                </thead>
                <tbody>
                  {lk.captures.slice(0, 5).map((c) => (
                    <tr key={c.id} className="cursor-pointer border-t border-[#26242B] hover:bg-hover" onClick={() => navigate(`/captures/${c.id}`)}>
                      <td className="max-w-[280px] truncate px-2.5 py-2.5 font-mono text-[13px]">
                        <Link to={`/captures/${c.id}`} className="text-ink no-underline">
                          {c.filename}
                        </Link>
                      </td>
                      <td className="px-2.5 py-2.5">
                        <StatusBadge value={c.traffic_class} title={lk.phaseLabel(c.phase_code)} /> <span className="text-xs text-muted">{lk.phaseByCode.get(c.phase_code)?.filename_token}</span>
                      </td>
                      <td className="px-2.5 py-2.5 font-mono text-[13px] text-ink-2">{formatDuration(c.duration_seconds)}</td>
                      <td className="px-2.5 py-2.5 font-mono text-[13px] text-muted">
                        {shortHash(c.sha256)} {c.checksum_status !== 'verified' && <StatusBadge value={c.checksum_status} />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 border-t border-line pt-3 text-center sm:grid-cols-4">
            {[
              ['Captures', data.caps.length],
              ['Benign', data.caps.filter((c) => c.traffic_class === 'benign').length],
              ['Attack', data.caps.filter((c) => c.traffic_class === 'attack').length],
              ['Attack runs', data.runs.length],
            ].map(([l, n]) => (
              <div key={l as string}>
                <div className="font-display text-xl font-bold">{n}</div>
                <div className="text-xs text-muted">{l} · {formatDate(from)}–{formatDate(to)}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Open problems" actions={<Link to="/problems" className="text-[13px] no-underline">All</Link>}>
          {data.openProblems.length === 0 ? (
            <p className="text-sm text-muted">No open problems.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {data.openProblems.slice(0, 5).map((p) => (
                <li key={p.id}>
                  <Link to={`/problems/${p.id}`} className="flex gap-2.5 text-ink no-underline">
                    <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${p.severity === 'high' || p.severity === 'critical' ? 'bg-danger' : 'bg-amber'}`} />
                    <span>
                      <span className="block text-sm">{p.title}</span>
                      <span className="block text-xs text-muted">
                        {formatDate(p.reported_on)} · {lk.memberName(p.responsible_id)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {data.openDecisions.length > 0 && (
            <p className="border-t border-line pt-2 text-[13px] text-ink-3">
              <Link to="/decisions">{data.openDecisions.length} unresolved (proposed) decision(s)</Link>
            </p>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Report contributions by member" actions={<span className="text-xs text-muted">{formatDate(from)}–{formatDate(to)}</span>}>
          <div className="h-44" role="img" aria-label="Team reports each member submitted or edited in the selected range">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.reportsByMember} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
                <XAxis dataKey="name" tick={{ fill: '#9C978E', fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#9C978E', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: '#1C1B20', border: '1px solid #3A3741', borderRadius: 10 }} cursor={{ fill: '#25232A' }} />
                <Bar dataKey="submitted" stackId="a" fill="#2EE6C8" name="Submitted" />
                <Bar dataKey="contributed" stackId="a" fill="#9B8CFF" name="Edited (not submitted)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Latest configuration changes" actions={<Link to="/config" className="text-[13px] no-underline">All</Link>}>
          {data.configs.length === 0 ? (
            <p className="text-sm text-muted">None recorded.</p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {data.configs.map((c) => (
                <li key={c.id}>
                  <Link to={`/config/${c.id}`} className="no-underline">
                    {c.code}
                  </Link>{' '}
                  <span className="text-xs text-muted">{formatDateTime(c.changed_at, lk.tz, false)}</span>
                  <div className="truncate text-ink-3">{c.new_config}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Recent activity" actions={<Link to="/audit" className="text-[13px] no-underline">Audit log</Link>}>
          {(audit.data ?? []).length === 0 ? (
            <p className="text-sm text-muted">No activity yet.</p>
          ) : (
            <ul className="flex flex-col gap-1.5 text-[13px]">
              {audit.data!.slice(0, 8).map((e) => (
                <li key={e.id} className="flex gap-2">
                  <span className="flex-none font-mono text-xs text-muted">{formatTime(e.occurred_at, lk.tz)}</span>
                  <span className="min-w-0 truncate">
                    <span className="font-semibold">{lk.memberName(e.actor_id).split(' ')[0]}</span> {e.action.replace('_', ' ')}{' '}
                    {e.record_id && TABLE_PATH[e.table_name] ? (
                      <Link to={`${TABLE_PATH[e.table_name]}/${e.record_id}`} className="no-underline">
                        {e.record_code ?? TABLE_LABEL[e.table_name]}
                      </Link>
                    ) : (
                      <span className="text-ink-3">{e.record_code ?? TABLE_LABEL[e.table_name] ?? e.table_name}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
