import { countdownSeconds } from '@/platforms/codeforces/contest-clock';

import { formatDay, readCodeforcesTime } from './codeforces-time';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** Within this time of now a weekday names one day only. */
const WEEKDAY_IS_CLEAR_MS = 6 * DAY_MS;
/** timeanddate.com's number for Moscow, the zone in which Codeforces writes every contest link. */
const MOSCOW_PLACE = '166';
const MOSCOW_OFFSET_MS = 3 * HOUR_MS;
const EDITORIAL_NAME = /^(?:tutorial|editorial|разбор(?: задач)?)$/i;
const ENTRY_LINK = /^(?:https?:\/\/(?:www\.)?codeforces\.com)?\/blog\/entry\/(\d+)\/?(?:[?#].*)?$/;
const CONTEST_IDS_IN_LINK = /\/(?:contests?|contestRegistration)\/([\d,]+)/;

/** The round a post announces. */
export interface PostContest {
  readonly id: string;
  /** Start time in milliseconds. */
  readonly startsAt: number;
  /** End time in milliseconds, when the page shows that the contest is running now. */
  readonly endsAt: number | null;
}

/** The start time in a contest-time link, which holds it in numbers whatever words Codeforces' script writes later. */
export function contestStartOf(link: HTMLAnchorElement): number | null {
  const query = new URL(link.href, 'https://codeforces.com').searchParams;
  if (query.get('p1') !== MOSCOW_PLACE) return null;
  const [year, month, day, hour, minute] = ['year', 'month', 'day', 'hour', 'min'].map((name) =>
    /^\d+$/.test(query.get(name) ?? '') ? Number(query.get(name)) : NaN,
  ) as [number, number, number, number, number];
  const start = Date.UTC(year, month - 1, day, hour, minute);
  return Number.isNaN(start) ? null : start - MOSCOW_OFFSET_MS;
}

const linkedContests = (root: ParentNode): Set<string> =>
  new Set(
    [...root.querySelectorAll('a[href*="/contest"]')].flatMap(
      (link) => CONTEST_IDS_IN_LINK.exec(link.getAttribute('href') ?? '')?.[1]?.split(',') ?? [],
    ),
  );

interface AsideNotice {
  /** Null for a phase the aside names in other words. */
  readonly hasStarted: boolean | null;
  readonly secondsLeft: number | null;
}

/** What the aside says about the contest, in Codeforces' words or ours, or null when it does not name it. */
function asideNotice(id: string, doc: Document): AsideNotice | null {
  const link = doc.querySelector(
    `#sidebar :is(a[href="/contest/${id}"], a[href^="/contest/${id}/"], a[href="/contestRegistration/${id}"])`,
  );
  // The contest of the aside, which holds its link directly or in a line of its row.
  const notice = link?.closest('#sidebar > .sidebox > div > div');
  const phase = notice?.querySelector('.contest-state-phase')?.textContent.trim() ?? '';
  const countdown = notice?.querySelector('.countdown');
  if (!countdown) return null;
  return {
    hasStarted: /^(?:Contest is running|Running)$/.test(phase)
      ? true
      : /^(?:Before contest|Starts in)$/.test(phase)
        ? false
        : null,
    secondsLeft: countdownSeconds(
      countdown.textContent,
      countdown.querySelector('[title]')?.getAttribute('title') ?? null,
    ),
  };
}

/**
 * The contest a post announces, from what the page already holds, or null in any doubt: the post must have been
 * published before the start, all its contest times must name one start, it must link to a contest with that time, and
 * the aside, when it names the contest, must agree with the clock of this computer.
 */
export function readPostContest(topic: Element, now: Date): PostContest | null {
  const body = topic.querySelector(':scope > .content');
  if (!body) return null;
  const times = [...body.querySelectorAll<HTMLAnchorElement>('a.contest-time[contestid]')];
  const starts = new Set(times.map(contestStartOf));
  const [startsAt] = starts;
  if (starts.size !== 1 || startsAt === null || startsAt === undefined) return null;

  const published = readCodeforcesTime(
    topic.querySelector(':scope > .info > .format-humantime')?.getAttribute('title') ?? '',
    topic.ownerDocument,
  );
  if (!published || published.getTime() >= startsAt) return null;

  const linked = linkedContests(topic);
  const id = times.map((time) => time.getAttribute('contestid') ?? '').find((contest) => linked.has(contest));
  if (!id) return null;
  const notice = asideNotice(id, topic.ownerDocument);
  if (notice && notice.hasStarted !== null && notice.hasStarted !== startsAt <= now.getTime()) return null;
  const endsAt = notice?.hasStarted && notice.secondsLeft !== null ? now.getTime() + notice.secondsLeft * 1000 : null;
  return { id, startsAt, endsAt };
}

/** The editorial the author linked by name in the post, or null when there is none or more than one. */
export function readEditorialLink(topic: Element): string | null {
  const own = ENTRY_LINK.exec(topic.querySelector(':scope > .title a')?.getAttribute('href') ?? '')?.[1];
  const entries = new Set(
    [...topic.querySelectorAll(':scope > .content > .ttypography a')]
      .filter((link) => EDITORIAL_NAME.test(link.textContent.trim()))
      .map((link) => ENTRY_LINK.exec(link.getAttribute('href') ?? '')?.[1]),
  );
  const [entry] = entries;
  return entries.size === 1 && entry && entry !== own ? `/blog/entry/${entry}` : null;
}

const pad = (value: number): string => String(value).padStart(2, '0');

/** "16 h", "40 min" or "8 days": rounded down, and to the nearest day from two days on. */
function span(ms: number): string {
  if (ms < HOUR_MS) return `${String(Math.max(1, Math.floor(ms / MINUTE_MS)))} min`;
  if (ms < 2 * DAY_MS) return `${String(Math.floor(ms / HOUR_MS))} h`;
  return `${String(Math.round(ms / DAY_MS))} days`;
}

/**
 * The state in words: "Starts Sun 14:35, in 16 h", "Running, 2 h left", "Started Dec 15". "Started" and never
 * "Finished", because a post does not give the end.
 */
export function contestStateWords(contest: Pick<PostContest, 'startsAt' | 'endsAt'>, now: Date): string {
  const start = new Date(contest.startsAt);
  const until = contest.startsAt - now.getTime();
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][start.getDay()] ?? '';
  const clock = `${pad(start.getHours())}:${pad(start.getMinutes())}`;
  const isNear = Math.abs(until) < WEEKDAY_IS_CLEAR_MS;
  const day = isNear ? `${weekday} ${clock}` : formatDay(start, now);
  if (until > 0) return `Starts ${isNear ? day : `${day}, ${clock}`}, in ${span(until)}`;
  if (contest.endsAt !== null && contest.endsAt > now.getTime()) {
    return `Running, ${span(contest.endsAt - now.getTime())} left`;
  }
  return `Started ${day}`;
}
