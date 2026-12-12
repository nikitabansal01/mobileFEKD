/** Parse stored calendar dates without converting them through UTC. */
export function parseCalendarDate(value: unknown): Date | undefined {
  if (typeof value !== 'string') return undefined;
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!slash && !iso) return undefined;
  const year = Number(slash ? slash[3] : iso![1]);
  const month = Number(slash ? slash[1] : iso![2]);
  const day = Number(slash ? slash[2] : iso![3]);
  const date = new Date(year, month - 1, day);
  // Date constructors normalize impossible dates such as February 30.
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return undefined;
  }
  return date;
}

export function calendarDayTime(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function isCalendarDateWithinBounds(
  date: Date | undefined,
  minimumDate?: Date,
  maximumDate?: Date,
): boolean {
  if (!date || !Number.isFinite(date.getTime())) return false;
  const time = calendarDayTime(date);
  return (!minimumDate || time >= calendarDayTime(minimumDate)) &&
    (!maximumDate || time <= calendarDayTime(maximumDate));
}
