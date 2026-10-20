/**
 * Link tables and their (parent, child) columns. Must match the
 * link_defs list inside save_record() in supabase/migrations.
 */
export const LINK_TABLES = {
  capture_devices: { parent: 'capture_id', child: 'device_id' },
  run_sources: { parent: 'run_id', child: 'device_id' },
  run_configs: { parent: 'run_id', child: 'config_change_id' },
  decision_members: { parent: 'decision_id', child: 'member_id' },
  decision_configs: { parent: 'decision_id', child: 'config_change_id' },
  decision_runs: { parent: 'decision_id', child: 'run_id' },
  report_configs: { parent: 'report_id', child: 'config_change_id' },
  report_captures: { parent: 'report_id', child: 'capture_id' },
  report_runs: { parent: 'report_id', child: 'run_id' },
  report_problems: { parent: 'report_id', child: 'problem_id' },
  report_decisions: { parent: 'report_id', child: 'decision_id' },
} as const;

export type LinkTable = keyof typeof LINK_TABLES;

/** Tables that support soft delete / Trash, with display info. */
export const TRASHABLE: { table: string; label: string; path: string; title: (r: Record<string, unknown>) => string }[] = [
  { table: 'devices', label: 'Device', path: '/devices', title: (r) => String(r.name) },
  { table: 'daily_reports', label: 'Daily report', path: '/reports', title: (r) => `Report ${r.report_date}` },
  { table: 'config_changes', label: 'Config change', path: '/config', title: (r) => String(r.new_config).slice(0, 80) },
  { table: 'captures', label: 'Capture', path: '/captures', title: (r) => String(r.filename) },
  { table: 'attack_runs', label: 'Attack run', path: '/runs', title: (r) => `${r.attack_type} · ${r.intensity}` },
  { table: 'impact_measurements', label: 'Impact measurement', path: '/impact', title: (r) => String(r.metric_key) },
  { table: 'clock_checks', label: 'Clock check', path: '/clock', title: (r) => String(r.machine_label ?? r.device_id ?? '') },
  { table: 'problems', label: 'Problem', path: '/problems', title: (r) => String(r.title) },
  { table: 'decisions', label: 'Decision', path: '/decisions', title: (r) => String(r.statement).slice(0, 80) },
  { table: 'milestones', label: 'Milestone', path: '/schedule', title: (r) => `Week ${r.week_number}: ${r.title}` },
  { table: 'validation_exceptions', label: 'Validation exception', path: '/validation', title: (r) => `${r.rule_key}` },
  { table: 'attachments', label: 'Attachment', path: '', title: (r) => String(r.original_name) },
  { table: 'backup_records', label: 'Backup record', path: '/backups', title: (r) => String(r.destination_label) },
];

export const TABLE_LABEL: Record<string, string> = Object.fromEntries([
  ...TRASHABLE.map((t) => [t.table, t.label]),
  ['capture_devices', 'Capture devices'],
  ['run_sources', 'Run source nodes'],
  ['run_configs', 'Run config links'],
  ['decision_members', 'Decision members'],
  ['decision_configs', 'Decision config links'],
  ['decision_runs', 'Decision run links'],
  ['report_configs', 'Report config links'],
  ['report_captures', 'Report capture links'],
  ['report_runs', 'Report run links'],
  ['report_problems', 'Report problem links'],
  ['report_decisions', 'Report decision links'],
  ['app_settings', 'Setting'],
  ['research_phases', 'Research phase'],
  ['metric_definitions', 'Metric definition'],
  ['validation_rules', 'Validation rule'],
  ['validation_runs', 'Validation snapshot'],
]);

export const TABLE_PATH: Record<string, string> = Object.fromEntries(TRASHABLE.filter((t) => t.path).map((t) => [t.table, t.path]));
