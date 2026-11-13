/**
 * Row types for the tables the website uses (see supabase/migrations).
 * Keep these in sync with the SQL when you add a column.
 */

export type UUID = string;
export type ISODate = string; // YYYY-MM-DD
export type ISOTimestamp = string;

/** Columns every record has (attribution + soft delete). */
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

export type RecordedStatus = 'online' | 'offline' | 'unknown' | 'maintenance' | 'retired';

/** Device Tracker sheet. */
export interface Device extends RecordMeta {
  serial_no: number | null;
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
  /** Device map code of this device, if it has one */
  map_code: string | null;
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

/** "Device map" tab. `code` is chosen by the team (PI, CAM, ESP1 …). */
export interface DeviceMapEntry extends RecordMeta {
  device: string;
  ip: string | null;
  mac: string | null;
  role: string | null;
  firmware: string | null;
  notes: string | null;
}

export type DayType = 'weekday' | 'saturday' | 'sunday';
export type ScheduleMethod = 'in_person' | 'app_mobile_data' | 'voice' | 'physical_switch';

/** Planned activity of the 14-day benign run. `code` is SCH-001 … */
export interface ActivitySchedule extends RecordMeta {
  day_type: DayType;
  /** set: the row applies on this date only, and replaces the template rows of that date */
  run_date: ISODate | null;
  planned_time: string; // HH:MM:SS
  activity_key: string;
  description: string;
  device_codes: string[];
  method: ScheduleMethod;
  notes: string | null;
  sort_order: number;
  active: boolean;
  effective_from: ISODate;
}

/** "Run log" tab. `code` is the Event ID (E0001 …). */
export interface RunLogEntry extends RecordMeta {
  event_date: ISODate;
  start_time: string; // HH:MM:SS
  end_time: string | null;
  /** first of device_codes */
  device_code: string;
  device_codes: string[];
  device_name: string;
  action: string;
  method: string | null;
  scripted: boolean | null;
  alexa_query_no: number | null;
  operator_id: UUID;
  schedule_id: UUID | null;
  activity_key: string | null;
  notes: string | null;
}

export type CheckValue = 'done' | 'not_done' | 'issue' | null;

/** "Daily checklist" tab. */
export interface ChecklistEntry extends RecordMeta {
  day_no: number | null;
  check_date: ISODate;
  capture_running: CheckValue;
  drops_zero: CheckValue;
  chrony_am: CheckValue;
  chrony_pm: CheckValue;
  stripchart_saved: CheckValue;
  dnsmasq_saved: CheckValue;
  unknown_device: 'yes' | 'no' | null;
  telemetry_ok: CheckValue;
  backup_copied: CheckValue;
  monitor_wifi_off: CheckValue;
  files_corrected: CheckValue;
  files_pass: number | null;
  files_warn: number | null;
  files_skip: number | null;
  drops_count: number | null;
  backup_location: string | null;
  rain_plate_dried: CheckValue;
  soil_pot_ok: CheckValue;
  issues_notes: string | null;
}

/** One hourly capture file (only the columns the website shows). */
export interface Capture extends RecordMeta {
  filename: string;
  started_at: ISOTimestamp;
  stopped_at: ISOTimestamp;
  traffic_class: 'benign' | 'attack';
  phase_code: string;
  corr_duration_min: number | null;
  corr_packets: number | null;
  exchanges_used: number | null;
  exchanges_per_min: number | null;
  max_gap_s: number | null;
  offset_min_ms: number | null;
  offset_max_ms: number | null;
  drift_ppm: number | null;
  residual_median_ms: number | null;
  residual_max_ms: number | null;
  correction_status: string | null;
  correction_warnings: string | null;
  correction_imported_at: ISOTimestamp | null;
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
