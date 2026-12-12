import { parseCalendarDate } from './calendarDate';

export function isCheckinCompletedOnPlanDate(completed: string | null | undefined, planDate: string | null | undefined, timezone?: string): boolean {
  if (!completed || !planDate || !parseCalendarDate(planDate)) return false;
  // A backend DATE already names the user's calendar day. Do not convert it
  // through UTC midnight, which shifts it backwards in western timezones.
  if (parseCalendarDate(completed)) return completed === planDate;
  const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(completed) ? `${completed}Z` : completed;
  const instant = new Date(timestamp);
  if (!Number.isFinite(instant.getTime())) return false;
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant);
    const value = (kind: string) => parts.find(part => part.type === kind)?.value;
    return `${value('year')}-${value('month')}-${value('day')}` === planDate;
  } catch { return false; }
}
