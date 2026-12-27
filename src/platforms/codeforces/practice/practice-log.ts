import { dayKey } from '@/core/format/time';

import type { ContestInfo, ContestInfoById, ContestProblems, ProblemsetProblem } from '../api/queries';
import {
  isGymContest,
  OUTSIDE_CONTEST_SECONDS,
  type ParticipantTypeCode,
  type SubmissionLogEntry,
  type SubmissionSummary,
} from '../submission-summary';

/**
 * How a problem stands in a contest row. `in`: solved during the run. `later`: solved outside it, before or after.
 * `failed`: a judged submission and no solve. `untried`: no judged submission; one in testing or with a compilation
 * error does not count as a try.
 */
export type MarkState = 'in' | 'later' | 'failed' | 'untried';
export type RunKind = 'official' | 'unofficial' | 'virtual' | 'gym' | 'upsolve';

export interface PracticeMark {
  /** Problem key, for example `2190D`. */
  readonly key: string;
  readonly index: string;
  readonly name: string;
  readonly state: MarkState;
  /** For the wording of `later`: solved before this run started. Always false on an upsolve row. */
  readonly solvedBeforeRun: boolean;
  /** Judged submissions, those on the twin problem of a split round included. */
  readonly tries: number;
  /** Unix time of the first accepted submission, or 0. */
  readonly solvedAt: number;
  /** 0 when unknown. */
  readonly rating: number;
  readonly hasNote: boolean;
  /** `null` when the browser does not know. */
  readonly saved: boolean | null;
}

export interface ContestItem {
  readonly type: 'contest';
  /** `${contestId}:${kind}:${startAt}`, or `${contestId}:upsolve:${day}`. */
  readonly id: string;
  readonly contestId: number;
  /** `null` until contest metadata is in. */
  readonly name: string | null;
  readonly kind: RunKind;
  readonly team: boolean;
  /** Unix time of the run's start. On an upsolve row the contest's start, or 0 until contest metadata is in. */
  readonly startAt: number;
  readonly durationSeconds: number | null;
  readonly phase: 'running' | 'testing' | 'finished';
  /** In contest order. An upsolve row holds only the problems with a practice submission that day. */
  readonly marks: readonly PracticeMark[];
  /** False on a run row while the contest's problem list may miss problems. Always true on an upsolve row. */
  readonly listComplete: boolean;
  /** Solved problems of a run row, whenever they were solved. 0 on an upsolve row. */
  readonly solvedNow: number;
  /** Problems first accepted by a submission of this row. */
  readonly solvedThatDay: number;
  /** Unix time of the row's last submission. */
  readonly lastAt: number;
}

export interface ProblemItem {
  readonly type: 'problem';
  /** `${key}:${day}`. */
  readonly id: string;
  readonly key: string;
  readonly contestId: number;
  readonly index: string;
  readonly name: string;
  /** Where the problem stands now. `none`: left open without a judged submission. `looked`: not even left open. */
  readonly state: 'solved' | 'open' | 'none' | 'looked';
  /** Judged submissions of that day. */
  readonly triesThatDay: number;
  readonly firstTry: boolean;
  /** Days from this row's day to the solve; 0 when solved that day, before it, or not at all. */
  readonly solvedDaysLater: number;
  /** Practice timer total, only on the newest row of the problem; `null` when it is short or began after the first try. */
  readonly timeMs: number | null;
  readonly hasNote: boolean;
  readonly saved: boolean | null;
  readonly rating: number;
  readonly tags: readonly string[];
  readonly lastAt: number;
}

export interface PracticeDay {
  /** Local day as `YYYY-MM-DD`. */
  readonly day: string;
  /** Newest first. */
  readonly items: readonly (ContestItem | ProblemItem)[];
  readonly solved: number;
  /** Problems tried or worked on that day and still not solved, those of a running contest left out. */
  readonly open: number;
}

export interface OpenItem {
  readonly key: string;
  readonly name: string;
  readonly state: 'open' | 'none';
  /** Set when the user ran the problem's contest and its name is known. */
  readonly contestName: string | null;
  readonly tries: number;
  readonly timeMs: number | null;
  readonly lastAt: number;
  readonly rating: number;
  readonly tags: readonly string[];
  readonly hasNote: boolean;
  readonly saved: boolean | null;
}

export interface NextItem {
  readonly key: string;
  readonly name: string;
  /** Set when the problem comes from a run. */
  readonly contestName: string | null;
  readonly tried: boolean;
  readonly tries: number;
  readonly timeMs: number | null;
  /** Unix time of the last work on it; 0 for a problem of a run that was never tried. */
  readonly lastAt: number;
}

