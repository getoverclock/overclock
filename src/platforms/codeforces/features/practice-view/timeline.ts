/** Which blocks the log column shows for a filter: day groups, week dividers and gap lines, newest first. */
import type { ContestItem, PracticeDay, PracticeLog, ProblemItem } from '@/platforms/codeforces/practice/practice-log';

import { daysBetween, mondayOf } from './labels';

export type Filter = 'all' | 'contests' | 'problems' | 'open';

const STEP_ROWS = 60;
const STEP_DAYS = 14;
const GAP_DAYS = 14;

export interface DayBlock {
  readonly type: 'day';
  readonly day: string;
  readonly items: readonly (ContestItem | ProblemItem)[];
  readonly solved: number;
  readonly open: number;
}

export interface WeekBlock {
  readonly type: 'week';
  readonly monday: string;
  readonly solved: number;
  readonly contests: number;
  /** False while the stored log ends inside this week, so its sums are not known yet. */
  readonly complete: boolean;
}

export interface GapBlock {
  readonly type: 'gap';
  readonly older: string;
  readonly newer: string;
}

export type Block = DayBlock | WeekBlock | GapBlock;

/** The days with a row under `filter`, with sums that count only those rows. */
export function filteredDays(log: PracticeLog, filter: Filter): DayBlock[] {
  return log.days.flatMap((day) => {
    const items = day.items.filter((item) => filter === 'all' || (item.type === 'contest') === (filter === 'contests'));
    return items.length ? [{ type: 'day' as const, day: day.day, items, ...sums(day, filter) }] : [];
  });
}

function sums(day: PracticeDay, filter: Filter): { solved: number; open: number } {
  if (filter === 'all') return { solved: day.solved, open: day.open };
  let solvedInContests = 0;
  let openAlone = 0;
  for (const item of day.items) {
    if (item.type === 'contest') solvedInContests += item.solvedThatDay;
    else if (item.state !== 'solved') openAlone++;
  }
  return filter === 'contests'
    ? { solved: solvedInContests, open: Math.max(0, day.open - openAlone) }
    : { solved: Math.max(0, day.solved - solvedInContests), open: openAlone };
}

/** The oldest day of the next step after `from` days: whole days, up to 60 rows or 14 days, and at least one. */
export function stepEnd(days: readonly DayBlock[], from: number, atLeast = 1): number {
  let rows = 0;
  let to = from;
  while (to < days.length && to - from < STEP_DAYS) {
    rows += days[to]?.items.length ?? 0;
    if (rows > STEP_ROWS && to - from >= atLeast) break;
    to++;
  }
  return to;
}

/** The day groups of `days` down to `lastDay`, with the dividers between them. */
export function timeline(log: PracticeLog, days: readonly DayBlock[], lastDay: string, today: string): Block[] {
  const blocks: Block[] = [];
  const thisWeek = mondayOf(today);
  const weekSums = new Map<string, { solved: number; contests: number }>();
  for (const { day, items, solved } of days) {
    const monday = mondayOf(day);
    const sum = weekSums.get(monday) ?? { solved: 0, contests: 0 };
    sum.solved += solved;
    sum.contests += items.filter((item) => item.type === 'contest' && item.kind !== 'upsolve').length;
    weekSums.set(monday, sum);
  }
  const oldestStored = log.days.at(-1)?.day ?? '';
  // Gaps come from every day with work: a day the filter leaves out was not idle.
  const gaps = log.days.flatMap(({ day }, i) => {
    const newer = log.days[i - 1]?.day;
    return newer && daysBetween(day, newer) >= GAP_DAYS ? [{ type: 'gap' as const, older: day, newer }] : [];
  });

  let previous: string | null = null;
  for (const block of days) {
    if (block.day < lastDay) break;
    const monday = mondayOf(block.day);
    const newer = previous;
    const gap = newer
      ? gaps.findLast((candidate) => candidate.older >= block.day && candidate.newer <= newer)
      : undefined;
    if (gap) blocks.push(gap);
    else if (log.weekDividers && monday !== thisWeek && (!previous || mondayOf(previous) !== monday)) {
      const sum = weekSums.get(monday) ?? { solved: 0, contests: 0 };
      blocks.push({ type: 'week', monday, ...sum, complete: log.complete || mondayOf(oldestStored) !== monday });
    }
    blocks.push(block);
    previous = block.day;
  }
  return blocks;
}
