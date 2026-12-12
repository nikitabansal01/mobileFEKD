import { parseCalendarDate } from './calendarDate';
import type { CycleInfo } from '../services/homeService';

export function calendarKey(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}
export function shiftCalendarMonth(value: Date, direction: number) {
  return new Date(value.getFullYear(), value.getMonth() + direction, 1);
}
export function calendarObservation(day: string, cycle: CycleInfo | null) {
  if (!parseCalendarDate(day)) return { reportedStart: false, phase: null };
  return { reportedStart: !!cycle?.last_period_start && day === cycle.last_period_start,
    phase: cycle?.as_of_date === day ? cycle.phase : null };
}
export function canSavePeriodDate(day: string, asOfDate: string) {
  return !!parseCalendarDate(day) && !!parseCalendarDate(asOfDate) && day <= asOfDate;
}