export interface StripDay {
  readonly day: string;
  /** Any submission, note or timer. A day with only compilation errors is active and has no day group. */
  readonly active: boolean;
  /** A run started that day. */
  readonly run: boolean;
}

/**
 * The user's own training, as the My practice view draws it. Ratings and tags are raw: the view applies the display
 * settings. Days are keys, never labels, so a stored log still reads right on a later day.
 */
export interface PracticeLog {
  /** False for a stored snapshot. */
  readonly complete: boolean;
  /** Newest first, only days with work. A snapshot holds the first draw only. */
  readonly days: readonly PracticeDay[];
  /** Day groups in the first draw. */
  readonly firstDraw: number;
  /** Newest first, without the problems of a contest that runs now. A snapshot holds the 5 newest. */
  readonly open: readonly OpenItem[];
  /** Open items active in the last 30 days. */
  readonly openRecent: number;
  readonly next: NextItem | null;
  /** The 28 local days that end today, oldest first. */
  readonly strip: readonly StripDay[];
  /** The current week; `start` is its Monday. */
  readonly week: { readonly start: string; readonly solved: number; readonly contests: number };
  readonly weekDividers: boolean;
  readonly lastActiveDay: string | null;
  readonly notes: { readonly total: number; readonly notReviewed: number };
  readonly anySaved: boolean;
}

/** A note without its text, which never enters the log. */
export interface PracticeNote {
  readonly key: string;
  /** The problem's title as its page wrote it, for example `A. Watermelon`. */
  readonly name: string;
  readonly savedAtMs: number;
}

/** The fields of a stored practice timer the log reads, in milliseconds. `spent` leaves out hidden and idle time. */
export interface PracticeTimer {
  readonly spent: number;
  readonly done?: boolean;
  readonly solvedIn?: number;
  readonly startedAt?: number;
}

export interface PracticeInput {
  /** `null` when signed out or not loaded: the log then holds notes and timers only. */
  readonly summary: SubmissionSummary | null;
  readonly contests: ContestInfoById | null;
  /** When `contests` was read from Codeforces, in milliseconds. */
  readonly contestsReadAtMs?: number | undefined;
  /** The public gyms. */
  readonly gyms?: ContestInfoById | undefined;
  readonly problemset: readonly ProblemsetProblem[] | null;
  readonly contestProblems: ReadonlyMap<number, ContestProblems>;
  readonly notes: readonly PracticeNote[];
  readonly notesNotReviewed: number;
  readonly timers: ReadonlyMap<string, PracticeTimer>;
  /** Problems planned for another day, with the time of the plan in milliseconds. */
  readonly retries?: ReadonlyMap<string, number> | undefined;
  readonly saved: ReadonlyMap<string, boolean>;
  readonly nowMs: number;
}

const DAY_SECONDS = 86_400;
const VIRTUAL_START_SPREAD_SECONDS = 60;
/** With less counted time than this a page was only opened: it makes no row, and no row names its time. */
const LOOKED_AT_MS = 5 * 60_000;
/** The timer starts when a problem page opens, so it counts reading too. From here on the time alone is work. */
const WORKED_ON_MS = 20 * 60_000;
/** Until contest metadata is in, a run that started within this time may still go on. */
const UNKNOWN_DURATION_SECONDS = 5 * 3600;
const TESTING_ANSWER_MAX_AGE_MS = 10 * 60_000;
const NEXT_RUN_MAX_AGE_SECONDS = 14 * DAY_SECONDS;
const OPEN_RECENT_SECONDS = 30 * DAY_SECONDS;
const STRIP_DAYS = 28;
const DIVIDER_WEEKS = 8;
const FIRST_DRAW_ROWS = 60;
const FIRST_DRAW_DAYS = 14;
const FIRST_DRAW_MIN_DAYS = 2;
const SNAPSHOT_OPEN_ITEMS = 5;

interface Entry {
  readonly contestId: number;
  readonly index: string;
  readonly key: string;
  readonly at: number;
  readonly runStart: number;
  readonly outsideContest: boolean;
  readonly type: ParticipantTypeCode;
  readonly accepted: boolean;
  readonly judged: boolean;
  readonly team: boolean;
}

interface Run {
  readonly kind: Exclude<RunKind, 'upsolve'>;
  readonly startAt: number;
  readonly entries: Entry[];
}

interface ProblemFacts {
  readonly key: string;
  readonly contestId: number;
  readonly index: string;
  readonly name: string;
  readonly rating: number;
  readonly tags: readonly string[];
}

