/** Eight-week schedule statistics (pure, unit-tested). */
import type { Milestone } from '@/types/db';
import { daysBetween } from '@/utils/time';

export function checklistProgress(m: Pick<Milestone, 'checklist' | 'progress'>): number {
  if (!m.checklist.length) return m.progress;
  return Math.round((m.checklist.filter((c) => c.done).length / m.checklist.length) * 100);
}

/** Current plan week (1–8) from the configured start date, or null if not configured / outside the plan. */
export function currentWeek(startDate: string | null, today: string): number | null {
  if (!startDate) return null;
  const d = daysBetween(startDate, today);
  if (d < 0) return 0; // plan not started yet
  const w = Math.floor(d / 7) + 1;
  return w > 8 ? 9 : w; // 9 = plan finished
}

export function scheduleStats(milestones: Milestone[], today: string) {
  const live = milestones.filter((m) => !m.deleted_at);
  const completed = live.filter((m) => m.status === 'completed');
  const overdue = live.filter((m) => m.status !== 'completed' && m.due_date && m.due_date < today);
  const blocked = live.filter((m) => m.status === 'blocked');
  const upcoming = live
    .filter((m) => m.status !== 'completed' && m.due_date && m.due_date >= today && daysBetween(today, m.due_date) <= 7)
    .sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''));
  const overall = live.length ? Math.round(live.reduce((s, m) => s + m.progress, 0) / live.length) : 0;
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const ms = live.filter((m) => m.week_number === i + 1);
    return {
      week: i + 1,
      count: ms.length,
      progress: ms.length ? Math.round(ms.reduce((s, m) => s + m.progress, 0) / ms.length) : null,
      completed: ms.length > 0 && ms.every((m) => m.status === 'completed'),
      blocked: ms.some((m) => m.status === 'blocked'),
    };
  });
  return {
    total: live.length,
    completed: completed.length,
    overdue,
    blocked,
    upcoming,
    overall,
    weeks,
    placeholders: live.filter((m) => m.is_placeholder).length,
  };
}
