/** The words and dates of the My practice view. Day keys become labels here, when the view draws, never in the log. */
import { dayKey } from '@/core/format/time';
import type { ContinueLine } from '@/platforms/codeforces/practice/continue-line';
import { countTries, dateLabel, noonOf } from '@/platforms/codeforces/practice/mark-words';
import type { ContestItem, OpenItem, PracticeLog, ProblemItem } from '@/platforms/codeforces/practice/practice-log';

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const dayOf = (date: Date): string => dayKey(date.getTime() / 1000);

export function addDays(day: string, days: number): string {
  const date = noonOf(day);
  date.setDate(date.getDate() + days);
  return dayOf(date);
}

export const daysBetween = (earlier: string, later: string): number =>
  Math.round((noonOf(later).getTime() - noonOf(earlier).getTime()) / DAY_MS);

/** The Monday of a day's week. */
export const mondayOf = (day: string): string => addDays(day, -((noonOf(day).getDay() + 6) % 7));

export const weekdayLabel = (day: string, today: string): string =>
  `${WEEKDAYS[noonOf(day).getDay()] ?? ''} ${dateLabel(day, today)}`;

/** The title of a day group and, for the two newest days, the date after it. */
export function dayTitle(day: string, today: string): readonly [title: string, date: string] {
  const full = weekdayLabel(day, today);
  if (day === today) return ['Today', full];
  if (day === addDays(today, -1)) return ['Yesterday', full];
  return [full, ''];
}

/** "today", "yesterday", "Sat 19 Dec" within a week, then "30 Nov". */
export function relativeDay(day: string, today: string): string {
  const ago = daysBetween(day, today);
  if (ago <= 0) return 'today';
  if (ago === 1) return 'yesterday';
  return ago < 7 ? weekdayLabel(day, today) : dateLabel(day, today);
}

/** A planned day: "tomorrow", "Sat 26 Dec", or a day that came: "today", "yesterday". */
export const dayWords = (day: string, today: string): string =>
  day === addDays(today, 1) ? 'tomorrow' : day > today ? `on ${weekdayLabel(day, today)}` : relativeDay(day, today);

/** The idle days between two day groups: "1 to 21 Dec", or "20 Nov to 10 Dec" across months. */
export function idleRange(older: string, newer: string, today: string): string {
  const from = addDays(older, 1);
  const to = addDays(newer, -1);
  const end = dateLabel(to, today);
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${noonOf(from).getDate().toString()} to ${end}`
    : `${dateLabel(from, today)} to ${end}`;
}

const plural = (n: number, one: string, many: string): string => `${n.toString()} ${n === 1 ? one : many}`;
export const countContests = (n: number): string => plural(n, 'contest', 'contests');

/** "18 min", "2 h", "1 h 12 min". */
export function durationLabel(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours.toString()} h` : '', rest || !hours ? `${rest.toString()} min` : '']
    .filter(Boolean)
    .join(' ');
}

function durationWords(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? plural(hours, 'hour', 'hours') : '', rest ? plural(rest, 'minute', 'minutes') : '']
    .filter(Boolean)
    .join(' ');
}

const clock = (unixSeconds: number): string => {
  const date = new Date(unixSeconds * 1000);
  return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
};

/** A contest name without the words every round shares, for lines with little room. */
export function shortContestName(name: string): string {
  return name
    .replace(/^Educational Codeforces Round/i, 'Educational Round')
    .replace(/^Codeforces (?=(?:Beta |Global )?Round\b)/i, '')
    .replace(/\s*\(Rated for [^)]*\)/i, '');
}

export function splitKey(key: string): { contestId: number; index: string } {
  const [, contestId = '0', index = ''] = /^(\d+)(.*)$/.exec(key) ?? [];
  return { contestId: Number(contestId), index };
}

const RUN_WORDS = { official: 'Official', unofficial: 'Unofficial', virtual: 'Virtual', gym: 'Gym' } as const;

/** The name of a contest, or its id until the contest list is in, which may be refused. */
export const contestTitle = ({ contestId, name }: Pick<ContestItem, 'contestId' | 'name'>): string =>
  name ?? `Contest ${contestId.toString()}`;

/** "1 h 27 min left", rounded up, so a run never reads "0 min left" while it still runs. */
function timeLeft({ startAt, durationSeconds }: ContestItem, nowMs: number): string {
  const leftMs = (startAt + (durationSeconds ?? 0)) * 1000 - nowMs;
  return `${durationLabel(Math.max(1, Math.ceil(leftMs / 60_000)) * 60_000)} left`;
}