/** What the user did on a problem, twins of a split round taken together. */
interface Standing {
  judged: number;
  /** Unix time of the first judged submission; 0 for none. */
  firstTryAt: number;
  firstAccepted: Entry | null;
  /** Judged submissions up to the first accepted one, that one included. */
  triesToSolve: number;
  newest: Entry | null;
}

const NO_STANDING: Standing = { judged: 0, firstTryAt: 0, firstAccepted: null, triesToSolve: 0, newest: null };

const indexOrder = new Intl.Collator('en', { numeric: true });

function toEntry(entry: SubmissionLogEntry): Entry {
  const [contestId, index, verdict, at, relativeTime, type, , , team] = entry;
  return {
    contestId,
    index,
    key: `${contestId.toString()}${index}`,
    at,
    runStart: at - relativeTime,
    outsideContest: relativeTime === OUTSIDE_CONTEST_SECONDS,
    type,
    accepted: verdict === 'OK',
    judged: verdict !== 'TESTING' && verdict !== 'COMPILATION_ERROR',
    team: team === 1,
  };
}

function groupBy<T, K>(values: Iterable<T>, keyOf: (value: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const value of values) {
    const key = keyOf(value);
    const group = groups.get(key);
    if (group) group.push(value);
    else groups.set(key, [value]);
  }
  return groups;
}

function shiftDay(day: string, days: number): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return dayKey(new Date(year, month - 1, date + days).getTime() / 1000);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / (DAY_SECONDS * 1000));
}

function mondayOf(day: string): string {
  return shiftDay(day, -((new Date(day).getUTCDay() + 6) % 7));
}

function isRunEntry(entry: Entry): boolean {
  if (entry.outsideContest || entry.type === 'P') return false;
  return entry.type !== 'M' || isGymContest(entry.contestId);
}

/** Runs whose starts lie within a minute of the first one's start are one run. */
function runsByStart(kind: Run['kind'], entries: readonly Entry[]): Run[] {
  const runs: Run[] = [];
  for (const entry of entries.toSorted((a, b) => a.runStart - b.runStart)) {
    const run = runs.at(-1);
    if (run && entry.runStart - run.startAt <= VIRTUAL_START_SPREAD_SECONDS) run.entries.push(entry);
    else runs.push({ kind, startAt: entry.runStart, entries: [entry] });
  }
  return runs;
}

function runsOfContest(contestId: number, entries: readonly Entry[]): Run[] {
  const runEntries = entries.filter(isRunEntry);
  if (isGymContest(contestId)) return runsByStart('gym', runEntries);
  const single = (kind: Run['kind'], type: ParticipantTypeCode): Run[] => {
    const own = runEntries.filter((entry) => entry.type === type);
    return own.length > 0 ? [{ kind, startAt: Math.min(...own.map((entry) => entry.runStart)), entries: own }] : [];
  };
  return [
    ...single('official', 'C'),
    ...single('unofficial', 'O'),
    ...runsByStart(
      'virtual',
      runEntries.filter((entry) => entry.type === 'V'),
    ),
  ];
}

/** Names, ratings and problem lists of the contests the log mentions. */
class Catalog {
  private readonly problemsetOf: ReadonlyMap<number, ProblemsetProblem[]>;
  private readonly submittedOf: ReadonlyMap<number, SubmissionSummary['problems']>;
  private readonly contestsAtStart = new Map<number, number>();
  private readonly lists = new Map<number, ReadonlyMap<string, ProblemFacts>>();

  constructor(
    private readonly input: PracticeInput,
    contestIds: ReadonlySet<number>,
  ) {
    const mentioned = (input.problemset ?? []).filter((problem) => contestIds.has(problem.contestId));
    this.problemsetOf = groupBy(mentioned, (problem) => problem.contestId);
    this.submittedOf = groupBy(input.summary?.problems ?? [], (problem) => problem.contestId ?? 0);
    for (const [, start] of Object.values(input.contests ?? {})) {
      this.contestsAtStart.set(start, (this.contestsAtStart.get(start) ?? 0) + 1);
    }
  }

  infoOf(contestId: number): ContestInfo | undefined {
    return this.input.contests?.[contestId] ?? this.input.gyms?.[contestId];
  }

  nameOf(contestId: number): string | null {
    const name = this.infoOf(contestId)?.[2] ?? this.input.contestProblems.get(contestId)?.name;
    return name === undefined || name === '' ? null : name;
  }

  startOf(contestId: number): number {
    return this.infoOf(contestId)?.[1] ?? 0;
  }

  durationOf(contestId: number): number | null {
    const seconds = this.infoOf(contestId)?.[0] ?? 0;
    return seconds > 0 ? seconds : null;
  }

