import type { ParsedContestName } from '@/platforms/codeforces/contest-name';

/**
 * Where a contest stands for the user, read from the row Codeforces sent. Every phase needs its own words or link in the
 * row; `other` is a row that has none of them, and it is shown in Codeforces' words, never as a guess.
 */
export type ContestPhase =
  | 'waiting'
  | 'open'
  | 'registered'
  | 'closed'
  | 'running'
  | 'testing'
  /** The round is over and the page says what goes on now, such as "open hacking" with a countdown. */
  | 'after'
  | 'finished'
  | 'other';

/** What a row says about its contest, read once and shared by the row, the card and the hero. */
export interface ContestFacts {
  readonly id: number;
  readonly name: ParsedContestName;
  readonly phase: ContestPhase;
  /** The user is registered, also while the contest runs. */
  readonly registered: boolean;
  /** "Tue, Dec 22", with the year when the date is far away. */
  readonly day: string;
  readonly clock: string;
  /** "3h", "2h 15m", "14d". */
  readonly length: string;
  /** Registered people before the start, participants after it: "9,600". */
  readonly people: string;
  readonly peopleHref: string | null;
  readonly writers: readonly HTMLAnchorElement[];
  readonly registerHref: string | null;
  /** The row's own words and links about registration, for the phases `closed` and `other`. */
  readonly ownAction: readonly Node[];
  /** Start and end in milliseconds on this computer's clock; `null` when the row does not tell. */
  readonly startsAt: number | null;
  readonly endsAt: number | null;
  /** When registration opens or closes, on the same clock. */
  readonly opensAt: number | null;
  readonly closesAt: number | null;
  /** What the state cell says besides its links and countdown, in Codeforces' words: "open hacking:". */
  readonly stateWords: string;
  /** When a state after the end is over: the open hacking phase has a countdown. */
  readonly stateEndsAt: number | null;
  /** The link to the standings in Codeforces' words: "Preliminary results", "Final standings". */
  readonly standings: { readonly words: string; readonly href: string } | null;
  readonly virtualHref: string | null;
  /** The site's explanation of extra registration; `null` when the contest has none. */
  readonly extraRegistration: string | null;
}

/** Codeforces writes a length as days:hours:minutes: "02:15" is 135 minutes. `null` for other text. */
export function lengthMinutes(native: string): number | null {
  const parts = native.trim().split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some(Number.isNaN)) return null;
  const [minutes = 0, hours = 0, days = 0] = parts.reverse();
  return (days * 24 + hours) * 60 + minutes;
}

type Unit = readonly [value: number, name: 'd' | 'h' | 'm'];

const inUnits = (units: readonly Unit[]): string =>
  units
    .filter(([value]) => value > 0)
    .map(([value, name]) => `${String(value)}${name}`)
    .join(' ');

/** The one form of a contest's length: "2h 15m", "14d". */
export function lengthWords(minutes: number): string {
  return inUnits([
    [Math.floor(minutes / 1440), 'd'],
    [Math.floor((minutes % 1440) / 60), 'h'],
    [Math.floor(minutes % 60), 'm'],
  ]);
}

/** "02:15" is 2h 15m, "14:00:00" is 14d. Other text stays as it is. */
export function shortLength(native: string): string {
  const minutes = lengthMinutes(native);
  return minutes === null ? native.trim() : lengthWords(minutes);
}

/**
 * The one form of the time left to a contest's start, end or registration, wherever Overclock says it: "2d 22h",
 * "16h 38m", and minutes and seconds in the last hour, "38:46". A person who sees one contest in two places reads the
 * same words in both.
 */
export function timeUntil(milliseconds: number): string {
  const total = Math.max(0, Math.ceil(milliseconds / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days)
    return inUnits([
      [days, 'd'],
      [hours, 'h'],
    ]);
  if (hours)
    return inUnits([
      [hours, 'h'],
      [minutes, 'm'],
    ]);
  return [minutes, total % 60].map((value) => String(value).padStart(2, '0')).join(':');
}

/** "Unrated allowed" in Codeforces' words, or nothing. Its script adds the note after the row is read, so it is no fact. */
export function unratedAllowedNote(contestId: number): string | undefined {
  return document.querySelector(`tr[data-contestid="${String(contestId)}"] .unrated-allowed`)?.textContent.trim();
}
