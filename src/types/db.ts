/**
 * Row types for the Supabase tables (see supabase/migrations).
 * Keep these in sync with the SQL when you add a column.
 */

export type UUID = string;
export type ISODate = string; // YYYY-MM-DD
export type ISOTimestamp = string;

/** Columns every research record has. */
export interface RecordMeta {
  id: UUID;
  code: string;
  created_at: ISOTimestamp;
  created_by: UUID | null;
  updated_at: ISOTimestamp;
  updated_by: UUID | null;
  deleted_at: ISOTimestamp | null;
  deleted_by: UUID | null;
  delete_reason: string | null;
}

export interface TeamMember {
  user_id: UUID;
  display_name: string;
  initials: string;
  role_label: 'research_lead' | 'student_researcher';
  email: string | null;
  active: boolean;
}

export interface AppSetting {
  key: string;
  value: unknown;
  description: string;
  updated_at: ISOTimestamp;
  updated_by: UUID | null;
}

export interface ResearchPhase {
  code: string;
  label: string;
  description: string;
  filename_token: string;
  allows_attack: boolean;
  sort_order: number;
}

export type RecordedStatus = 'online' | 'offline' | 'unknown' | 'maintenance' | 'retired';

export interface Device extends RecordMeta {
  category: string;
  name: string;
  make_model: string | null;
  quantity: number;
  role: string | null;
  firmware_version: string | null;
  ip_identifier: string | null;
  mac_identifier: string | null;
  recorded_status: RecordedStatus;
  status_recorded_at: ISOTimestamp | null;
  metric_capabilities: string[];
  acquired_on: ISODate | null;
  notes: string | null;
}

export interface DeviceChange {
  id: number;
  device_id: UUID;
  field: string;
  old_value: string | null;
  new_value: string | null;
  reason: string;
  changed_by: UUID | null;
  changed_at: ISOTimestamp;
}

export /** One shared team report per date; any member may edit or submit it. */
export interface DailyReport extends RecordMeta {
  report_date: ISODate;
  start_time: string | null;
  end_time: string | null;
  break_minutes: number;
  total_hours: number | null;
  work_done: string;
  objectives: string;
  outcomes: string;
  no_config_change: boolean;
  impact: string;
  problems_text: string;
  decisions_text: string;
  next_step: string;
  status: 'draft' | 'submitted';
  submitted_at: ISOTimestamp | null;
  submitted_by: UUID | null;
}

export type ConfigCategory =
  | 'network'
  | 'router_switch'
  | 'tool_version'
  | 'firmware'
  | 'sensor_pins'
  | 'ip_role'
  | 'capture_config'
  | 'time_sync'
  | 'isolation'
  | 'other';

export interface ConfigChange extends RecordMeta {
  changed_at: ISOTimestamp;
  timezone: string;
  category: ConfigCategory;
  device_id: UUID | null;
  system_name: string | null;
  previous_config: string;
  new_config: string;
  reason: string;
  responsible_id: UUID;
  related_capture_id: UUID | null;
  related_run_id: UUID | null;
  verification: 'pending' | 'verified' | 'failed' | 'not_applicable';
  verification_notes: string | null;
  notes: string | null;
}

export type Intensity = 'low' | 'medium' | 'high' | 'pulsing';
export type ChecksumStatus = 'pending' | 'recorded' | 'verified' | 'mismatch';

export interface Capture extends RecordMeta {
  filename: string;
  original_filename: string | null;
  started_at: ISOTimestamp;
  stopped_at: ISOTimestamp;
  duration_seconds: number;
  timezone: string;
  traffic_class: 'benign' | 'attack';
  phase_code: string;
  category: string | null;
  intensity: Intensity | null;
  run_number: number | null;
  network_conditions: string | null;
  isolation_status: 'isolated' | 'not_isolated' | 'unknown';
  dropped_packets: number | null;
  storage_location: string | null;
  file_size_bytes: number | null;
  sha256: string | null;
  checksum_status: ChecksumStatus;
  checksum_method: string | null;
  checksum_checked_at: ISOTimestamp | null;
  checksum_checked_by: UUID | null;
  file_presence: 'unverified' | 'verified' | 'missing';
  file_presence_checked_at: ISOTimestamp | null;
  responsible_id: UUID;
  validation_status: 'unreviewed' | 'valid' | 'flagged' | 'excluded';
  notes: string | null;
}

export type RunStatus = 'planned' | 'executed' | 'failed' | 'validated';

export interface AttackRun extends RecordMeta {
  run_number: number | null;
  status: RunStatus;
  experiment_date: ISODate;
  planned_start: ISOTimestamp | null;
  started_at: ISOTimestamp | null;
  ended_at: ISOTimestamp | null;
  attack_type: string;
  tool_name: string | null;
  tool_version: string | null;
  protocol: string | null;
  target_device_id: UUID | null;
  target_service: string | null;
  intensity: Intensity;
  phase_code: string;
  capture_id: UUID | null;
  isolation_confirmed: boolean;
  isolation_confirmed_by: UUID | null;
  isolation_confirmed_at: ISOTimestamp | null;
  benign_background: 'running' | 'not_running' | 'unknown';
  planned_settings: string;
  observations: string;
  outcome: string | null;
  responsible_id: UUID;
  notes: string | null;
}

