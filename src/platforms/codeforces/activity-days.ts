const DAY_KEY = /"(\d{4}-\d{2}-\d{2})"\s*:\s*\{\s*items\s*:\s*\[\s*(\d+)/g;

/** `2026-12-19` for a local date. */
export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(date.getFullYear())}-${month}-${day}`;
}

/** Date key to activity level 1 to 4, read from the inline script that feeds Codeforces' calendar plugin. */
export function readActivityDays(scriptText: string): Map<string, number> {
  const days = new Map<string, number>();
  for (const [, key = '', level = '0'] of scriptText.matchAll(DAY_KEY)) {
    days.set(key, Math.min(4, Math.max(1, Number(level))));
  }
  return days;
}

/** The default view: the 53 weeks that end with the week of `today`, up to today. */
export function lastYearRange(today: Date): [Date, Date] {
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() - 52 * 7);
  return [from, today];
}

/** The days a choice of the year list shows; '' is its first entry, the last 12 months. */
export function rangeOfYear(year: string, today: Date): [Date, Date] {
  return year ? [new Date(Number(year), 0, 1), new Date(Number(year), 11, 31)] : lastYearRange(today);
}

/** The level of every day from `from` to `to`, both included; 0 is a day without activity. */
export function levelsBetween(days: ReadonlyMap<string, number>, from: Date, to: Date): number[] {
  const levels: number[] = [];
  for (let offset = 0; ; offset++) {
    const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
    if (day > to) return levels;
    levels.push(days.get(dayKey(day)) ?? 0);
  }
}

/** "1 active day", "142 active days". */
export const activeDaysText = (active: number): string =>
  `${active.toLocaleString('en-US')} active ${active === 1 ? 'day' : 'days'}`;
