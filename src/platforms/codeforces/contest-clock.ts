import { browser } from 'wxt/browser';

import { sleep } from '@/core/async/sleep';
import { onStorageChanged } from '@/core/storage/storage-changes';
import {
  type ContestInfoById,
  FRESH_MS,
  getContestInfo,
  getGymInfo,
  isContestInfoChange,
  peekContestInfo,
} from '@/platforms/codeforces/api/queries';
import { timeUntil } from '@/platforms/codeforces/components/contest-card/contest-facts';
import { parseContestAddress } from '@/platforms/codeforces/page-routes';
import { rememberedRoundEnds, rememberRoundTimes } from '@/platforms/codeforces/round-times';
import { currentHandle } from '@/platforms/codeforces/session';

/** A page of one contest or gym: its dashboard, problems, submit, my, status and standings pages. */
export interface ContestPage {
  readonly contestId: number;
  /** A gym or a contest of a group: Codeforces' list of rounds does not have it. */
  readonly gym: boolean;
}

/** When the contest ends for this user, and how long it is when that is known (never for a private gym). */
export interface ContestClock {
  /** End time in milliseconds. */
  readonly endsAt: number;
  readonly lengthSeconds: number | null;
}

export type ContestLineTone = 'accent' | 'warn' | 'bad';

/** From this many seconds left the line turns to the warning role. */
export const WARN_SECONDS_LEFT = 15 * 60;
/** From this many seconds left the line turns to the danger role. */
export const DANGER_SECONDS_LEFT = 5 * 60;

/** Parses `/contest/2291/problem/A`, `/gym/106905` or `/group/MWSDmqGsZm/contest/219158`; `null` for any other page. */
export function parseContestPage(path: string): ContestPage | null {
  const address = parseContestAddress(path);
  return address && { contestId: address.contestId, gym: address.gym };
}

/**
 * Seconds left from Codeforces' countdown node. A long contest shows a word ("2 days") with the exact time in the
 * inner span's title (`53:06:52`); a short one shows `01:12:40` as the text. Hours may pass 99. `null` for anything else.
 */
export function countdownSeconds(text: string, title: string | null): number | null {
  for (const value of [title, text]) {
    const match = /^\s*(\d+):([0-5]\d):([0-5]\d)\s*$/.exec(value ?? '');
    if (match) return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  }
  return null;
}

/** The texts that the script of Codeforces counts down. It leaves every other one as the server sent it. */
const TICKING_TEXT = /^\d?\d\d:\d\d:\d\d$/;

/**
 * Seconds left now on a countdown of the page, or `null` when it shows no time or has run out. A long one stands still
 * ("3 days", with the time in the title), so its time is the one of the page load, however old the page is by now.
 */
function secondsLeftOn(countdown: Element | null): number | null {
  if (!countdown) return null;
  const text = countdown.textContent;
  if (TICKING_TEXT.test(text)) return countdownSeconds(text, null);
  const atPageLoad = countdownSeconds(text, countdown.querySelector('[title]')?.getAttribute('title') ?? null);
  if (atPageLoad === null) return null;
  const left = atPageLoad - (Date.now() - performance.timeOrigin) / 1000;
  return left > 0 ? left : null;
}

/**
 * Share of the contest gone, 0 to 1. The countdown of a virtual participation already counts from the user's own
 * start, so one formula serves official and virtual runs.
 */
export function contestShareGone(lengthSeconds: number, leftSeconds: number): number {
  if (lengthSeconds <= 0) return 1;
  return Math.min(1, Math.max(0, 1 - leftSeconds / lengthSeconds));
}

export function contestLineTone(leftSeconds: number): ContestLineTone {
  if (leftSeconds <= DANGER_SECONDS_LEFT) return 'bad';
  return leftSeconds <= WARN_SECONDS_LEFT ? 'warn' : 'accent';
}

