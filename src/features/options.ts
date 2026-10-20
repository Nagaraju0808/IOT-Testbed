/** Option lists shared by forms and filters. Values match the SQL check constraints. */
import type { Option } from '@/components/ui/Field';

const o = (pairs: [string, string][]): Option[] => pairs.map(([value, label]) => ({ value, label }));

export const INTENSITIES = o([
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
  ['pulsing', 'Pulsing'],
]);

export const TRAFFIC = o([
  ['benign', 'Benign'],
  ['attack', 'Attack'],
]);

export const RUN_STATUS = o([
  ['planned', 'Planned'],
  ['executed', 'Executed'],
  ['failed', 'Failed'],
  ['validated', 'Validated'],
]);

export const DEVICE_STATUS = o([
  ['online', 'Online (recorded)'],
  ['offline', 'Offline (recorded)'],
  ['unknown', 'Unknown'],
  ['maintenance', 'Maintenance'],
  ['retired', 'Retired'],
]);

export const CONFIG_CATEGORIES = o([
  ['network', 'Network configuration'],
  ['router_switch', 'Router / switch settings'],
  ['tool_version', 'Tool version / installation'],
  ['firmware', 'Firmware update'],
  ['sensor_pins', 'Sensor configuration / pins'],
  ['ip_role', 'IP address / network role'],
  ['capture_config', 'Packet-capture configuration'],
  ['time_sync', 'Time synchronisation'],
  ['isolation', 'Isolation / connectivity'],
  ['other', 'Other'],
]);

export const VERIFICATION = o([
  ['pending', 'Pending'],
  ['verified', 'Verified'],
  ['failed', 'Failed'],
  ['not_applicable', 'Not applicable'],
]);

export const ISOLATION = o([
  ['isolated', 'Isolated from the internet'],
  ['not_isolated', 'Not isolated'],
  ['unknown', 'Unknown / not recorded'],
]);

export const BENIGN_BG = o([
  ['running', 'Running'],
  ['not_running', 'Not running'],
  ['unknown', 'Not recorded'],
]);

export const CAPTURE_VALIDATION = o([
  ['unreviewed', 'Unreviewed'],
  ['valid', 'Valid'],
  ['flagged', 'Flagged'],
  ['excluded', 'Excluded from dataset'],
]);

export const SEVERITY = o([
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
  ['critical', 'Critical'],
]);

export const PROBLEM_STATUS = o([
  ['open', 'Open'],
  ['resolved', 'Resolved'],
]);

export const DECISION_STATUS = o([
  ['proposed', 'Proposed'],
  ['active', 'Active'],
  ['superseded', 'Superseded'],
]);

export const SYNC_SERVICES = o([
  ['chrony', 'chrony'],
  ['ntpd', 'ntpd'],
  ['systemd-timesyncd', 'systemd-timesyncd'],
  ['windows-time', 'Windows Time (w32tm)'],
  ['ptp', 'PTP'],
  ['manual', 'Manual comparison'],
  ['other', 'Other'],
]);

export const OFFSET_UNITS = o([
  ['ms', 'ms'],
  ['us', 'µs'],
  ['ns', 'ns'],
  ['s', 's'],
]);

export const SERVICE_STATE = o([
  ['synchronised', 'Service reports synchronised'],
  ['unsynchronised', 'Service reports NOT synchronised'],
  ['not_running', 'Service not running'],
  ['unknown', 'Not recorded'],
]);

export const AVAILABILITY = o([
  ['measured', 'Measured'],
  ['unavailable', 'Unavailable on this hardware'],
  ['not_measured', 'Not measured this time'],
]);

export const CONDITION = o([
  ['baseline', 'Benign baseline'],
  ['experimental', 'Experimental (during attack)'],
]);

export const MODULES = o([
  ['devices', 'Devices'],
  ['network', 'Network'],
  ['captures', 'Captures'],
  ['attack_runs', 'Attack runs'],
  ['impact', 'Device impact'],
  ['clock', 'Clock sync'],
  ['tooling', 'Tooling'],
  ['application', 'This application'],
  ['other', 'Other'],
]);

export const BACKUP_SCOPE = o([
  ['pg_dump', 'Database dump (pg_dump)'],
  ['full_json_export', 'Full JSON export from the app'],
  ['audit_only', 'Audit history only'],
  ['other', 'Other'],
]);

export const BACKUP_STATUS = o([
  ['created', 'Created (not yet verified)'],
  ['verified', 'Verified'],
  ['failed', 'Failed'],
]);
