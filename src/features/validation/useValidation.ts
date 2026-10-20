import { useMemo } from 'react';
import { usePlain, useRows } from '@/hooks/useData';
import { useLookups } from '@/hooks/useLookups';
import type { ClockCheck, DailyReport, ImpactMeasurement, ValidationException, ValidationRule } from '@/types/db';
import { runValidation, summarize } from './engine';

/** Loads everything the validation engine needs and runs it (read-only). */
export function useValidation() {
  const lk = useLookups();
  const rules = usePlain<ValidationRule>('validation_rules', { orderBy: 'key', ascending: true });
  const exceptions = useRows<ValidationException>('validation_exceptions', { orderBy: 'created_at' });
  const runSources = usePlain<{ run_id: string; device_id: string }>('run_sources');
  const impacts = useRows<ImpactMeasurement>('impact_measurements', { orderBy: 'created_at' });
  const clock = useRows<ClockCheck>('clock_checks', { orderBy: 'checked_at' });
  const reports = useRows<DailyReport>('daily_reports', { orderBy: 'report_date' });
  const reportConfigs = usePlain<{ report_id: string; config_change_id: string }>('report_configs');

  const queries = [rules, exceptions, runSources, impacts, clock, reports, reportConfigs];
  const isLoading = lk.isLoading || queries.some((q) => q.isLoading);
  const error = lk.error ?? queries.find((q) => q.error)?.error ?? null;

  const findings = useMemo(() => {
    if (isLoading || error) return [];
    return runValidation({
      rules: rules.data ?? [],
      exceptions: exceptions.data ?? [],
      runs: lk.runs,
      runSources: runSources.data ?? [],
      captures: lk.captures,
      impacts: impacts.data ?? [],
      clockChecks: clock.data ?? [],
      configs: lk.configs,
      reports: reports.data ?? [],
      reportConfigs: reportConfigs.data ?? [],
      clockThresholdMs: lk.settings.clockThresholdMs,
      machineName: (c) => (c.device_id ? lk.deviceName(c.device_id) : c.machine_label ?? '—'),
    });
  }, [isLoading, error, rules.data, exceptions.data, lk, runSources.data, impacts.data, clock.data, reports.data, reportConfigs.data]);

  return {
    isLoading,
    error,
    findings,
    summary: summarize(findings),
    rules: rules.data ?? [],
    exceptions: exceptions.data ?? [],
    clockChecks: clock.data ?? [],
    impacts: impacts.data ?? [],
    reports: reports.data ?? [],
    runSources: runSources.data ?? [],
    lk,
  };
}
