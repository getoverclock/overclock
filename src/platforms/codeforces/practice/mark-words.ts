/** One problem of a contest in words, for My practice and for the Contests page. */
import { dayKey } from '@/core/format/time';

import type { PracticeMark } from './practice-log';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Noon of a local day: adding or subtracting days from it never lands on the wrong date when the clocks change. */
export function noonOf(day: string): Date {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(year, month - 1, date, 12);
}

/** "30 Nov", with the year when it is not this one. */
export function dateLabel(day: string, today: string): string {
  const date = noonOf(day);
  const year = date.getFullYear();
  const short = `${date.getDate().toString()} ${MONTHS[date.getMonth()] ?? ''}`;
  return year === noonOf(today).getFullYear() ? short : `${short} ${year.toString()}`;
}

export const countTries = (n: number): string => `${n.toString()} ${n === 1 ? 'try' : 'tries'}`;

export type MarkFacts = Omit<PracticeMark, 'saved'>;

/** "D. Mirror Paths: tried, not solved, 2 tries". `rating` is what the rating mode allows, already in words. */
export function markLabel(mark: MarkFacts, rating: string, today: string): string {
  const day = mark.solvedAt ? dateLabel(dayKey(mark.solvedAt), today) : '';
  const state = {
    in: 'solved in contest',
    later: `${mark.solvedBeforeRun ? 'solved before this run' : 'solved later'}${day && `, ${day}`}`,
    failed: `tried, not solved, ${countTries(mark.tries)}`,
    untried: 'not tried',
  }[mark.state];
  const title = mark.name ? `${mark.index}. ${mark.name}` : mark.index;
  return [`${title}: ${state}`, rating, mark.hasNote && 'has a note'].filter(Boolean).join(', ');
}