  /** The known problems of a contest by index, in contest order. */
  problemsOf(contestId: number): ReadonlyMap<string, ProblemFacts> {
    const known = this.lists.get(contestId);
    if (known) return known;
    const list = this.input.contestProblems.get(contestId);
    const exact = list?.problems ?? [];
    const listed = new Map((this.problemsetOf.get(contestId) ?? []).map((problem) => [problem.index, problem]));
    const submitted = new Map((this.submittedOf.get(contestId) ?? []).map((problem) => [problem.index, problem]));
    const exactOf = new Map(exact.map((problem) => [problem.index, problem]));
    const ordered = list?.isWhole ? [...exactOf.keys()] : [];
    const others = [...new Set([...listed.keys(), ...submitted.keys(), ...exactOf.keys()])].filter(
      (index) => !ordered.includes(index),
    );
    const problems = new Map<string, ProblemFacts>();
    for (const index of [...ordered, ...others.toSorted((a, b) => indexOrder.compare(a, b))]) {
      // The problemset comes first: it is read again every 12 hours, while a finished contest's list is kept 90 days
      // and may be older than the problems' ratings.
      const sources = [listed.get(index), exactOf.get(index), submitted.get(index)];
      problems.set(index, {
        key: `${contestId.toString()}${index}`,
        contestId,
        index,
        // A page can be in Russian, so its names come last: twins are found by the name the API gives.
        name: [listed, submitted, exactOf].map((list) => list.get(index)?.name).find(Boolean) ?? '',
        rating: sources.find((source) => source?.rating)?.rating ?? 0,
        tags: sources.find((source) => source?.tags.length)?.tags ?? [],
      });
    }
    this.lists.set(contestId, problems);
    return problems;
  }

  /**
   * True when no problem of the contest can be missing. The problemset may list a problem that two parallel rounds
   * share under one of them only, so the list of such a round is sure only from its own page.
   */
  isListComplete(contestId: number): boolean {
    if (this.input.contestProblems.get(contestId)?.isWhole) return true;
    const start = this.input.contests?.[contestId]?.[1];
    const listed = this.problemsetOf.get(contestId);
    if (!start || !listed || this.contestsAtStart.get(start) !== 1) return false;
    return this.problemsOf(contestId).size === listed.length;
  }
}

/**
 * Gives twins one name: problems of different contests that start in the same second and have equal names. Codeforces
 * reuses a name in parallel rounds only for the same problem.
 */
function twinIdsOf(contestIds: Iterable<number>, catalog: Catalog): ReadonlyMap<string, string> {
  const twinIds = new Map<string, string>();
  for (const contestId of contestIds) {
    const start = catalog.startOf(contestId);
    const namesHere = new Set<string>();
    for (const { key, name } of catalog.problemsOf(contestId).values()) {
      const isShareable = start > 0 && name !== '' && !namesHere.has(name);
      twinIds.set(key, isShareable ? `${start.toString()}|${name}` : key);
      namesHere.add(name);
    }
  }
  return twinIds;
}

function parseProblemKey(key: string): { contestId: number; index: string } | null {
  const match = /^(\d+)([A-Z]\w*)$/i.exec(key);
  return match ? { contestId: Number(match[1]), index: match[2] ?? '' } : null;
}

/** A problem without a judged submission that was looked at, noted or planned. */
interface LocalTrace {
  readonly key: string;
  readonly contestId: number;
  readonly index: string;
  readonly noteTitle: string;
  readonly at: number;
  /** The timer made it, not a note or a plan. */
  readonly timed: boolean;
}

type LocalWork = Pick<PracticeInput, 'notes' | 'timers' | 'retries'>;

/** The problems a log may hold without any submission of the user. */
export const localKeys = ({ notes, timers, retries }: LocalWork): string[] => [
  ...new Set([
    ...[...timers].flatMap(([key, timer]) => (workMs(timer) >= LOOKED_AT_MS ? [key] : [])),
    ...notes.map((note) => note.key),
    ...(retries?.keys() ?? []),
  ]),
];

function localTraces(input: LocalWork, judgedKeys: ReadonlySet<string>): LocalTrace[] {
  const notes = new Map(input.notes.map((note) => [note.key, note]));
  return localKeys(input).flatMap((key) => {
    const problem = parseProblemKey(key);
    if (!problem || judgedKeys.has(key)) return [];
    const note = notes.get(key);
    const timer = input.timers.get(key);
    const timed = workMs(timer) >= LOOKED_AT_MS;
    const atMs = (timed ? timer?.startedAt : undefined) ?? note?.savedAtMs ?? input.retries?.get(key);
    return atMs ? [{ key, ...problem, noteTitle: note?.name ?? '', at: Math.floor(atMs / 1000), timed }] : [];
  });
}

