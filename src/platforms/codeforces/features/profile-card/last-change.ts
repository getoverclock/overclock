import { STALE_CHANGE_DAYS } from '@/platforms/codeforces/profile-contract';
import type { GraphContest } from '@/platforms/codeforces/rating-graph/model';

/** The last rating change as a card shows it. */
export interface LastChange {
  /** `+42`, `−17` or `0`. */
  readonly text: string;
  readonly age: string;
  readonly tone: 'up' | 'down' | 'flat' | 'stale';
  /** The full sentence, for the tooltip. */
  readonly title: string;
}

const DAY_MS = 86_400_000;
const DAYS_PER_MONTH = 30.44;
const MINUS = '\u2212';

/** How long ago the last contest was: "today", "3 d ago", "2 w ago", "5 mo ago" or "2 y ago". */
export function ageText(days: number): string {
  if (days < 1) return 'today';
  if (days < 14) return `${String(days)} d ago`;
  if (days < 60) return `${String(Math.floor(days / 7))} w ago`;
  const months = Math.max(2, Math.floor(days / DAYS_PER_MONTH));
  return months < 24 ? `${String(months)} mo ago` : `${String(Math.floor(months / 12))} y ago`;
}

/** From this many days without a rated contest on, the Rating title row of the own profile says how long it was. */
const LONG_BREAK_DAYS = 60;

/** "Last rated contest 34 months ago." after a long break; null for a shorter one and without a rated contest. */
export function longBreakText(contests: readonly GraphContest[], now: Date): string | null {
  const last = contests.findLast((contest) => contest.rated);
  const days = last ? Math.floor((now.getTime() - last.time) / DAY_MS) : 0;
  return days > LONG_BREAK_DAYS
    ? `Last rated contest ${String(Math.max(2, Math.floor(days / DAYS_PER_MONTH)))} months ago.`
    : null;
}

export function lastChange({ change, time, name }: GraphContest, now: Date): LastChange {
  const days = Math.max(0, Math.floor((now.getTime() - time) / DAY_MS));
  const text = `${change > 0 ? '+' : change < 0 ? MINUS : ''}${String(Math.abs(change))}`;
  const date = new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return {
    text,
    age: ageText(days),
    tone: days > STALE_CHANGE_DAYS ? 'stale' : change > 0 ? 'up' : change < 0 ? 'down' : 'flat',
    title: `Last rated contest: ${text} on ${date}, ${name}`,
  };
}