export interface MetricDefinition {
  key: string;
  label: string;
  allowed_units: string[];
  description: string;
  sort_order: number;
}

export interface ImpactMeasurement extends RecordMeta {
  run_id: UUID | null;
  capture_id: UUID | null;
  device_id: UUID;
  metric_key: string;
  condition: 'baseline' | 'experimental';
  availability: 'measured' | 'unavailable' | 'not_measured';
  value: number | null;
  unit: string | null;
  method: string | null;
  sampling_interval_s: number | null;
  measured_from: ISOTimestamp | null;
  measured_to: ISOTimestamp | null;
  responsible_id: UUID;
  evidence: string | null;
  notes: string | null;
}

export interface ClockCheck extends RecordMeta {
  device_id: UUID | null;
  machine_label: string | null;
  checked_at: ISOTimestamp;
  sync_service: string;
  offset_value: number | null;
  offset_unit: 's' | 'ms' | 'us' | 'ns';
  offset_ms: number | null;
  threshold_ms: number | null;
  sync_status: 'within_threshold' | 'exceeds_threshold' | 'not_measured' | 'no_threshold';
  service_state: 'synchronised' | 'unsynchronised' | 'not_running' | 'unknown';
  verification_method: string | null;
  raw_output: string | null;
  responsible_id: UUID;
  notes: string | null;
}

export interface Problem extends RecordMeta {
  title: string;
  description: string;
  reported_on: ISODate;
  severity: 'low' | 'medium' | 'high' | 'critical';
  affected_module: string | null;
  responsible_id: UUID;
  related_device_id: UUID | null;
  related_capture_id: UUID | null;
  related_run_id: UUID | null;
  status: 'open' | 'resolved';
  resolution: string | null;
  resolved_on: ISODate | null;
}

export interface Decision extends RecordMeta {
  decided_on: ISODate;
  statement: string;
  rationale: string;
  alternatives: string;
  evidence: string;
  methodology_impact: string;
  status: 'proposed' | 'active' | 'superseded';
  include_in_digest: boolean;
}

export interface ChecklistItem {
  text: string;
  done: boolean;
}

export interface Milestone extends RecordMeta {
  week_number: number;
  title: string;
  planned_activities: string;
  start_date: ISODate | null;
  due_date: ISODate | null;
  responsible_id: UUID | null;
  checklist: ChecklistItem[];
  progress: number;
  status: 'not_started' | 'in_progress' | 'blocked' | 'completed';
  dependencies: string;
  risks: string;
  notes: string;
  completion_evidence: string;
  is_placeholder: boolean;
}

export interface ValidationRule {
  key: string;
  version: number;
  enabled: boolean;
  severity: 'error' | 'warning' | 'info';
  kind: 'data_quality' | 'methodology';
  title: string;
  description: string;
  resolution_hint: string;
  params: Record<string, unknown>;
  updated_at: ISOTimestamp;
  updated_by: UUID | null;
}

export interface ValidationException extends RecordMeta {
  rule_key: string;
  table_name: string;
  record_id: UUID;
  reason: string;
  responsible_id: UUID;
}

export interface Attachment extends RecordMeta {
  storage_path: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  entity_table: string;
  entity_id: UUID;
  description: string | null;
}

export interface BackupRecord extends RecordMeta {
  performed_at: ISOTimestamp;
  scope: 'full_json_export' | 'pg_dump' | 'audit_only' | 'other';
  method: string;
  destination_label: string;
  file_names: string;
  sha256: string | null;
  row_counts: Record<string, number>;
  status: 'created' | 'verified' | 'failed';
  verified_at: ISOTimestamp | null;
  verified_by: UUID | null;
  verification_notes: string | null;
  responsible_id: UUID;
  notes: string | null;
}

export interface AuditEvent {
  id: number;
  occurred_at: ISOTimestamp;
  actor_id: UUID | null;
  action: 'create' | 'update' | 'delete' | 'restore' | 'hard_delete' | 'link' | 'unlink' | 'export' | 'validation_run' | 'backup';
  table_name: string;
  record_id: UUID | null;
  record_code: string | null;
  changes: Record<string, unknown>;
  details: Record<string, unknown>;
}

export interface RecordRelabel {
  id: number;
  table_name: string;
  record_id: UUID;
  field: string;
  old_value: string | null;
  new_value: string | null;
  reason: string;
  changed_by: UUID | null;
  changed_at: ISOTimestamp;
}

/** Link rows (only the columns the UI needs). */
export interface LinkRow {
  id: UUID;
  [column: string]: string;
}