const workMs = (timer: PracticeTimer | undefined): number =>
  (timer?.done && timer.solvedIn ? timer.solvedIn : timer?.spent) ?? 0;

/**
 * The one rule for a problem left open: not solved, and tried, noted, planned or worked on for a while. A shorter look
 * is not work left undone.
 */
const isLeftOpen = (
  { judged, firstAccepted }: Standing,
  { timer, hasNote, hasRetry }: { timer: PracticeTimer | undefined; hasNote: boolean; hasRetry: boolean },
): boolean => !firstAccepted && (judged > 0 || hasNote || hasRetry || workMs(timer) >= WORKED_ON_MS);

/** The time a row may name. A clock that did not run before the first try has not counted all of the work. */
function shownMs(timer: PracticeTimer | undefined, { firstTryAt }: Standing): number | null {
  const total = workMs(timer);
  if (total < LOOKED_AT_MS) return null;
  const startedAt = timer?.startedAt ?? Infinity;
  return firstTryAt === 0 || startedAt < firstTryAt * 1000 ? total : null;
}

function firstDrawOf(days: readonly PracticeDay[]): number {
  let rows = 0;
  let count = 0;
  for (const { items } of days) {
    rows += items.length;
    if (count >= FIRST_DRAW_MIN_DAYS && (rows > FIRST_DRAW_ROWS || count >= FIRST_DRAW_DAYS)) break;
    count++;
  }
  return count;
}

const isUnsolved = (mark: PracticeMark): boolean => mark.state === 'failed' || mark.state === 'untried';

/** The run rows of a log, upsolve rows left out. */
export function runsOfLog(log: Pick<PracticeLog, 'days'>): ContestItem[] {
  return log.days
    .flatMap(({ items }) => items)
    .filter((item): item is ContestItem => item.type === 'contest' && item.kind !== 'upsolve');
}

/** The runs the Continue line may name, newest first. */
function finishedRecentRuns(log: Pick<PracticeLog, 'days'>, nowSeconds: number): ContestItem[] {
  return runsOfLog(log)
    .filter(
      (run) => run.kind !== 'gym' && run.phase === 'finished' && run.startAt >= nowSeconds - NEXT_RUN_MAX_AGE_SECONDS,
    )
    .toSorted((a, b) => b.startAt - a.startAt);
}

/**
 * The first unsolved problem of a run. In a list that may miss problems it counts only while no letter before it is
 * missing, so a harder problem is never named in place of one that Overclock does not know.
 */
function firstUnsolved({ marks, listComplete }: ContestItem): PracticeMark | undefined {
  if (listComplete) return marks.find(isUnsolved);
  let nextLetter = 65;
  for (const mark of marks) {
    const letter = mark.index.charCodeAt(0);
    if (letter > nextLetter) return undefined;
    if (isUnsolved(mark)) return mark;
    nextLetter = letter + 1;
  }
  return undefined;
}

/** A problem left open as the Continue line names it. */
export function nextItemOf({ key, name, tries, timeMs, lastAt }: OpenItem, contestName: string | null): NextItem {
  return { key, name, contestName, tried: tries > 0, tries, timeMs, lastAt };
}

/**
 * What the user could go on with, best first: the first unsolved problem of each recent run where that one is left
 * open, then the other problems left open, newest first. Those with a submission go before those without.
 */
export function nextCandidates(log: Pick<PracticeLog, 'days' | 'open'>, nowMs: number): NextItem[] {
  const openOf = new Map(log.open.map((item) => [item.key, item]));
  const ofRuns = finishedRecentRuns(log, nowMs / 1000).flatMap((run) => {
    const mark = firstUnsolved(run);
    const item = mark && openOf.get(mark.key);
    return item ? [nextItemOf(item, run.name)] : [];
  });
  const all = [...ofRuns, ...log.open.map((item) => nextItemOf(item, null))];
  return [...all.filter((item) => item.tried), ...all.filter((item) => !item.tried)];
}

