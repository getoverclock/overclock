import { quietUntil } from './consent';
import type { CounterName } from './counters';
import { dayAfter, monthOf, utcDay, weekOf } from './days';
import { type ErrorReport, withoutSent } from './error-report';
import { declined, isSharing, NO_OVER_TIME, type OverTime, signedInAs } from './over-time';

export type Look = 'classic' | 'light' | 'dark';
export type RatingBand = 'none' | 'lt1200' | '1200_1599' | '1600_1899' | '1900_plus';

/**
 * What a page knows and the service worker does not: the look on screen, the user's rating band and the signed-in
 * handle, which `addCounts` drops unless that handle shares its usage.
 */
export interface PageFacts {
  readonly look?: Look;
  readonly band?: RatingBand;
  readonly handle?: string;
}

export type Counts = Readonly<Partial<Record<CounterName, number>>>;

interface DayCounts {
  readonly day: string;
  readonly counts: Counts;
  /** The sharing handle that made all of these counts. Missing when others made some, or before its yes. */
  readonly by?: string;
}

/** The storage key of everything the usage counts keep. Only the service worker writes it. No backup carries it. */
export const TELEMETRY_KEY = 'telemetry';

/** The value under `TELEMETRY_KEY`. */
export interface TelemetryState {
  /** The day Overclock was installed, or the day this first ran after an update. */
  readonly installDay: string;
  /** The days the first-run notice, the ask card or the question of the welcome page was shown. */
  readonly noticeDays: readonly string[];
  /** The time in ms the notice was first shown, or of the first use after a yes without one; 0 before. */
  readonly noticeAt: number;
  readonly lastSentDay: string;
  readonly everSent: boolean;
  /** Counts of the newest day, after one entry with the sum of every earlier day the server has not taken yet. */
  readonly days: readonly DayCounts[];
  /**
   * Use of the popup while a handle of this browser shares. The popup does not know who is signed in, so these counts
   * leave in a report of their own, without a number. Oldest day first.
   */
  readonly popupDays: readonly DayCounts[];
  readonly popupTries: { readonly day: string; readonly count: number };
  /** The time in ms the last popup report left; 0 before. */
  readonly popupTriedAt: number;
  /** Overclock's own errors since the last ping. */
  readonly errors: readonly ErrorReport[];
  /** UTC days with activity, up to 30. */
  readonly activeDays: number;
  readonly facts: Omit<PageFacts, 'handle'>;
  readonly overTime: OverTime;
  /** The time in ms before which the server asked for no request; 0 when it did not ask. */
  readonly retryAt: number;
  readonly tries: { readonly day: string; readonly count: number };
  /** The last body that left, and whether the server took it. */
  readonly lastPayload: { readonly at: number; readonly body: string; readonly taken: boolean } | null;
}

export const MAX_COUNT = 99;
const MAX_ACTIVE_DAYS = 30;

/** The stored state with every missing field filled. */
export function readState(stored: Partial<TelemetryState> | undefined, today: string): TelemetryState {
  return {
    installDay: today,
    noticeDays: [],
    noticeAt: 0,
    lastSentDay: '',
    everSent: false,
    days: [],
    popupDays: [],
    popupTries: { day: '', count: 0 },
    popupTriedAt: 0,
    errors: [],
    activeDays: 0,
    facts: {},
    retryAt: 0,
    tries: { day: '', count: 0 },
    lastPayload: null,
    ...stored,
    // Builds before the first release kept one yes for the whole browser. It named no handle for good, so it ends here.
    overTime: stored?.overTime && 'people' in stored.overTime ? stored.overTime : NO_OVER_TIME,
  };
}

function sumCounts(a: Counts, b: Counts): Counts {
  const sum: Partial<Record<CounterName, number>> = { ...a };
  for (const [name, count] of Object.entries(b) as [CounterName, number][]) {
    sum[name] = Math.min(MAX_COUNT, (sum[name] ?? 0) + count);
  }
  return sum;
}

