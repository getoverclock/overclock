import { sleep } from '@/core/async/sleep';
import { isExtensionGone } from '@/core/features/extension-context';

import { AccountChanged, hasAccountChanged } from './signed-in-account';

/**
 * Who asked for a request to Codeforces, which decides how long it waits:
 * - `press`: the person pressed something and waits. It leaves at once, always.
 * - `verdict`: the verdict of a submission. It waits only when Codeforces names a time (`Retry-After`).
 * - `view`: the page on the screen needs the answer. After an error it waits for the shared rest, 12 seconds at most.
 * - `background`: nobody waits for it. It keeps 3 seconds to every other one, over all tabs, and rests the longest.
 */
export type AskedBy = 'press' | 'verdict' | 'view' | 'background';

/** Parts of Codeforces that fail apart from each other: the API, its pages and forms, and the host of the photos. */
type Part = 'api' | 'page' | 'picture';

const BACKGROUND_GAP_MS = 3000;
const FIRST_REST_MS = 3000;
const LONGEST_REST_MS: Readonly<Record<Exclude<AskedBy, 'press'>, number>> = {
  verdict: 0,
  view: 12_000,
  background: 5 * 60_000,
};
/** A person does not wait longer than this for a time that Codeforces names; the request then fails at once. */
const LONGEST_NAMED_WAIT_MS = 30_000;
const LONGEST_RETRY_AFTER_MS = 3_600_000;
/** An error this old says nothing about the next one. */
const FAILURES_COUNT_FOR_MS = 3_600_000;
/** How long one page may take, body included: a standings page is over 600 KB. */
const PAGE_TIMEOUT_MS = 30_000;

/** Every tab of codeforces.com shares these two: when a part refused, and when the last background request ran. */
const REST_KEY = 'oc-request-rest';
const BACKGROUND_AT_KEY = 'oc-background-at';
const BACKGROUND_LOCK = 'overclock-background-request';
/** Held through a search that the person started and waits for. Other background requests let it finish. */
const SEARCH_LOCK = 'overclock-search-for-person';

interface Rest {
  /** When the part refused last, in milliseconds. */
  readonly at: number;
  readonly failures: number;
  /** The time that Codeforces named in `Retry-After`. */
  readonly until?: number;
  /** The bot protection refused, so a request that a person waits for need not try before the rest is over. */
  readonly isBlocked?: boolean;
}

const remembered = new Map<string, string>();

function readShared(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return remembered.get(key) ?? null;
  }
}

function writeShared(key: string, value: string): void {
  remembered.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // A full or blocked localStorage leaves the pace to each tab.
  }
}

function readRests(): Partial<Record<Part, Rest>> {
  try {
    return (JSON.parse(readShared(REST_KEY) ?? '{}') ?? {}) as Partial<Record<Part, Rest>>;
  } catch {
    return {};
  }
}

let isLeavingPage = false;
globalThis.addEventListener('pagehide', () => {
  isLeavingPage = true;
});
globalThis.addEventListener('pageshow', () => {
  isLeavingPage = false;
});

/** `Retry-After` in milliseconds: seconds, or a date. */
function retryAfterMs(response: Response | undefined): number {
  const value = response?.headers.get('retry-after');
  if (!value) return 0;
  const seconds = Number(value);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(ms) ? Math.min(Math.max(ms, 0), LONGEST_RETRY_AFTER_MS) : 0;
}

/** Notes that `part` refused or gave no answer, so that every tab waits before it asks again. */
export function noteFailure(part: Part, response?: Response): void {
  // The browser ends the requests of a page that goes away, which says nothing about Codeforces.
  if (isLeavingPage) return;
  const rests = readRests();
  const now = Date.now();
  const named = retryAfterMs(response);
  const before = rests[part];
  const isRecent = before && Math.abs(now - before.at) < FAILURES_COUNT_FOR_MS;
  writeShared(
    REST_KEY,
    JSON.stringify({
      ...rests,
      [part]: {
        at: now,
        failures: (isRecent ? before.failures : 0) + 1,
        ...(named && { until: now + named }),
        ...(response?.status === 403 && { isBlocked: true }),
      } satisfies Rest,
    }),
  );
}

