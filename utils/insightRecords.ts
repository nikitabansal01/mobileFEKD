import type { SeverityRecord } from '../services/personalInsightsService';
import { parseCalendarDate } from './calendarDate';
import { HORMONE_COLORS } from '../constants/Colors';

export const concernKey = (value: string) => value.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
export const UNSPECIFIED_CONCERN = 'Unspecified concern';

export function concernOptions(profile: { top_concern?: string | null; concerns: string[] } | null, records: SeverityRecord[] | null) {
  const labels = new Map<string, string>();
  for (const value of [profile?.top_concern, ...(profile?.concerns || []), ...(records || []).map(row => row.concern || UNSPECIFIED_CONCERN)]) {
    if (typeof value !== 'string') continue;
    const key = concernKey(value);
    if (key && !['none', 'none of the above'].includes(key) && !labels.has(key)) labels.set(key, value.trim());
  }
  return [...labels.values()];
}

export function checkinRecords(records: SeverityRecord[] | null, concern: string, month: string, asOfDate?: string) {
  const seen = new Set<string>();
  return (records || []).filter(record => {
    if (!parseCalendarDate(record.date) || record.date.slice(0, 7) !== month ||
        (asOfDate && record.date > asOfDate) || concernKey(record.concern || UNSPECIFIED_CONCERN) !== concernKey(concern)) return false;
    if (record.id && seen.has(record.id)) return false;
    if (record.id) seen.add(record.id);
    return true;
  }).sort((a, b) => a.date.localeCompare(b.date));
}

export function severityRecords(records: SeverityRecord[] | null, concern: string, month: string, asOfDate?: string) {
  return checkinRecords(records, concern, month, asOfDate).filter(record =>
    Number.isInteger(record.severity) && record.severity! >= 1 && record.severity! <= 9);
}

export function severitySummary(records: SeverityRecord[]) {
  if (records.length === 0) return 'No severity ratings recorded for this concern in this month.';
  const last = records[records.length - 1];
  if (records.length === 1) return `One self-reported rating: ${last.severity}/9. Keep checking in to build your history.`;
  return `${records.length} self-reported ratings. Latest: ${last.severity}/9 on ${last.date}.`;
}

export function availableInsightMonths(records: SeverityRecord[] | null, asOfDate: string) {
  const today = parseCalendarDate(asOfDate) || new Date();
  const months = new Set<string>();
  // Keep empty recent months selectable; absence of a rating is useful context.
  for (let offset = 0; offset < 12; offset++) {
    const date = new Date(today.getFullYear(), today.getMonth() - offset, 1);
    months.add(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
  }
  for (const row of records || []) if (parseCalendarDate(row.date) && row.date <= asOfDate) months.add(row.date.slice(0, 7));
  return [...months].sort().reverse();
}

export interface FactorMention {
  key: string; label: string; helpful: number; difficult: number; checkins: number;
}

export function recordedFactors(records: SeverityRecord[]) {
  const detailsAvailable = records.every(row => Array.isArray(row.factors_positive) && Array.isArray(row.factors_negative));
  const mentions = new Map<string, FactorMention & { recordIds: Set<string> }>();
  for (const row of records) {
    const recordId = row.id || `${row.date}|${concernKey(row.concern || '')}`;
    for (const [field, direction] of [['factors_positive', 'helpful'], ['factors_negative', 'difficult']] as const) {
      const seen = new Set<string>();
      for (const raw of row[field] || []) {
        const key = concernKey(raw);
        if (!key || seen.has(key) || ['none', 'none of the above', 'not sure'].includes(key)) continue;
        seen.add(key);
        const item = mentions.get(key) || { key, label: raw.replace(/_/g, ' ').trim(), helpful: 0, difficult: 0, checkins: 0, recordIds: new Set<string>() };
        item[direction]++;
        item.recordIds.add(recordId);
        item.checkins = item.recordIds.size;
        mentions.set(key, item);
      }
    }
  }
  return { detailsAvailable, mentions: [...mentions.values()].map(({ recordIds, ...item }) => item)
    .sort((a, b) => b.checkins - a.checkins || a.label.localeCompare(b.label)) };
}

export function severityGeometry(records: SeverityRecord[], month: string, width: number, height = 176) {
  const first = parseCalendarDate(`${month}-01`);
  if (!first || !Number.isFinite(width) || width < 100) return [];
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const left = 30, right = 22, top = 12, bottom = 30;
  return records.filter(row => parseCalendarDate(row.date) && row.date.slice(0, 7) === month &&
    Number.isInteger(row.severity) && row.severity! >= 1 && row.severity! <= 9).map(row => ({
      record: row,
      key: row.id || `${row.date}|${row.severity}`,
      x: left + (parseCalendarDate(row.date)!.getDate() - 1) / (days - 1) * (width - left - right),
      y: top + (9 - row.severity!) / 8 * (height - top - bottom),
  }));
}

export function questRecords(stats: Record<string, Record<string, number>> | undefined) {
  return Object.entries(stats || {}).filter(([, value]) =>
    !!value && typeof value === 'object' && Number.isInteger(value.total) && value.total > 0 &&
    Number.isInteger(value.completed) && value.completed >= 0 && value.completed <= value.total
  ).map(([name, value]) => ({
    id: name,
    title: ['lh', 'fsh'].includes(name.toLowerCase()) ? name.toUpperCase() : name.charAt(0).toUpperCase() + name.slice(1),
    progress: value.completed,
    total: value.total,
    description: value.completed === value.total ? 'All assigned actions complete' : `${value.total - value.completed} action${value.total - value.completed === 1 ? '' : 's'} left in this plan`,
    color: '#404040', progessColor: HORMONE_COLORS[name.toLowerCase()] || '#C17EC9',
    bgColor: HORMONE_COLORS[name.toLowerCase()] || '#C17EC9',
  }));
}