const isEmpty = ({ counts }: DayCounts): boolean => Object.keys(counts).length === 0;

/** The sum under the later day. It belongs to a handle only when that handle made every count in it. */
function mergeDays(a: DayCounts, b: DayCounts): DayCounts {
  const by = isEmpty(a) || a.by === b.by ? b.by : isEmpty(b) ? a.by : undefined;
  return { day: b.day, counts: sumCounts(a.counts, b.counts), ...(by ? { by } : {}) };
}

/**
 * Days between a use of the popup and its report. The report with the number about the same day leaves one day after it,
 * so the two never arrive on one day.
 */
const POPUP_DELAY_DAYS = 2;

const isPopupReady = (entry: DayCounts, today: string): boolean => dayAfter(entry.day, POPUP_DELAY_DAYS) <= today;

/** Adds a batch of the popup. The days that may leave become one entry, so the list stays short. */
function addPopupDay(days: readonly DayCounts[], batch: DayCounts): DayCounts[] {
  if (isEmpty(batch)) return [...days];
  const ready = days.filter((entry) => isPopupReady(entry, batch.day));
  const later = days.filter((entry) => !isPopupReady(entry, batch.day) && entry.day !== batch.day);
  const known = days.find((entry) => entry.day === batch.day);
  return [...(ready.length > 0 ? [ready.reduce(mergeDays)] : []), ...later, known ? mergeDays(known, batch) : batch];
}

/** The counts of the popup that may leave on `today`, or undefined when there are none. */
export function popupCountsFor(state: TelemetryState, today: string): Counts | undefined {
  const ready = state.popupDays.filter((entry) => isPopupReady(entry, today));
  return ready.length > 0 ? ready.reduce(mergeDays).counts : undefined;
}

export const isPopupReportDue = (state: TelemetryState, today: string): boolean =>
  popupCountsFor(state, today) !== undefined && triesOn(state.popupTries, today) < MAX_TRIES_PER_DAY;

/** The earliest time the next popup report may leave, or null when no use of the popup waits. */
export function nextPopupReportAt(state: TelemetryState, now: number): number | null {
  const first = state.popupDays[0];
  if (!first) return null;
  const today = utcDay(new Date(now));
  const isOver = triesOn(state.popupTries, today) >= MAX_TRIES_PER_DAY;
  return Math.max(
    now,
    earliestSend(state),
    Date.parse(dayAfter(first.day, POPUP_DELAY_DAYS)),
    isOver ? Date.parse(dayAfter(today, 1)) : 0,
  );
}

/** After the server took the popup report of `today`. */
export const afterPopupSent = (state: TelemetryState, today: string): TelemetryState => ({
  ...state,
  retryAt: 0,
  popupDays: state.popupDays.filter((entry) => !isPopupReady(entry, today)),
});

/** Adds one batch of a page's counts to today. Earlier days without a ping become one entry, so no count is lost. */
export function addCounts(state: TelemetryState, today: string, counts: Counts, page: PageFacts): TelemetryState {
  const { handle, ...facts } = page;
  if (handle === undefined && state.overTime.people.some(isSharing)) {
    return { ...state, popupDays: addPopupDay(state.popupDays, { day: today, counts }) };
  }
  const overTime = handle === undefined ? state.overTime : signedInAs(state.overTime, handle);
  // Without a handle the batch comes from the popup, which knows no page: its counts belong to nobody.
  const by = handle === undefined ? '' : overTime.signedIn;
  const batch: DayCounts = { day: today, counts, ...(by ? { by } : {}) };
  const known = state.days.find((entry) => entry.day === today);
  const unsent = state.days.filter((entry) => entry.day !== today);
  const { band: lastBand, ...lastFacts } = state.facts;
  // The rating band of another person must not go out under this one's handle.
  const kept = overTime.signedIn === state.overTime.signedIn && lastBand ? { ...lastFacts, band: lastBand } : lastFacts;
  return {
    ...state,
    days: [...(unsent.length > 0 ? [unsent.reduce(mergeDays)] : []), known ? mergeDays(known, batch) : batch],
    activeDays: known ? state.activeDays : Math.min(MAX_ACTIVE_DAYS, state.activeDays + 1),
    facts: { ...kept, ...facts },
    overTime,
  };
}