export function noteAnswer(part: Part): void {
  const { [part]: rest, ...others } = readRests();
  if (rest) writeShared(REST_KEY, JSON.stringify(others));
}

/** True for the answers of a server that is busy, broken or behind a check of the browser. */
export const isRefusal = (status: number): boolean => status === 403 || status === 429 || status >= 500;

/** A no to one address: when, the status, and the words of the API. */
interface PlainNo {
  readonly at: number;
  readonly status: number;
  readonly words?: string;
}

const NO_COUNTS_FOR_MS = 5 * 60_000;
/** Of this page only: a new page may ask again, because the person may have opened it to see whether it works now. */
const plainNoes = new Map<string, PlainNo>();

/**
 * Remembers that Codeforces has nothing under `address`, a 404 for example. It says nothing about the rest of the
 * site, so no other request waits for it.
 */
export function noteNo(address: string, no: Omit<PlainNo, 'at'>): void {
  plainNoes.set(address, { at: Date.now(), ...no });
}

/** The no of the last minutes to `address`, so that the page does not ask for the same missing thing all the time. */
export function recentNo(address: string): PlainNo | undefined {
  const no = plainNoes.get(address);
  return no && Math.abs(Date.now() - no.at) < NO_COUNTS_FOR_MS ? no : undefined;
}

const noteResponse = (part: Part, response: Response): void => {
  if (isRefusal(response.status)) noteFailure(part, response);
  else noteAnswer(part);
};

/** How long a request to `part` still rests after an error. */
export function restLeftMs(part: Part, askedBy: Exclude<AskedBy, 'press'>): number {
  const rest = readRests()[part];
  if (!rest) return 0;
  const now = Date.now();
  // After the clock was set back the rest starts again now, else it would last until the clock has caught up.
  if (rest.at > now) {
    const until = rest.until && rest.until - rest.at + now;
    writeShared(REST_KEY, JSON.stringify({ ...readRests(), [part]: { ...rest, at: now, ...(until && { until }) } }));
    return restLeftMs(part, askedBy);
  }
  const own = rest.at + Math.min(FIRST_REST_MS * 2 ** (rest.failures - 1), LONGEST_REST_MS[askedBy]) - now;
  return Math.max(own, (rest.until ?? now) - now, 0);
}

/** Codeforces refused a moment ago, so nothing was asked. */
export class CodeforcesRests extends Error {
  constructor() {
    super('Codeforces API is busy. Try again in a minute.');
  }
}

/** Waits for the rest of `part`. Rejects at once when a person would wait too long. */
export async function untilRested(part: Part, askedBy: 'verdict' | 'view', signal?: AbortSignal): Promise<void> {
  for (let left = restLeftMs(part, askedBy); left > 0; left = restLeftMs(part, askedBy)) {
    if (left > LONGEST_NAMED_WAIT_MS || (askedBy === 'view' && readRests()[part]?.isBlocked))
      throw new CodeforcesRests();
    await sleep(left);
    signal?.throwIfAborted();
  }
}

let requestsForView = 0;
let lastViewAnswerAt = 0;

/** Runs a request that fills the page on the screen. The background requests of the tab let it go first. */
export async function asWorkOfView<T>(ask: () => Promise<T>): Promise<T> {
  requestsForView++;
  try {
    return await ask();
  } finally {
    requestsForView--;
    lastViewAnswerAt = Date.now();
  }
}

function backgroundWaitMs(restsAs: 'background' | 'view'): number {
  if (requestsForView > 0) return BACKGROUND_GAP_MS;
  const now = Date.now();
  let lastAt = Number(readShared(BACKGROUND_AT_KEY)) || 0;
  // After the clock was set back both times lie in the future, and would hold everything until it has caught up.
  if (lastAt > now) writeShared(BACKGROUND_AT_KEY, String((lastAt = now)));
  lastViewAnswerAt = Math.min(lastViewAnswerAt, now);
  return Math.max(
    0,
    Math.max(lastAt, lastViewAnswerAt) + BACKGROUND_GAP_MS - now,
    ...(['api', 'page', 'picture'] as const).map((part) => restLeftMs(part, restsAs)),
  );
}

const lockManager = (): LockManager | undefined => (navigator as { locks?: LockManager }).locks;
let lineOfTab: Promise<unknown> = Promise.resolve();

