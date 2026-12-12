import { getAuth } from 'firebase/auth';
import { cancellableInsightsToken } from './personalInsightsService';
import type { CycleInfo } from './homeService';
import { parseCalendarDate } from '../utils/calendarDate';

export interface CycleCalendarDay {
  date: string; cycle_day: number | null; phase: string | null;
  is_projection: boolean; reported_period_start: boolean;
}
export interface CycleCalendarMonth {
  month: string; cycle_info: CycleInfo; days: CycleCalendarDay[];
}

export function parseCycleCalendarMonth(value: any, expectedMonth: string): CycleCalendarMonth {
  if (value?.month !== expectedMonth || !Array.isArray(value.days)) throw new Error('Your calendar records could not be loaded.');
  const first = parseCalendarDate(`${expectedMonth}-01`);
  if (!first) throw new Error('Choose a valid calendar month.');
  const expectedDays = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  if (value.days.length !== expectedDays) throw new Error('Your calendar records are incomplete.');
  const info = parseCycleCalendar(value);
  const seen = new Set<string>();
  const days = value.days.map((row: any): CycleCalendarDay => {
    if (!row || typeof row.date !== 'string' || !parseCalendarDate(row.date) || row.date.slice(0, 7) !== expectedMonth || seen.has(row.date)
      || typeof row.is_projection !== 'boolean' || typeof row.reported_period_start !== 'boolean') throw new Error('Your calendar records could not be loaded.');
    seen.add(row.date);
    if (row.reported_period_start && row.date !== info.last_period_start) throw new Error('Your reported period date could not be confirmed.');
    if (info.as_of_date && row.is_projection !== (row.date > info.as_of_date)) throw new Error('Your calendar dates could not be confirmed.');
    return { date: row.date, cycle_day: Number.isInteger(row.cycle_day) && row.cycle_day > 0 ? row.cycle_day : null,
      phase: typeof row.phase === 'string' ? row.phase : null, is_projection: row.is_projection, reported_period_start: row.reported_period_start };
  });
  const today = days.find((day: CycleCalendarDay) => day.date === info.as_of_date);
  if (today && ((info.cycle_day !== null && today.cycle_day !== info.cycle_day) || (info.phase !== null && today.phase !== info.phase))) throw new Error('Your current cycle estimate could not be confirmed.');
  return { month: expectedMonth, cycle_info: info, days };
}

export function parseCycleCalendar(value: any): CycleInfo {
  const row = value?.cycle_info;
  if (!row || typeof row !== 'object' || typeof row.user_name !== 'string') throw new Error('Cycle records could not be loaded.');
  const date = (input: unknown) => typeof input === 'string' && !!parseCalendarDate(input) ? input : null;
  if ((row.last_period_start != null && !date(row.last_period_start)) || (row.as_of_date != null && !date(row.as_of_date))) throw new Error('Cycle records could not be loaded.');
  return { user_name: row.user_name, cycle_day: Number.isInteger(row.cycle_day) && row.cycle_day > 0 ? row.cycle_day : null,
    phase: typeof row.phase === 'string' && row.phase.trim() ? row.phase.trim() : null,
    as_of_date: date(row.as_of_date) || undefined, timezone: typeof row.timezone === 'string' ? row.timezone : undefined,
    last_period_start: date(row.last_period_start), last_period_timezone: typeof row.last_period_timezone === 'string' ? row.last_period_timezone : null,
    can_update_period: row.can_update_period === true,
    period_details_available: Object.prototype.hasOwnProperty.call(row, 'last_period_start'),
    cycle_length_days: Number.isInteger(row.cycle_length_days) && row.cycle_length_days > 0 ? row.cycle_length_days : null };
}

async function requestCycle<T extends CycleInfo | CycleCalendarMonth>(signal: AbortSignal, reportedDate?: string, month?: string): Promise<T> {
  const user = getAuth().currentUser;
  const base = process.env.EXPO_PUBLIC_API_URL;
  if (!user || !base) throw new Error('Sign in to view your cycle information.');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  signal.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(cancel, 12000);
  const checkIdentity = () => {
    if (controller.signal.aborted) throw new Error('The request was interrupted. Please try again.');
    if (getAuth().currentUser?.uid !== user.uid) throw new Error('Your account changed.');
  };
  try {
    const token = await cancellableInsightsToken(user, controller.signal);
    checkIdentity();
    const path = month ? `calendar?year=${month.slice(0, 4)}&month=${Number(month.slice(5))}` : reportedDate ? 'period' : 'phase';
    const response = await fetch(`${base}/api/v1/cycle/${path}`, {
      method: reportedDate ? 'PUT' : 'GET', signal: controller.signal,
      headers: { Authorization: `Bearer ${token}`, ...(reportedDate ? { 'Content-Type': 'application/json' } : {}) },
      ...(reportedDate ? { body: JSON.stringify({ last_period_start: reportedDate }) } : {}),
    });
    checkIdentity();
    if (!response.ok) {
      if (reportedDate && [404, 405].includes(response.status)) throw new Error('Updating this information is not available yet.');
      throw new Error(reportedDate ? 'Your period date could not be saved. Please try again.' : 'Your cycle information could not be loaded. Please try again.');
    }
    const raw = await response.json();
    const data = parseCycleCalendar(raw);
    checkIdentity();
    if (reportedDate && data.last_period_start !== reportedDate) throw new Error('The saved date could not be confirmed. Please reopen the calendar to check.');
    return (month ? parseCycleCalendarMonth(raw, month) : data) as T;
  } finally { clearTimeout(timeout); signal.removeEventListener('abort', cancel); }
}

export const loadCycleCalendar = (signal: AbortSignal) => requestCycle<CycleInfo>(signal);
export function loadCycleCalendarMonth(month: string, signal: AbortSignal) {
  if (!/^\d{4}-\d{2}$/.test(month) || !parseCalendarDate(`${month}-01`)) return Promise.reject(new Error('Choose a valid calendar month.'));
  return requestCycle<CycleCalendarMonth>(signal, undefined, month);
}
export function savePeriodStart(day: string, signal: AbortSignal) {
  if (!parseCalendarDate(day)) return Promise.reject(new Error('Choose a valid period start date.'));
  return requestCycle<CycleInfo>(signal, day);
}
