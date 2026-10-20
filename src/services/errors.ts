/**
 * Turn Supabase/PostgREST/Postgres errors into messages a researcher can
 * act on. The database is the source of truth for validation; these
 * messages explain what it rejected.
 */

export interface DbErrorLike {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}

const CONSTRAINT_MESSAGES: Record<string, string> = {
  daily_reports_one_per_day: 'That team member already has a daily report for this date. Open the existing report instead.',
  report_submitted_complete: 'A report can only be submitted once start/end time, work done and next step are filled in.',
  devices_unique_active: 'A device with the same name and make/model already exists.',
  captures_filename_active: 'Another capture already uses this filename.',
  capture_times: 'The stop time must be after the start time.',
  capture_intensity_attack_only: 'Benign captures cannot have an intensity tier.',
  capture_checksum_consistent: 'A checksum status other than "pending" needs a SHA-256 value (and vice versa).',
  run_times: 'The run end time must be after its start time.',
  run_executed_has_times: 'Executed and validated runs need an actual start time.',
  impact_value_iff_measured: 'Enter a value only when the metric was measured. Unavailable or unmeasured metrics have no value (never 0).',
  impact_unit_when_measured: 'Measured values need a unit.',
  impact_times: 'Measurement end must be after its start.',
  impact_experimental_link: 'Experimental observations must reference an attack run or capture.',
  clock_machine: 'Choose a device or type a machine name.',
  config_target: 'Choose the affected device or type the affected system.',
  problem_resolution: 'Resolved problems need resolution details and a resolution date.',
  milestone_completed: 'A milestone can only be completed at 100% progress.',
  milestone_dates: 'The due date cannot be before the start date.',
  backup_verified: 'Verified backups need verification notes.',
  validation_exceptions_active: 'An active exception already exists for this rule and record.',
  attachment_no_pcap: 'PCAP/PCAPNG files must stay on the research SSD; record their metadata in the Capture log instead.',
};

export function friendlyError(err: unknown): string {
  if (!err) return 'Unknown error';
  const e = err as DbErrorLike;
  const msg = e.message ?? String(err);

  for (const [name, text] of Object.entries(CONSTRAINT_MESSAGES)) {
    if (msg.includes(name) || e.details?.includes(name)) return text;
  }
  if (e.code === '23505' || /duplicate key/.test(msg)) return 'This would create a duplicate record. ' + (e.details ?? '');
  if (e.code === '42501' || /row-level security|permission denied/.test(msg)) {
    return 'You are not authorised to do this. Only active team members can access research records.';
  }
  if (e.code === '23503' || /foreign key/.test(msg)) return 'A linked record does not exist or is not accessible.';
  if (/JWT expired|invalid JWT|refresh_token/i.test(msg)) return 'Your session has expired. Please sign in again.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Network error: could not reach the database. Check your connection.';
  return msg;
}