/** After a no: counts from before it must not go out under a later yes. */
export const withoutOwner = (state: TelemetryState): TelemetryState => ({
  ...state,
  days: state.days.map(({ day, counts }) => ({ day, counts })),
});

/** Whether the ping on `day` may name the signed-in handle: every count in it was made by that handle after its yes. */
export function isOneHandles(state: TelemetryState, day: string): boolean {
  const before = countsBefore(state, day);
  return !before || isEmpty(before) || before.by === state.overTime.signedIn;
}

/** The counts a ping on `day` carries: those of the earlier days the server has not taken yet. */
export const countsBefore = (state: TelemetryState, day: string): DayCounts | undefined =>
  state.days.findLast((entry) => entry.day < day);

/** Whether a ping on `day` is the first ever, of its ISO week and of its month. */
export function firstPingFlags(state: TelemetryState, day: string): { new: 0 | 1; fw: 0 | 1; fm: 0 | 1 } {
  const { everSent, lastSentDay } = state;
  return {
    new: everSent ? 0 : 1,
    fw: everSent && weekOf(lastSentDay) === weekOf(day) ? 0 : 1,
    fm: everSent && monthOf(lastSentDay) === monthOf(day) ? 0 : 1,
  };
}

const MAX_TRIES_PER_DAY = 3;

export const triesOn = (tries: TelemetryState['tries'], today: string): number =>
  tries.day === today ? tries.count : 0;

/** Whether today still needs its ping: there was activity, no ping went out and a try is left. */
export function isPingDue(state: TelemetryState, today: string): boolean {
  return (
    state.lastSentDay !== today &&
    state.days.some((entry) => entry.day === today) &&
    triesOn(state.tries, today) < MAX_TRIES_PER_DAY
  );
}

/** The time in ms before which no ping leaves: 24 hours after the notice, and as long as the server asked for. */
export const earliestSend = ({ noticeAt, retryAt }: TelemetryState): number => Math.max(quietUntil(noticeAt), retryAt);

/** The earliest time the next ping goes out if there is activity: a day with its ping or without a try left is over. */
export function nextPingAt(state: TelemetryState, now: number): number {
  const today = utcDay(new Date(now));
  const isOver = state.lastSentDay === today || triesOn(state.tries, today) >= MAX_TRIES_PER_DAY;
  return Math.max(now, earliestSend(state), isOver ? Date.parse(dayAfter(today, 1)) : 0);
}

/** Starts the 24 hours without a ping, unless they started before. */
export const startQuietDay = (state: TelemetryState, now: number): TelemetryState =>
  state.noticeAt > 0 ? state : { ...state, noticeAt: now };

/** After the server took the ping of `today`: remembers the day and drops the counts and errors it carried. */
export function afterSent(state: TelemetryState, today: string, sent: readonly ErrorReport[]): TelemetryState {
  return {
    ...state,
    lastSentDay: today,
    everSent: true,
    retryAt: 0,
    lastPayload: state.lastPayload && { ...state.lastPayload, taken: true },
    days: state.days.filter((entry) => entry.day >= today),
    errors: withoutSent(state.errors, sent),
  };
}

/**
 * After the person turned the counts off: every count and error is gone, and sharing with a handle ends with them. The
 * next yes starts 24 hours of its own, as the question promises.
 */
export const afterTurnedOff = (state: TelemetryState): TelemetryState => ({
  ...state,
  noticeAt: 0,
  days: [],
  popupDays: [],
  errors: [],
  facts: {},
  overTime: declined(state.overTime),
});
