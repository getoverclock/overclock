import { browser } from 'wxt/browser';

import { onLoggedError } from '@/core/features/error-log';
import { isExtensionGone } from '@/core/features/extension-context';
import { onStorageChanged } from '@/core/storage/storage-changes';
import { getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

import { consentMode, mayCount } from './consent';
import type { CounterName } from './counters';
import { utcDay } from './days';
import { addErrors, type ErrorReport, errorReport } from './error-report';
import { tellUsage } from './messages';
import { type Counts, MAX_COUNT, type PageFacts, readState, TELEMETRY_KEY, type TelemetryState } from './state';

const BATCH_MS = 30_000;

/** `null` until the settings are read: counts wait in memory, and are dropped if counting turns out to be off. */
let counting: boolean | null = null;
let pending: Partial<Record<CounterName, number>> = {};
let pendingErrors: readonly ErrorReport[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let started: { readonly batchMs: number; readonly facts: () => PageFacts; readonly firstUse: () => void } | null = null;
let dayMarked = false;
let stopListening: () => void = () => undefined;
let stopFollowing: () => void = () => undefined;
let stopWaiting: () => void = () => undefined;

/** Counts one use of an Overclock control. It only adds to a number in memory; a batch leaves later. */
export function count(name: CounterName): void {
  if (counting === false) return;
  pending[name] = Math.min(MAX_COUNT, (pending[name] ?? 0) + 1);
  started?.firstUse();
  scheduleBatch();
}

const isEmpty = (): boolean => Object.keys(pending).length === 0 && pendingErrors.length === 0;

function scheduleBatch(): void {
  if (!started || timer !== undefined) return;
  timer = setTimeout(sendBatch, started.batchMs);
}

function sendBatch(): void {
  clearTimeout(timer);
  timer = undefined;
  if (!counting || !started || isEmpty() || isExtensionGone()) return;
  const counts: Counts = pending;
  const errors = pendingErrors;
  pending = {};
  pendingErrors = [];
  // A page that closes cannot wait for the answer, and a lost batch only makes a number smaller.
  tellUsage({ type: 'oc-usage-counts', counts, errors, facts: started.facts() }).catch(() => undefined);
}

/**
 * Tells the service worker that Overclock ran today, unless it knows. So a browser sends one such message a day, and
 * nothing counts how many pages were opened.
 */
async function markActiveDay(dayFacts: () => Promise<PageFacts>): Promise<void> {
  if (dayMarked) return;
  dayMarked = true;
  const today = utcDay(new Date());
  const stored = await browser.storage.local.get<Record<string, Partial<TelemetryState> | undefined>>(TELEMETRY_KEY);
  if (readState(stored[TELEMETRY_KEY], today).days.some(({ day }) => day === today)) return;
  const facts = await dayFacts();
  if (counting && !isExtensionGone()) await tellUsage({ type: 'oc-usage-active-day', facts });
}

async function storedNoticeAt(): Promise<number> {
  const stored = await browser.storage.local.get<Record<string, Partial<TelemetryState> | undefined>>(TELEMETRY_KEY);
  return stored[TELEMETRY_KEY]?.noticeAt ?? 0;
}

/** Runs `onShown` once the notice was first shown, in this page or another one. Until then nothing is counted. */
function whenNoticeShown(onShown: (noticeAt: number) => void): () => void {
  const follow = (changes: Record<string, { newValue?: unknown }>, area: string): void => {
    const noticeAt = (changes[TELEMETRY_KEY]?.newValue as Partial<TelemetryState> | undefined)?.noticeAt ?? 0;
    if (area !== 'local' || noticeAt === 0) return;
    stop();
    onShown(noticeAt);
  };
  const stop = onStorageChanged(follow);
  return stop;
}

/** Notes the failures of this page's Overclock code; `source` names the ones that no feature reported. */
function listenForErrors(source: string): () => void {
  // Read once: after an update the lost context can no longer answer.
  const packageUrl = browser.runtime.getURL('/' as never);
  const note = (from: string, error: unknown): void => {
    if (counting === false) return;
    const report = errorReport(from, error, packageUrl);
    if (!report) return;
    pendingErrors = addErrors(pendingErrors, [report]);
    scheduleBatch();
  };
  const onError = (event: ErrorEvent): void => {
    note(source, event.error);
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    note(source, event.reason);
  };
  onLoggedError(note);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    onLoggedError(null);
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}

/**
 * Starts sending this page's counts and errors to the service worker: one message at most every `batchMs`, and one
 * when the page goes away. `facts` is read when a batch leaves; `firstUse` runs at each use, so it must be cheap.
 * With `dayFacts` the page also makes today an active day, once the facts are known.
 */
export async function startCounting({
  batchMs = BATCH_MS,
  source = 'unknown',
  facts = () => ({}),
  firstUse = () => undefined,
  dayFacts,
}: {
  readonly batchMs?: number;
  readonly source?: string;
  readonly facts?: () => PageFacts;
  readonly firstUse?: () => void;
  readonly dayFacts?: () => Promise<PageFacts>;
} = {}): Promise<void> {
  started = { batchMs, facts, firstUse };
  stopListening = listenForErrors(source);
  window.addEventListener('pagehide', sendBatch);
  let noticeAt = 0;
  let usage: Settings['usageCounts'] = 'unset';
  const apply = (): void => {
    counting = mayCount(usage, consentMode(), noticeAt);
    if (!counting) {
      pending = {};
      pendingErrors = [];
    } else if (!isEmpty()) {
      firstUse();
      scheduleBatch();
    }
    if (counting && dayFacts) markActiveDay(dayFacts).catch(() => undefined);
  };
  stopFollowing = onSettingsChanged((settings) => {
    usage = settings.usageCounts;
    apply();
  });
  stopWaiting = whenNoticeShown((shownAt) => {
    noticeAt = shownAt;
    apply();
  });
  const [settings, shownAt] = await Promise.all([getSettings(), storedNoticeAt()]);
  usage = settings.usageCounts;
  noticeAt ||= shownAt;
  if (noticeAt > 0) stopWaiting();
  apply();
}

/** Forgets everything in memory, so each test starts like a new page. */
export function resetCountingForTest(): void {
  stopListening();
  stopFollowing();
  stopWaiting();
  window.removeEventListener('pagehide', sendBatch);
  clearTimeout(timer);
  timer = undefined;
  counting = null;
  dayMarked = false;
  pending = {};
  pendingErrors = [];
  started = null;
}

export type { CounterName };
