import { getAuth } from 'firebase/auth';
import type { AssignmentsResponse } from './homeService';
import { parseCalendarDate } from '../utils/calendarDate';

export interface SeverityRecord {
  id?: string;
  date: string;
  concern?: string | null;
  severity?: number | null;
  phase?: string | null;
  wellbeing?: number | null;
  factors_positive?: string[];
  factors_negative?: string[];
}

export interface InsightCycle {
  cycle_info: { cycle_day: number | null; phase: string | null; as_of_date?: string;
    timezone?: string; cycle_length_days?: number | null };
}


export interface InsightsData {
  trends: SeverityRecord[] | null;
  profile: { concerns: string[]; top_concern?: string | null } | null;
  summary: { total_completed: number; current_streak: number; longest_streak: number } | null;
  cycle: InsightCycle | null;
  assignments: AssignmentsResponse | null;
  failedSections: string[];
  asOfDate: string;
  loadedAt: string;
}

const object = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && !!item.trim()).map(item => item.trim()) : undefined;
const count = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
const score = (value: unknown) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 9 ? value as number : null;
const isoDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !!parseCalendarDate(value);

export function parseInsightsSection(key: string, value: unknown): any {
  if (key === 'trends' && Array.isArray(value)) {
    if (value.some(row => !object(row) || !isoDate(row.date))) throw new Error('Invalid check-in dates');
    return value.filter(row => object(row) && isoDate(row.date)).map(row => ({
      id: text(row.id) || undefined, date: row.date, concern: text(row.concern),
      severity: score(row.severity), wellbeing: score(row.wellbeing), phase: text(row.phase),
      factors_positive: strings(row.factors_positive), factors_negative: strings(row.factors_negative),
    }));
  }
  if (!object(value)) throw new Error('Invalid insight records');
  if (key === 'profile' && Array.isArray(value.concerns)) return { concerns: strings(value.concerns) || [], top_concern: text(value.top_concern) };
  if (key === 'summary' && ['total_completed', 'current_streak', 'longest_streak'].every(field => count(value[field]))) return value;
  if (key === 'cycle' && object(value.cycle_info)) {
    const info = value.cycle_info;
    return { cycle_info: { cycle_day: Number.isSafeInteger(info.cycle_day) && info.cycle_day > 0 ? info.cycle_day : null,
      phase: text(info.phase), as_of_date: isoDate(info.as_of_date) ? info.as_of_date : undefined,
      timezone: text(info.timezone) || undefined,
      cycle_length_days: Number.isInteger(info.cycle_length_days) && info.cycle_length_days > 0 ? info.cycle_length_days : null } };
  }
  if (key === 'assignments' && isoDate(value.date) && object(value.assignments) && count(value.total_assignments) && count(value.completed_assignments) && value.completed_assignments <= value.total_assignments) return value;
  throw new Error('Invalid insight records');
}

export function cancellableInsightsToken(user: { getIdToken(): Promise<string> }, signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    if (signal.aborted) { reject(new Error('Cancelled')); return; }
    let settled = false;
    const finish = (error: Error | null, token?: string) => {
      if (settled) return;
      settled = true; clearTimeout(timeout); signal.removeEventListener('abort', cancel);
      if (error) reject(error); else resolve(token!);
    };
    const cancel = () => finish(new Error('Cancelled'));
    const timeout = setTimeout(() => finish(new Error('Sign-in check timed out. Please try again.')), 12000);
    signal.addEventListener('abort', cancel, { once: true });
    try { user.getIdToken().then(token => finish(null, token), error => finish(error)); }
    catch (error) { finish(error instanceof Error ? error : new Error('Sign-in check failed.')); }
  });
}

export async function loadInsightsData(signal: AbortSignal): Promise<InsightsData> {
  const user = getAuth().currentUser;
  const base = process.env.EXPO_PUBLIC_API_URL;
  if (!user || !base) throw new Error('Sign in to load your insights.');
  const token = await cancellableInsightsToken(user, signal);
  const checkIdentity = () => {
    if (signal.aborted) throw new Error('Cancelled');
    if (getAuth().currentUser?.uid !== user.uid) throw new Error('Your account changed.');
  };
  checkIdentity();
  const today = new Date();
  const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const request = async (key: string, path: string) => {
    checkIdentity();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, { once: true });
    const timeout = setTimeout(cancel, 12000);
    try {
      const response = await fetch(`${base}/api/v1${path}`, {
        signal: controller.signal, headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Could not load this section.');
      return parseInsightsSection(key, await response.json());
    } finally { clearTimeout(timeout); signal.removeEventListener('abort', cancel); }
  };
  const paths = {
    // The legacy `weeks` parameter is a record limit, not a calendar duration.
    trends: '/weekly-checkin/trends?weeks=104',
    profile: '/users/profile/me',
    summary: '/insights/summary',
    cycle: '/cycle/phase',
  };
  const entries = Object.entries(paths).map(([key, path]) => [key, request(key, path)] as const);
  const cycleTask = entries.find(([key]) => key === 'cycle')![1];
  // Use the same user-local date as the cycle/Home snapshot when the server
  // exposes it. A dated read never generates a plan or spends a refresh.
  const assignmentTask = cycleTask.catch(() => null).then(async cycle => {
    const date = cycle?.cycle_info.as_of_date || localDate;
    const assignments = await request('assignments', `/new-scheduling/assignments/${date}`);
    if (assignments.date !== date) throw new Error('Plan records do not match the requested date.');
    return assignments;
  });
  const allEntries = [...entries, ['assignments', assignmentTask] as const];
  const results = await Promise.allSettled(allEntries.map(([, task]) => task));
  checkIdentity();
  const data: any = { failedSections: [], loadedAt: new Date().toISOString() };
  results.forEach((result, index) => {
    const key = allEntries[index][0];
    data[key] = result.status === 'fulfilled' ? result.value : null;
    if (result.status === 'rejected') data.failedSections.push(key);
  });
  if (data.failedSections.length === allEntries.length) throw new Error('Could not load insights. Please try again.');
  data.asOfDate = data.assignments?.date || data.cycle?.cycle_info.as_of_date || localDate;
  return data as InsightsData;
}