/** The line under a contest's name: what kind of run it was, then its facts. */
export function runMeta(run: ContestItem, nowMs: number): { live: boolean; kind: string; facts: string[] } {
  const kind = run.kind === 'upsolve' ? 'Upsolve' : RUN_WORDS[run.kind];
  const facts = [run.kind === 'unofficial' && 'out of competition', run.team && 'team'].filter(
    (fact) => fact !== false,
  );
  if (run.phase === 'running') {
    return {
      live: true,
      kind,
      facts: [timeLeft(run, nowMs), ...facts],
    };
  }
  if (run.phase === 'testing')
    return { live: false, kind, facts: [...facts, 'system testing, marks can still change'] };
  const length = run.durationSeconds ? [durationLabel(run.durationSeconds * 1000)] : [];
  return { live: false, kind, facts: [...facts, clock(run.startAt), ...length] };
}

const workWithoutTries = ({ hasNote, timeMs }: Pick<OpenItem, 'hasNote' | 'timeMs'>): string =>
  hasNote && timeMs === null ? 'note only' : 'no submission';

/** The facts of a problem row in the log, oldest question first: how it went, when it was solved, how long it took. */
export function problemFacts(item: ProblemItem, withWork: boolean): string[] {
  const work = item.triesThatDay
    ? item.firstTry
      ? 'first try'
      : countTries(item.triesThatDay)
    : item.state === 'looked'
      ? 'looked at'
      : workWithoutTries(item);
  const later = item.solvedDaysLater ? `solved ${plural(item.solvedDaysLater, 'day', 'days')} later` : '';
  if (!withWork) return [later].filter(Boolean);
  return [work, later, item.timeMs === null ? '' : durationLabel(item.timeMs)].filter(Boolean);
}

/** The facts of a problem left open, the contest's name aside. */
export function openFacts(item: OpenItem, today: string): { work: string; time: string; date: string } {
  const work = item.tries ? countTries(item.tries) : workWithoutTries(item);
  return {
    work,
    time: item.timeMs === null ? '' : durationLabel(item.timeMs),
    date: relativeDay(dayKey(item.lastAt), today),
  };
}

/** "This week: 10 solved, 2 contests", else the date of the last practice. */
export function weekSentence({ week, lastActiveDay }: PracticeLog, today: string): string {
  // A stored log may be from an earlier week, whose sums say nothing about this one.
  const isThisWeek = week.start === mondayOf(today);
  const parts = isThisWeek
    ? [week.solved && `${week.solved.toString()} solved`, week.contests && countContests(week.contests)].filter(Boolean)
    : [];
  if (parts.length) return `This week: ${parts.join(', ')}`;
  return lastActiveDay ? `Last practice: ${weekdayLabel(lastActiveDay, today)}` : '';
}

/** The sentence and the button of the Continue line. */
export function continueWords(line: ContinueLine, today: string, nowMs: number): { sentence: string; button: string } {
  if (line.type === 'running') {
    return {
      sentence: `${shortContestName(contestTitle(line.run))} is running, ${timeLeft(line.run, nowMs)}`,
      button: 'Open contest',
    };
  }
  const next = line.item;
  const button = `${next.tried ? 'Continue' : 'Open'} ${next.key}`;
  const title = `${next.key} ${next.name}`.trim();
  if (line.plannedFor) {
    const day = relativeDay(line.plannedFor, today);
    return { sentence: `You planned ${title} for ${day}`, button };
  }
  if (next.contestName) {
    const { index } = splitKey(next.key);
    return { sentence: `${shortContestName(next.contestName)}: ${index} is your first unsolved problem`, button };
  }
  // A problem of a run that was never tried, while the contest's name is not known yet.
  if (!next.lastAt) return { sentence: `${title} is your first unsolved problem`, button };
  const day = dayKey(next.lastAt);
  const ago = daysBetween(day, today);
  const when = ago <= 0 ? 'today' : ago === 1 ? 'yesterday' : `on ${dateLabel(day, today)}`;
  const work = [next.tries && countTries(next.tries), next.timeMs !== null && durationWords(next.timeMs)].filter(
    Boolean,
  );
  return { sentence: `You left ${title} open ${when}${work.length ? `, after ${work.join(' and ')}` : ''}`, button };
}
