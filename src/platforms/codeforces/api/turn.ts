import { sleep } from '@/core/async/sleep';

/** Codeforces allows about one API call per 2 seconds per client, and all tabs together are one client. */
const MIN_INTERVAL_MS = 2100;
/** Held by the tab whose call left last, so the next tab sends only when the interval is over. */
const API_LOCK = 'overclock-api';
/** A hidden tab takes this lock first, so only one of them at a time looks for a free turn. */
const HIDDEN_TABS_LOCK = 'overclock-api-hidden';
/** Shared by the visible tabs that have calls to make. Locks end with their tab, so a closed one blocks nobody. */
const VISIBLE_WORK_LOCK = 'overclock-api-visible-work';
/** Held while a call waits that goes before others: one of the focused window, or an urgent one. */
const FOCUSED_WAITS_LOCK = 'overclock-api-focused-waits';
const URGENT_WAITS_LOCK = 'overclock-api-urgent-waits';
/** When no call left for so long, the tab that holds a lock hangs. Chrome runs the timers of a hidden tab late. */
const VISIBLE_PATIENCE_MS = 6000;
const HIDDEN_PATIENCE_MS = 120_000;
/** Visible tabs that work without a pause let one hidden call through after this time. */
const HIDDEN_WAIT_MS = 30_000;
/** A page often makes its next call out of the last answer, and that call still belongs to the same work. */
const WORK_PAUSE_MS = 300;
/** Tells the next page of a tab about the call of the page before, whose lock ended with it. */
const SENT_AT_KEY = 'oc-api-sent-at';

let lastCallAt = 0;

function lastSentAt(): number {
  try {
    return Math.max(lastCallAt, Number(localStorage.getItem(SENT_AT_KEY)) || 0);
  } catch {
    return lastCallAt;
  }
}

function noteCallSent(): void {
  lastCallAt = Date.now();
  try {
    localStorage.setItem(SENT_AT_KEY, String(lastCallAt));
  } catch {
    // A full or blocked localStorage only costs the wait after a change of page.
  }
}

/** After the clock was set back the last call lies in the future. */
const intervalLeftMs = (): number =>
  Math.max(0, Math.min(lastSentAt() + MIN_INTERVAL_MS - Date.now(), MIN_INTERVAL_MS));

/** Waits until the interval after the last call is over, and again when another tab sent in the meantime. */
async function waitOutInterval(): Promise<void> {
  let sentAt: number;
  do {
    sentAt = lastSentAt();
    const wait = intervalLeftMs();
    if (wait > 0) await sleep(wait);
  } while (lastSentAt() !== sentAt);
}

const isVisible = (): boolean => document.visibilityState === 'visible';
const lockManager = (): LockManager | undefined => (navigator as { locks?: LockManager }).locks;

/** Holds `name` together with other tabs until the returned function runs. */
function holdShared(locks: LockManager, name: string): () => void {
  const done = new AbortController();
  const isDone = new Promise<void>((resolve) => {
    done.signal.addEventListener('abort', () => {
      resolve();
    });
  });
  locks.request(name, { mode: 'shared', signal: done.signal }, () => isDone).catch(() => undefined);
  return () => {
    done.abort();
  };
}

/** The shared locks that some tab holds or is about to get. */
async function sharedLocks(locks: LockManager): Promise<ReadonlySet<string | undefined>> {
  const { held = [], pending = [] } = await locks.query();
  return new Set([...held, ...pending].filter(({ mode }) => mode === 'shared').map(({ name }) => name));
}

let runningCalls = 0;
let endVisibleWork: (() => void) | undefined;
function followVisibleWork(): void {
  const locks = lockManager();
  if (locks && runningCalls > 0 && isVisible()) endVisibleWork ??= holdShared(locks, VISIBLE_WORK_LOCK);
  else {
    endVisibleWork?.();
    endVisibleWork = undefined;
  }
}

/** Tells the hidden tabs to wait while this tab is visible, from the moment that a call is asked for until its answer. */
export async function asWorkOfTab<T>(call: () => Promise<T>): Promise<T> {
  if (runningCalls++ === 0) document.addEventListener('visibilitychange', followVisibleWork);
  followVisibleWork();
  try {
    return await call();
  } finally {
    setTimeout(() => {
      if (--runningCalls === 0) document.removeEventListener('visibilitychange', followVisibleWork);
      followVisibleWork();
    }, WORK_PAUSE_MS);
  }
}

export interface TurnOptions {
  readonly signal?: AbortSignal | undefined;
  /** Goes before every other call, also from a hidden tab: the person waits for a verdict. */
  readonly isUrgent?: boolean | undefined;
  /** Runs when the turn has come. When it rejects, the call is not sent and the next one has its turn at once. */
  readonly beforeSend?: (() => Promise<void>) | undefined;
}