/** The clock of a running contest: "1:12:40", so that it visibly runs; from one day left "2d 5h". */
export function contestTimeLeft(leftSeconds: number): string {
  const s = Math.max(0, Math.floor(leftSeconds));
  if (s >= 86_400 || s < 3600) return timeUntil(s * 1000);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${String(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** "1:12:40 left, 53% gone", or only the time left while the length of the contest is not known. */
export function contestLineLabel(leftSeconds: number, shareGone: number | null): string {
  const left = `${contestTimeLeft(leftSeconds)} left`;
  return shareGone === null ? left : `${left}, ${String(Math.floor(shareGone * 100))}% gone`;
}

/** A place in the standings as this tab last saw it. */
interface SeenRank {
  readonly rank: number;
  readonly at: number;
  /** Whose place it is: another account can sign in in the same tab. */
  readonly handle: string;
}

const rankMemoryKey = (contestId: number): string => `oc-contest-rank:${String(contestId)}`;
/** A place this old says nothing about a running contest any more. */
const SEEN_RANK_KEPT_MS = 60 * 60_000;

/** A full storage of the site must not stop the clock or the work that asks for it. */
function remember(key: string, value: string, storage: Storage = sessionStorage): void {
  try {
    storage.setItem(key, value);
  } catch {
    // The page then reads the countdown again.
  }
}

/** Keeps the user's place from standings that were just open, because Codeforces gives it in no other way. */
export function rememberMyRank(contestId: number, rank: number): void {
  remember(
    rankMemoryKey(contestId),
    JSON.stringify({ rank, at: Date.now(), handle: currentHandle() } satisfies SeenRank),
  );
}

/** ", rank 1,204 (6 min ago)", or how to get it. */
export function myRankWords(contestId: number): string {
  const seen = JSON.parse(sessionStorage.getItem(rankMemoryKey(contestId)) ?? 'null') as SeenRank | null;
  const age = seen?.handle === currentHandle() ? Date.now() - seen.at : Infinity;
  if (!seen || age > SEEN_RANK_KEPT_MS) return ', open the standings to see your rank';
  const minutes = Math.floor(age / 60_000);
  return `, rank ${seen.rank.toLocaleString('en-US')} (${minutes ? `${String(minutes)} min ago` : 'just now'})`;
}

const clockMemoryKey = (page: ContestPage): string => `oc-contest-clock:${String(page.contestId)}`;

/**
 * The countdown over the standings, whose class does not name the contest. After an Educational round the same place
 * can count down to the end of the open hacking phase.
 */
function standingsCountdown(): Element | null {
  const status = document.querySelector('.contest-status');
  if (!status || /hack|взлом/i.test(status.textContent)) return null;
  return document.querySelector('.contest-status ~ .countdown');
}

/** Seconds left on the page's own countdown of the contest, or `null` when the page has none. */
export function readCountdownSeconds({ contestId }: ContestPage): number | null {
  const countdown =
    document.querySelector(`span.countdown.before-contest-${String(contestId)}-finish`) ??
    (parseContestPage(location.pathname)?.contestId === contestId ? standingsCountdown() : null);
  return secondsLeftOn(countdown);
}

/**
 * True on a page of a contest that runs now, for whoever looks at it: its aside or its standings have the countdown to
 * the end. False in a virtual run of a finished contest.
 */
export const isContestRunningOnPage = (): boolean => roundEndOnPage() !== null;

const contestStateOnPage = (): Element | null =>
  document.querySelector('#sidebar table.rtable .contest-state-phase, .contest-status');
const countdownToEnd = (): Element | null =>
  document.querySelector('span.countdown[class*="before-contest-"][class*="-finish"]') ?? standingsCountdown();

/** When the round of this page ends, in milliseconds, or `null` where {@link isContestRunningOnPage} is false. */
export function roundEndOnPage(): number | null {
  const state = contestStateOnPage();
  if (!state || /virtual/i.test(state.textContent)) return null;
  const left = secondsLeftOn(countdownToEnd());
  return left === null ? null : Date.now() + left * 1000;
}

/** Long enough for a stored length, so the line starts with its share. A length from the network comes later. */
const STORED_LENGTH_WAIT_MS = 100;

async function contestLengthSeconds({ contestId, gym }: ContestPage): Promise<number | null> {
  const contests = await (gym ? getGymInfo([contestId]) : getContestInfo().then(({ value }) => value)).catch(
    () => null,
  );
  const lengthSeconds = contests?.[contestId]?.[0] ?? 0;
  return lengthSeconds > 0 ? lengthSeconds : null;
}

/** A clock as this tab keeps it. A virtual run is the run of one account. */
interface SeenClock extends ContestClock {
  readonly handle: string;
}

/** This tab's last countdown of the contest for this account, while that contest still runs. */
function rememberedClock(page: ContestPage): ContestClock | null {
  const remembered = JSON.parse(sessionStorage.getItem(clockMemoryKey(page)) ?? 'null') as SeenClock | null;
  return remembered?.handle === currentHandle() && remembered.endsAt > Date.now() ? remembered : null;
}

/**
 * The end of the running contest in milliseconds as this page or tab already knows it, or `null`. The same countdown
 * as {@link runningContestClock}, without the contest catalog, so it never asks Codeforces.
 */
export function knownContestEnd(page: ContestPage): number | null {
  const left = readCountdownSeconds(page);
  return left === null ? (rememberedClock(page)?.endsAt ?? null) : Date.now() + left * 1000;
}

/**
 * When the contest of this page ends for the user, or `null` when it is not running for them. The page's countdown
 * comes first, because the stored catalog keeps the old times of a round that was put back or made longer; a page
 * without one uses this tab's last countdown of the contest, then the contest
 * catalog while the contest is in its coding phase. The time left never waits for the network: a length that is not
 * stored yet goes to `onLength` when Codeforces has answered.
 */
export async function runningContestClock(
  page: ContestPage,
  onLength?: (lengthSeconds: number) => void,
): Promise<ContestClock | null> {
  const knownEnd = knownContestEnd(page);
  if (knownEnd !== null) {
    const keep = (lengthSeconds: number | null): ContestClock => {
      const clock: ContestClock = { endsAt: knownEnd, lengthSeconds };
      remember(clockMemoryKey(page), JSON.stringify({ ...clock, handle: currentHandle() } satisfies SeenClock));
      return clock;
    };
    const remembered = rememberedClock(page)?.lengthSeconds;
    if (remembered) return keep(remembered);
    const asked = contestLengthSeconds(page);
    const stored = await Promise.race([asked, sleep(STORED_LENGTH_WAIT_MS).then(() => null)]);
    if (stored === null)
      void asked.then((late) => {
        if (late === null) return;
        keep(late);
        onLength?.(late);
      });
    return keep(stored);
  }
  if (page.gym) return null;
  const info = (await getContestInfo().catch(() => null))?.value[page.contestId];
  if (!info || info[3]) return null;
  const [lengthSeconds, startSeconds] = info;
  const endsAt = (startSeconds + lengthSeconds) * 1000;
  return startSeconds * 1000 <= Date.now() && Date.now() < endsAt ? { endsAt, lengthSeconds } : null;
}

/** The end of the round of a contest in milliseconds, `null` when it does not run now, `undefined` while not known. */
export type RoundEndOf = (contestId: number) => number | null | undefined;

/** What a page of a contest says about its own round. It says nothing about the rounds of other contests. */
const roundEndByPage: RoundEndOf = (contestId) => {
  if (parseContestPage(location.pathname)?.contestId !== contestId) return undefined;
  const endsAt = roundEndOnPage();
  if (endsAt !== null) return endsAt;
  // A state without a countdown to the end, such as "Finished".
  return contestStateOnPage() && !countdownToEnd() ? null : undefined;
};

/** What the page and the copy of the contest list know at once, before the first row of a table is painted. */
export function knownRoundEnds(): RoundEndOf {
  const running = rememberedRoundEnds();
  return (contestId) => {
    const onPage = roundEndByPage(contestId);
    return onPage === undefined && running ? (running.get(contestId) ?? null) : onPage;
  };
}

/**
 * The same with the stored contest list, for a page without a copy of it or with an old one. Without a list a round
 * that the page does not tell of stays unknown.
 */
export async function readRoundEnds(): Promise<RoundEndOf> {
  const contests = await peekContestInfo().catch(() => null);
  if (!contests) return knownRoundEnds();
  rememberRoundTimes(contests.value, contests.at);
  return (contestId) => {
    const onPage = roundEndByPage(contestId);
    if (onPage !== undefined) return onPage;
    const [lengthSeconds = 0, startSeconds = 0] = contests.value[contestId] ?? [];
    const endsAt = (startSeconds + lengthSeconds) * 1000;
    return startSeconds * 1000 <= Date.now() && Date.now() < endsAt ? endsAt : null;
  };
}

/** A page of a new user asks for the contest list once it is idle, after 5 seconds at the latest. */
const FIRST_CONTEST_LIST_WAIT_MS = 10_000;

/** Ends when any tab stores a contest list. This never asks for one, so it also ends when none comes in time. */
async function firstContestList(): Promise<void> {
  let stop = (): void => undefined;
  const stored = new Promise<void>((resolve) => {
    stop = onStorageChanged((changes, area) => {
      if (isContestInfoChange(changes, area)) resolve();
    });
  });
  if (!(await peekContestInfo().catch(() => null))) await Promise.race([stored, sleep(FIRST_CONTEST_LIST_WAIT_MS)]);
  stop();
}

/** The round ends once there is a contest list. When none comes, no unknown round counts as running. */
export async function roundEndsWithFirstList(): Promise<RoundEndOf> {
  await firstContestList();
  const roundEndOf = await readRoundEnds();
  return (contestId) => roundEndOf(contestId) ?? null;
}

const CONTEST_ENDS_KEY = 'oc-contest-ends-at';
/** Challenges that run for days or weeks do not count as a running contest. */
const LONGEST_CONTEST_SECONDS = 24 * 3600;

/** From `from` until before `until`, in milliseconds, no round of the contest catalog starts or ends. */
interface StretchWithoutChange {
  readonly isRunning: boolean;
  readonly from: number;
  readonly until: number;
}

function stretchAt(now: number, contests: ContestInfoById, freshUntil: number): StretchWithoutChange {
  let isRunning = false;
  let until = freshUntil;
  for (const id in contests) {
    const [lengthSeconds = 0, startSeconds = 0] = contests[id] ?? [];
    if (lengthSeconds > LONGEST_CONTEST_SECONDS) continue;
    const startsAt = startSeconds * 1000;
    const endsAt = startsAt + lengthSeconds * 1000;
    if (startsAt <= now && now < endsAt) isRunning = true;
    if (startsAt > now) until = Math.min(until, startsAt);
    else if (endsAt > now) until = Math.min(until, endsAt);
  }
  return { isRunning, from: now, until };
}

let knownStretch: StretchWithoutChange | null = null;
let catalogChanges = 0;

function forgetStretchOfOldCatalog(changes: Readonly<Record<string, unknown>>, area: string): void {
  if (!isContestInfoChange(changes, area)) return;
  knownStretch = null;
  catalogChanges++;
}

/** Background work asks this before each request, so the catalog of thousands of contests is read once per stretch. */
async function isRoundRunning(now: number): Promise<boolean> {
  if (!browser.storage.onChanged.hasListener(forgetStretchOfOldCatalog)) {
    browser.storage.onChanged.addListener(forgetStretchOfOldCatalog);
    knownStretch = null;
  }
  if (knownStretch && knownStretch.from <= now && now < knownStretch.until) return knownStretch.isRunning;
  const changesBefore = catalogChanges;
  const { value, at } = await getContestInfo();
  rememberRoundTimes(value, at);
  const readAt = Date.now();
  const stretch = stretchAt(readAt, value, at + FRESH_MS.contestInfo);
  if (changesBefore === catalogChanges) knownStretch = stretch;
  return stretch.isRunning;
}

/**
 * True while a Codeforces round runs for anyone, or a contest, gym or virtual run whose countdown a page of this
 * browser showed. True as well when the contest catalog cannot be read, so background work waits in doubt.
 */
export async function isAnyContestRunning(): Promise<boolean> {
  const now = Date.now();
  const left = secondsLeftOn(document.querySelector('span.countdown[class*="before-contest-"][class*="-finish"]'));
  // Other tabs and pages without a countdown read this copy; a virtual run is in no catalog.
  if (left && left <= LONGEST_CONTEST_SECONDS) remember(CONTEST_ENDS_KEY, String(now + left * 1000), localStorage);
  const endsAt = Number(localStorage.getItem(CONTEST_ENDS_KEY));
  // An end further away was written while the clock of this computer was ahead.
  if (endsAt > now && endsAt <= now + LONGEST_CONTEST_SECONDS * 1000) return true;
  return isRoundRunning(now).catch(() => true);
}

export type ContestMoment = 'contest-starting' | 'contest-started' | 'contest-ending-soon' | 'contest-ended';

/** A contest moment at a mark: seconds before the start, or seconds left before the end. */
export interface ContestCue {
  readonly moment: ContestMoment;
  readonly mark: number;
}

/** `contest-starting` plays this many seconds before the start. */
export const STARTING_CUE_SECONDS = 10;
/** `contest-ending-soon` plays with these many seconds left. */
export const ENDING_SOON_CUE_SECONDS: readonly number[] = [5 * 60, 60];
/** A cue that fires later than this after its mark, as after a laptop slept, stays silent. */
export const CUE_LATE_SECONDS = 5;
/** Browsers fire a timer at once when it waits longer than this. */
const LONGEST_TIMER_MS = 2 ** 31 - 1;

/** Cues of the countdown page, by seconds before the start. */
export const START_CUES: readonly ContestCue[] = [
  { moment: 'contest-starting', mark: STARTING_CUE_SECONDS },
  { moment: 'contest-started', mark: 0 },
];
/** Cues of a running contest, by seconds left. */
export const END_CUES: readonly ContestCue[] = [
  ...ENDING_SOON_CUE_SECONDS.map((mark): ContestCue => ({ moment: 'contest-ending-soon', mark })),
  { moment: 'contest-ended', mark: 0 },
];

/** The cues still ahead with `secondsLeft` to go, each with the wait until it, in milliseconds. */
export function upcomingCues(
  cues: readonly ContestCue[],
  secondsLeft: number,
): readonly { readonly cue: ContestCue; readonly waitMs: number }[] {
  return cues
    .filter((cue) => cue.mark < secondsLeft)
    .map((cue) => ({ cue, waitMs: Math.round((secondsLeft - cue.mark) * 1000) }))
    .filter(({ waitMs }) => waitMs <= LONGEST_TIMER_MS);
}

/** True when a cue's timer fired on time: from a second before its mark to `CUE_LATE_SECONDS` after it. */
export function cueOnTime(cue: ContestCue, secondsLeft: number): boolean {
  return secondsLeft <= cue.mark + 1 && secondsLeft > cue.mark - CUE_LATE_SECONDS;
}

/** The key one contest's cue is claimed under, so it plays once in one tab. */
export function contestCueKey(page: ContestPage, cue: ContestCue): string {
  return `${page.gym ? 'gym' : 'contest'}:${String(page.contestId)}:${cue.moment}:${String(cue.mark)}`;
}

/** The countdown page before a contest: `/contest/2295/countdown`. */
export function isCountdownPage(path: string): boolean {
  return parseContestAddress(path)?.page === '/countdown';
}

/**
 * Seconds to the start from the countdown page's own countdown, or `null` when it shows none. The sidebar's countdown
 * may belong to another contest, so it is not read.
 */
export function readStartCountdownSeconds(root: ParentNode = document): number | null {
  return secondsLeftOn(root.querySelector('#pageContent span.countdown'));
}
