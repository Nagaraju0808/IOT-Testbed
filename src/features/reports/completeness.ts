/**
 * Daily report completeness (the nine sections). Pure so it can be tested.
 */
export interface ReportDraft {
  report_date: string;
  start_time: string;
  end_time: string;
  break_minutes: string;
  work_done: string;
  objectives: string;
  outcomes: string;
  no_config_change: boolean;
  configs: string[];
  captures: string[];
  runs: string[];
  impact: string;
  problems_text: string;
  problems: string[];
  decisions_text: string;
  decisions: string[];
  next_step: string;
}

export const SECTION_TITLES = [
  'Date & hours',
  'Work done',
  'Configuration changes',
  'Captures',
  'Attack runs',
  'Impact',
  'Problems',
  'Decisions',
  'Next step',
] as const;

export interface SectionState {
  done: boolean;
  hint: string;
}

export function sectionStates(d: ReportDraft): SectionState[] {
  const has = (s: string) => s.trim().length > 0;
  return [
    { done: Boolean(d.report_date && d.start_time && d.end_time), hint: 'Enter start and end time.' },
    { done: has(d.work_done), hint: 'Describe the work done.' },
    { done: d.no_config_change || d.configs.length > 0, hint: 'Link a config change or tick “No configuration change today”.' },
    { done: true, hint: '' }, // captures are optional: none is a valid answer
    { done: true, hint: '' }, // attack runs are optional
    { done: has(d.impact), hint: 'Describe observed impact (or write “None observed”).' },
    { done: has(d.problems_text) || d.problems.length > 0, hint: 'Note problems (or write “None”).' },
    { done: has(d.decisions_text) || d.decisions.length > 0, hint: 'Note decisions (or write “None”).' },
    { done: has(d.next_step), hint: 'Plan the next step.' },
  ];
}

/** Problems that block submission (mirrors the database constraint plus section 3). */
export function submitBlockers(d: ReportDraft): string[] {
  const out: string[] = [];
  if (!d.start_time || !d.end_time) out.push('Section 1: start and end time are required.');
  if (!d.work_done.trim()) out.push('Section 2: work done is required.');
  if (!d.no_config_change && d.configs.length === 0) out.push('Section 3: link a configuration change or tick “No configuration change today”.');
  if (!d.next_step.trim()) out.push('Section 9: next step is required.');
  const b = Number(d.break_minutes || 0);
  if (!Number.isInteger(b) || b < 0 || b > 1440) out.push('Section 1: break must be 0–1440 minutes.');
  return out;
}