type Attempt = 'sent' | 'again' | 'hangs';

/**
 * Resolves when this tab may send a call, which must then leave at once. Rejects when `signal` aborts first. The lock
 * stays held for the interval after the call, whatever the answer does.
 */
export async function waitForTurn({ signal, isUrgent = false, beforeSend }: TurnOptions): Promise<void> {
  const locks = lockManager();
  if (!locks) {
    if (!signal?.aborted) await waitOutInterval();
    signal?.throwIfAborted();
    await beforeSend?.();
    noteCallSent();
    return;
  }
  const askedAfter = lastSentAt();
  let hasLetPass = false;

  /** True when this call gives the turn back. Between visible tabs once at most, so they alternate. */
  const letsPass = async (mayStillWait: boolean): Promise<boolean> => {
    if (isUrgent) return false;
    const waiting = await sharedLocks(locks);
    if (!isVisible()) return mayStillWait && (waiting.has(VISIBLE_WORK_LOCK) || waiting.has(URGENT_WAITS_LOCK));
    if (hasLetPass) return false;
    const isFocusedFirst = !document.hasFocus() && lastSentAt() === askedAfter && waiting.has(FOCUSED_WAITS_LOCK);
    hasLetPass = isFocusedFirst || waiting.has(URGENT_WAITS_LOCK);
    return hasLetPass;
  };

  const attempt = (steal: boolean): Promise<Attempt> => {
    const asHiddenTab = !isUrgent && !isVisible();
    const patienceMs = asHiddenTab ? HIDDEN_PATIENCE_MS : VISIBLE_PATIENCE_MS;
    const askedAt = Date.now();
    const left = new AbortController();
    const leave = (): void => {
      left.abort();
    };
    const either = signal ? AbortSignal.any([left.signal, signal]) : left.signal;
    const options: LockOptions = steal ? { steal: true } : { signal: either };
    return new Promise((resolve, reject) => {
      const patience = setInterval(() => {
        if (Date.now() - Math.max(askedAt, lastSentAt()) < patienceMs) return;
        resolve('hangs');
        leave();
      }, patienceMs);
      // A tab that the person opens or leaves while it waits asks again in its new place.
      if (!isUrgent) document.addEventListener('visibilitychange', leave);
      const keepPlace = (): void => {
        clearInterval(patience);
        document.removeEventListener('visibilitychange', leave);
      };
      /** Resolves with true when this call gave its turn back. */
      const takeTurn = (mayStillWait: boolean): Promise<boolean> =>
        locks.request(API_LOCK, options, async () => {
          await waitOutInterval();
          const givesBack = await letsPass(mayStillWait);
          if (either.aborted || givesBack) return givesBack;
          try {
            await beforeSend?.();
          } catch (error) {
            reject(error instanceof Error ? error : new Error(String(error)));
            return false;
          }
          if (left.signal.aborted) return false;
          keepPlace();
          noteCallSent();
          resolve('sent');
          await sleep(MIN_INTERVAL_MS);
          return false;
        });
      const takeHiddenTurn = async (): Promise<void> => {
        const stopWaiting = new AbortController();
        const limit = setTimeout(() => {
          stopWaiting.abort();
        }, HIDDEN_WAIT_MS);
        const noVisibleWork = { signal: AbortSignal.any([stopWaiting.signal, either]) };
        try {
          let gaveBack = true;
          while (gaveBack && !either.aborted) {
            // Granted when no visible tab works.
            await locks.request(VISIBLE_WORK_LOCK, noVisibleWork, () => undefined).catch(() => undefined);
            // Outside the lock, because a visible tab that asks now must not wait for the late timer of a hidden one.
            await sleep(intervalLeftMs());
            gaveBack = await takeTurn(!stopWaiting.signal.aborted);
          }
        } finally {
          clearTimeout(limit);
        }
      };
      const asked = asHiddenTab ? locks.request(HIDDEN_TABS_LOCK, options, takeHiddenTurn) : takeTurn(false);
      asked
        // This tab left the queue, or another tab took the turn. A call that was sent goes on.
        .catch(leave)
        .finally(() => {
          keepPlace();
          resolve('again');
        });
    });
  };

  const waitsFirst = isUrgent ? URGENT_WAITS_LOCK : isVisible() && document.hasFocus() ? FOCUSED_WAITS_LOCK : null;
  const stopWaitingFirst = waitsFirst && holdShared(locks, waitsFirst);
  try {
    let last: Attempt = 'again';
    while (last !== 'sent') {
      signal?.throwIfAborted();
      last = await attempt(last === 'hangs');
    }
  } finally {
    stopWaitingFirst?.();
  }
}