export interface BackgroundOptions {
  /** Drops the request while it still waits. */
  readonly signal?: AbortSignal | undefined;
  /** Runs right before the request leaves. When it rejects, nothing is asked. */
  readonly beforeSend?: (() => Promise<void>) | undefined;
  /** Part of a search that runs in {@link searchForPerson}. After an error it rests no longer than a view. */
  readonly isForSearch?: boolean;
}

const NOT_YET = Symbol('not yet');

/** Runs `ask` as the only background request of all tabs, 3 seconds or more after the answer to the one before. */
export async function inBackground<T>(
  ask: () => Promise<T>,
  { signal, beforeSend, isForSearch = false }: BackgroundOptions = {},
): Promise<T> {
  const locks = lockManager();
  const restsAs = isForSearch ? 'view' : 'background';
  const turn = async (): Promise<T | typeof NOT_YET> => {
    if (backgroundWaitMs(restsAs) > 0) return NOT_YET;
    await beforeSend?.();
    writeShared(BACKGROUND_AT_KEY, String(Date.now()));
    try {
      return await ask();
    } finally {
      writeShared(BACKGROUND_AT_KEY, String(Date.now()));
    }
  };
  for (;;) {
    signal?.throwIfAborted();
    if (isExtensionGone()) throw new CodeforcesRests();
    if (hasAccountChanged()) throw new AccountChanged();
    if (isForSearch) await untilRested('page', 'view', signal);
    const { held = [] } = locks && !isForSearch ? await locks.query() : {};
    const isSearchRunning = held.some(({ name }) => name === SEARCH_LOCK);
    // Outside the lock, because Chrome runs the timers of a hidden tab up to a minute late.
    const wait = isSearchRunning ? BACKGROUND_GAP_MS : backgroundWaitMs(restsAs);
    if (wait > 0) {
      await sleep(Math.min(wait, BACKGROUND_GAP_MS));
      continue;
    }
    let result: T | typeof NOT_YET;
    if (locks) result = await locks.request(BACKGROUND_LOCK, turn);
    else {
      const next = lineOfTab.then(turn, turn);
      lineOfTab = next.catch(() => undefined);
      result = await next;
    }
    if (result !== NOT_YET) return result;
  }
}

/**
 * Runs a search over several pages that the person started. Its requests keep the pace of the background and go before
 * the others. `null` when another tab searches now.
 */
export async function searchForPerson<T>(search: () => Promise<T>): Promise<T | null> {
  const locks = lockManager();
  if (!locks) return search();
  return locks.request(SEARCH_LOCK, { ifAvailable: true }, (lock) => (lock ? search() : null));
}

/** Sends at once and notes how it went: for what the person just pressed, or inside a turn of {@link inBackground}. */
export function fetchNow(url: string, init?: RequestInit, part: 'page' | 'picture' = 'page'): Promise<Response> {
  if (hasAccountChanged()) return Promise.reject(new AccountChanged());
  const answer = fetch(url, init);
  answer.then(
    (response) => {
      noteResponse(part, response);
    },
    (error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'AbortError')) noteFailure(part);
    },
  );
  return answer;
}

export interface PageRequest extends BackgroundOptions {
  readonly askedBy: AskedBy;
  /** With the session of the person unless it is `omit`. */
  readonly credentials?: RequestCredentials;
  readonly part?: 'page' | 'picture';
}

/** Asks for one address of Codeforces that is not its API, once, when it is the turn of `askedBy`. */
export async function askCodeforces<T>(
  url: string,
  { askedBy, credentials = 'include', part = 'page', ...background }: PageRequest,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  const no = askedBy === 'view' || askedBy === 'background' ? recentNo(url) : undefined;
  if (no) return read(new Response(null, { status: no.status }));
  const send = async (): Promise<T> => {
    const response = await fetchNow(url, { credentials, signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) }, part);
    if (response.status >= 400 && !isRefusal(response.status)) noteNo(url, { status: response.status });
    return read(response);
  };
  if (askedBy === 'background') return inBackground(send, background);
  if (askedBy !== 'press') await untilRested(part, askedBy, background.signal);
  return askedBy === 'view' ? asWorkOfView(send) : send();
}