/** Reduces the user's submissions, notes and timers to the log of their practice. */
export function buildPracticeLog(input: PracticeInput): PracticeLog {
  const now = input.nowMs / 1000;
  const today = dayKey(now);
  const { summary, timers, retries, saved } = input;

  const entries = [...(summary?.log ?? []), ...(summary?.gymLog ?? [])].map(toEntry).toSorted((a, b) => a.at - b.at);
  const entriesOf = groupBy(entries, (entry) => entry.contestId);
  const allTraces = localTraces(input, new Set(entries.filter((entry) => entry.judged).map((entry) => entry.key)));
  const contestIds = new Set([...entriesOf.keys(), ...allTraces.map((trace) => trace.contestId)]);
  const catalog = new Catalog(input, contestIds);
  const twinIds = twinIdsOf(contestIds, catalog);
  const twinIdOf = (key: string): string => twinIds.get(key) ?? key;
  const noteKeys = new Set(input.notes.map((note) => note.key));

  const standings = new Map<string, Standing>();
  for (const entry of entries) {
    const id = twinIdOf(entry.key);
    let standing = standings.get(id);
    if (!standing) standings.set(id, (standing = { ...NO_STANDING }));
    standing.newest = entry;
    if (entry.judged && ++standing.judged === 1) standing.firstTryAt = entry.at;
    if (entry.accepted && !standing.firstAccepted) {
      standing.firstAccepted = entry;
      standing.triesToSolve = standing.judged;
    }
  }
  const standingOf = (key: string): Standing => standings.get(twinIdOf(key)) ?? NO_STANDING;
  const isLeftOpenKey = (key: string): boolean =>
    isLeftOpen(standingOf(key), {
      timer: timers.get(key),
      hasNote: noteKeys.has(key),
      hasRetry: retries?.has(key) ?? false,
    });
  // A note or a plan on a problem that was tried under the key of its twin is no work of its own.
  const traces = allTraces.filter((trace) => trace.timed || standingOf(trace.key).judged === 0);
  const isFirstAccept = (entry: Entry): boolean => standingOf(entry.key).firstAccepted === entry;
  const factsOf = (contestId: number, index: string): ProblemFacts =>
    catalog.problemsOf(contestId).get(index) ?? {
      key: `${contestId.toString()}${index}`,
      contestId,
      index,
      name: '',
      rating: 0,
      tags: [],
    };
  const localFacts = (key: string) => ({ hasNote: noteKeys.has(key), saved: saved.get(key) ?? null });

  const itemsOfDay = new Map<string, (ContestItem | ProblemItem)[]>();
  const solvedOnDay = new Map<string, number>();
  const addItem = (day: string, item: ContestItem | ProblemItem, solved: number): void => {
    const items = itemsOfDay.get(day);
    if (items) items.push(item);
    else itemsOfDay.set(day, [item]);
    solvedOnDay.set(day, (solvedOnDay.get(day) ?? 0) + solved);
  };

  const markOf = ({ key, index, name, rating }: ProblemFacts, run: Run | null): PracticeMark => {
    const { judged, firstAccepted } = standingOf(key);
    const inRun = run?.entries.some((entry) => entry.accepted && entry.key === key) ?? false;
    const solvedAt = firstAccepted?.at ?? 0;
    return {
      key,
      index,
      name,
      state: inRun ? 'in' : solvedAt ? 'later' : judged > 0 ? 'failed' : 'untried',
      solvedBeforeRun: run !== null && !inRun && solvedAt > 0 && solvedAt < run.startAt,
      tries: judged,
      solvedAt,
      rating,
      ...localFacts(key),
    };
  };

  const phaseOf = (contestId: number, run: Run): ContestItem['phase'] => {
    const duration = catalog.durationOf(contestId);
    if (duration !== null && run.startAt + duration > now) return 'running';
    const isRecentAnswer = input.nowMs - (input.contestsReadAtMs ?? 0) < TESTING_ANSWER_MAX_AGE_MS;
    const isInTesting = input.contests?.[contestId]?.[3] === 0;
    const isInContest = run.kind === 'official' || run.kind === 'unofficial';
    return isInContest && isInTesting && isRecentAnswer ? 'testing' : 'finished';
  };

  const runningContests = new Set(
    [...contestIds].filter((contestId) => {
      const start = catalog.startOf(contestId);
      return start > 0 && start <= now && start + (catalog.durationOf(contestId) ?? 0) > now;
    }),
  );
  const ranContests = new Set<number>();
  const runDays = new Set<string>();
  const loneEntries: Entry[] = [];

  for (const [contestId, contestEntries] of entriesOf) {
    const runs = runsOfContest(contestId, contestEntries);
    if (runs.length > 0) ranContests.add(contestId);
    const duration = catalog.durationOf(contestId) ?? UNKNOWN_DURATION_SECONDS;
    if (runs.some((run) => run.startAt + duration > now)) runningContests.add(contestId);
    for (const run of runs) {
      const day = dayKey(run.startAt);
      const marks = [...catalog.problemsOf(contestId).values()].map((problem) => markOf(problem, run));
      const solved = run.entries.filter(isFirstAccept).length;
      runDays.add(day);
      addItem(
        day,
        {
          type: 'contest',
          id: `${contestId.toString()}:${run.kind}:${run.startAt.toString()}`,
          contestId,
          name: catalog.nameOf(contestId),
          kind: run.kind,
          team: run.entries.some((entry) => entry.team),
          startAt: run.startAt,
          durationSeconds: catalog.durationOf(contestId),
          phase: phaseOf(contestId, run),
          marks,
          listComplete: catalog.isListComplete(contestId),
          solvedNow: marks.filter((mark) => !isUnsolved(mark)).length,
          solvedThatDay: solved,
          lastAt: Math.max(...run.entries.map((entry) => entry.at)),
        },
        solved,
      );
    }

    const firstRunStart = Math.min(...runs.map((run) => run.startAt));
    const practice = contestEntries.filter((entry) => !isRunEntry(entry));
    loneEntries.push(...practice.filter((entry) => entry.at <= firstRunStart));
    const upsolves = practice.filter((entry) => entry.at > firstRunStart);
    for (const [day, session] of groupBy(upsolves, (entry) => dayKey(entry.at))) {
      const touched = new Set(session.map((entry) => entry.index));
      const problems = [...catalog.problemsOf(contestId).values()].filter((problem) => touched.has(problem.index));
      const solved = session.filter(isFirstAccept).length;
      addItem(
        day,
        {
          type: 'contest',
          id: `${contestId.toString()}:upsolve:${day}`,
          contestId,
          name: catalog.nameOf(contestId),
          kind: 'upsolve',
          team: session.some((entry) => entry.team),
          startAt: catalog.startOf(contestId),
          durationSeconds: catalog.durationOf(contestId),
          phase: 'finished',
          marks: problems.map((problem) => markOf(problem, null)),
          listComplete: true,
          solvedNow: 0,
          solvedThatDay: solved,
          lastAt: Math.max(...session.map((entry) => entry.at)),
        },
        solved,
      );
    }
  }

  const loneRows = [...groupBy(loneEntries, (entry) => `${entry.key}:${dayKey(entry.at)}`).values()].flatMap((all) => {
    const judged = all.filter((entry) => entry.judged);
    const [first] = judged;
    const last = judged.at(-1);
    return first && last ? [{ problem: first, day: dayKey(first.at), judged, lastAt: last.at, noteTitle: '' }] : [];
  });
  const traceRows = traces.map((trace) => ({
    problem: trace,
    day: dayKey(trace.at),
    judged: [] as Entry[],
    lastAt: trace.at,
    noteTitle: trace.noteTitle,
  }));
  const problemRows = [...loneRows, ...traceRows];
  const newestRowDay = new Map<string, string>();
  for (const { problem, day } of problemRows) {
    if (day > (newestRowDay.get(problem.key) ?? '')) newestRowDay.set(problem.key, day);
  }
  const titleOf = (facts: ProblemFacts, noteTitle: string): string =>
    facts.name || noteTitle.replace(/^\w+\.\s+/, '') || facts.key;

  for (const { problem, day, judged, lastAt, noteTitle } of problemRows) {
    const facts = factsOf(problem.contestId, problem.index);
    const standing = standingOf(problem.key);
    const solvedHere = judged.some(isFirstAccept);
    const solvedDay = standing.firstAccepted ? dayKey(standing.firstAccepted.at) : '';
    addItem(
      day,
      {
        type: 'problem',
        id: `${problem.key}:${day}`,
        key: problem.key,
        contestId: problem.contestId,
        index: problem.index,
        name: titleOf(facts, noteTitle),
        state: standing.firstAccepted
          ? 'solved'
          : standing.judged > 0
            ? 'open'
            : isLeftOpenKey(problem.key)
              ? 'none'
              : 'looked',
        triesThatDay: judged.length,
        firstTry: solvedHere && judged.length === 1 && standing.triesToSolve === 1,
        solvedDaysLater: judged.length > 0 && solvedDay > day ? daysBetween(day, solvedDay) : 0,
        timeMs: newestRowDay.get(problem.key) === day ? shownMs(timers.get(problem.key), standing) : null,
        ...localFacts(problem.key),
        rating: facts.rating,
        tags: facts.tags,
        lastAt,
      },
      solvedHere ? 1 : 0,
    );
  }

  // What a running contest leaves unsolved is not left open before it ends, also under the key of its twin.
  const runningTwins = new Set(
    [...runningContests].flatMap((id) => [...catalog.problemsOf(id).values()].map(({ key }) => twinIdOf(key))),
  );

  const days = [...itemsOfDay]
    .map(([day, items]): PracticeDay => {
      const openHere = items
        .flatMap((item) => (item.type === 'contest' ? item.marks.map((mark) => mark.key) : [item.key]))
        .filter(isLeftOpenKey)
        .map(twinIdOf);
      return {
        day,
        items: items.toSorted((a, b) => b.lastAt - a.lastAt),
        solved: solvedOnDay.get(day) ?? 0,
        open: new Set(openHere.filter((id) => !runningTwins.has(id))).size,
      };
    })
    .toSorted((a, b) => (a.day < b.day ? 1 : -1));

  const openItem = (problem: Pick<Entry, 'key' | 'contestId' | 'index'>, lastAt: number, noteTitle = ''): OpenItem => {
    const facts = factsOf(problem.contestId, problem.index);
    const standing = standingOf(problem.key);
    const { judged } = standing;
    return {
      key: problem.key,
      name: titleOf(facts, noteTitle),
      state: judged > 0 ? 'open' : 'none',
      contestName: ranContests.has(problem.contestId) ? catalog.nameOf(problem.contestId) : null,
      tries: judged,
      timeMs: shownMs(timers.get(problem.key), standing),
      lastAt,
      rating: facts.rating,
      tags: facts.tags,
      ...localFacts(problem.key),
    };
  };
  const openByTwin = new Map<string, OpenItem>();
  for (const [id, { judged, newest }] of standings) {
    if (judged > 0 && newest && isLeftOpenKey(newest.key)) openByTwin.set(id, openItem(newest, newest.at));
  }
  for (const trace of traces) {
    const { judged, newest } = standingOf(trace.key);
    if (judged > 0 || !isLeftOpenKey(trace.key)) continue;
    const lastAt = Math.max(trace.at, newest?.at ?? 0);
    const known = openByTwin.get(twinIdOf(trace.key));
    if (!known || known.lastAt < lastAt) {
      openByTwin.set(twinIdOf(trace.key), openItem(trace, lastAt, trace.noteTitle));
    }
  }
  for (const id of runningTwins) openByTwin.delete(id);
  const open = [...openByTwin.values()].toSorted((a, b) => b.lastAt - a.lastAt || indexOrder.compare(b.key, a.key));

  const activeDays = new Set([
    ...runDays,
    ...entries.map((entry) => dayKey(entry.at)),
    ...traces.map((trace) => dayKey(trace.at)),
  ]);
  const weekStart = mondayOf(today);
  const weekDays = days.filter(({ day }) => day >= weekStart);
  const oldestDividerWeek = shiftDay(weekStart, -7 * (DIVIDER_WEEKS - 1));
  const daysOfWeek = groupBy(
    days.filter(({ day }) => day >= oldestDividerWeek),
    ({ day }) => mondayOf(day),
  );

  return {
    complete: true,
    days,
    firstDraw: firstDrawOf(days),
    open,
    openRecent: open.filter((item) => item.lastAt >= now - OPEN_RECENT_SECONDS).length,
    next: nextCandidates({ days, open }, input.nowMs)[0] ?? null,
    strip: Array.from({ length: STRIP_DAYS }, (_, i) => {
      const day = shiftDay(today, i - STRIP_DAYS + 1);
      return { day, active: activeDays.has(day), run: runDays.has(day) };
    }),
    week: {
      start: weekStart,
      solved: weekDays.reduce((sum, day) => sum + day.solved, 0),
      contests: runsOfLog({ days: weekDays }).length,
    },
    weekDividers: [...daysOfWeek.values()].some((week) => week.length >= 2),
    lastActiveDay: [...activeDays].reduce<string | null>((last, day) => (last && last > day ? last : day), null),
    notes: { total: input.notes.length, notReviewed: input.notesNotReviewed },
    anySaved: [...saved.values()].includes(true),
  };
}

/**
 * Contests of the first draw with a run row whose problem list may miss problems, once each and newest first. The run
 * the Continue line waits for goes before them, also when the first draw does not reach it.
 */
export function contestsWithoutList(log: PracticeLog, nowMs: number): number[] {
  const candidate = finishedRecentRuns(log, nowMs / 1000).find(
    (run) => !run.listComplete || run.marks.some(isUnsolved),
  );
  const shown = runsOfLog({ days: log.days.slice(0, log.firstDraw) });
  const waiting = (candidate ? [candidate, ...shown] : shown).filter((run) => !run.listComplete);
  return [...new Set(waiting.map((run) => run.contestId))];
}

/** The part of a log that is stored for the next visit's first frame. */
export function practiceSnapshot(log: PracticeLog): PracticeLog {
  return {
    ...log,
    complete: false,
    days: log.days.slice(0, log.firstDraw),
    open: log.open.slice(0, SNAPSHOT_OPEN_ITEMS),
  };
}
