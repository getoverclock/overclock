/** The UTC day of `date`, `YYYY-MM-DD`. Days compare as text. */
export const utcDay = (date: Date): string => date.toISOString().slice(0, 10);

/** The day `days` after `day`; a negative number goes back. */
export function dayAfter(day: string, days: number): string {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + days);
  return utcDay(date);
}

export const monthOf = (day: string): string => day.slice(0, 7);

/** ISO 8601 week, `YYYY-Www`: a week belongs to the year that holds its Thursday. */
export function weekOf(day: string): string {
  const thursday = new Date(day);
  thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
  const year = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / 604_800_000) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}
