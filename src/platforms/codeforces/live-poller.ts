import { type browser } from 'wxt/browser';

import { sleep } from '@/core/async/sleep';
import { OutsideTextError } from '@/core/features/error-log';
import { isExtensionGone } from '@/core/features/extension-context';
import { onStorageChanged } from '@/core/storage/storage-changes';

import { type ApiParams, callApi } from './api/client';
import type { Submission } from './api/types';
import { applyJudged, rememberFailed } from './live-judged';
import {
  isPollingTab,
  LONGEST_POLL_GAP_MS,
  pollerLockAction,
  type PollerLockEvent,
  pollGapMs,
  pollRestMs,
  waitsForOtherPoller,
} from './live-poll-rules';
import { isSentBy, type LiveState, type LiveSubmission, readLiveState, updateLiveState } from './live-submissions';
import { readCodeforcesPage } from './page-read';
import { hasAccountChanged, onAccountChanged } from './signed-in-account';
import { readNativeRow, updateFromRow } from './status-rows';
import { STORAGE_KEYS } from './storage-keys';
import { NoticeMatcher, readVerdictNotice, watchNotices } from './verdict-notice';

/** Identifies this tab among the tabs that share the polling. */
const TAB_ID = Math.random().toString(36).slice(2);
const TICK_MS = 2500;
/** Timers fire a little early or late, and a poll must not wait a whole tick for that. */
const TIMER_SLACK_MS = 250;
const PAGE_GAP_MS = 3000;
/** A person who has just submitted hears after this time that Codeforces does not answer. */
const SILENT_AFTER_MS = 5000;
/** Codeforces needs a moment before its answers list a new submission. */
const LISTED_WITHIN_MS = 15_000;
/** Another tab that polled within this time still owns the polling. */
const OWNER_TIMEOUT_MS = 7000;
/** The API allows one call per 2 seconds; a tab that just took the lock waits this long after the last poller's call. */
const POLL_GAP_MS = 2100;
/** Every Codeforces tab shares this origin, so the tab holding this Web Lock is the only one that polls. */
const POLLER_LOCK = 'overclock-live-verdict-poller';

/** A finished rejection stays this long; it backs the "View test" shortcut. */
const FAILED_KEEP_MS = 15 * 60_000;
/** A finished accept stays this long. */
const ACCEPTED_KEEP_MS = 45_000;
/** Codeforces judges even after a long breakdown. What has no verdict after a day never gets one. */
const PENDING_KEEP_MS = 24 * 60 * 60_000;

/** True when a submission need not be kept: judged long enough ago, or never judged. */
export function isLiveSubmissionExpired(submission: LiveSubmission, now: number): boolean {
  if (!submission.doneAt) return now - submission.t > PENDING_KEEP_MS;
  return now - submission.doneAt > (submission.verdict === 'OK' ? ACCEPTED_KEEP_MS : FAILED_KEEP_MS);
}

let stopRunning: (() => void) | null = null;

/** Ends the polling of this tab and hands it to another one. */
export function stopLivePoller(): void {
  stopRunning?.();
  stopRunning = null;
}

/**
 * Follows every submission of `handle` in the shared live state until Codeforces judges it, however long that takes
 * and whatever page is open. Only one tab asks at a time, for all of them; the others read the shared state. The
 * submit box and the live verdict pill both start it, so either works without the other.
 */
export async function startLivePoller(handle: string): Promise<void> {
  if (stopRunning) return;
  const listening = new AbortController();
  stopRunning = () => {
    listening.abort();
  };
  const hasStopped = (): boolean => listening.signal.aborted || isExtensionGone();
  let state = await readLiveState();
  if (listening.signal.aborted) return;
  const account = handle.toLowerCase();
  if (state.account !== account)
    state = await updateLiveState((current) => {
      current.account = account;
    });
  if (hasStopped()) return;
  const openOnes = (): LiveSubmission[] =>
    hasAccountChanged()
      ? []
      : Object.values(state.subs).filter((submission) => !submission.doneAt && isSentBy(submission, handle));

  const hasLocks = 'locks' in navigator;
  let holdsPollerLock = false;
  let releasePollerLock: (() => void) | undefined;
  let lockRound = 0;
  let queuedLock: AbortController | undefined;
  /** Waits in line for the poller lock, or with `steal` takes it from a tab that may be hidden. */
  function takePollerLock(steal: boolean): void {
    queuedLock?.abort();
    const round = ++lockRound;
    const controller = steal ? undefined : new AbortController();
    queuedLock = controller;
    navigator.locks
      .request(POLLER_LOCK, controller ? { signal: controller.signal } : { steal: true }, () => {
        if (round !== lockRound || hasStopped()) return undefined;
        queuedLock = undefined;
        holdsPollerLock = true;
        tickSafely();
        return new Promise<void>((resolve) => {
          releasePollerLock = () => {
            holdsPollerLock = false;
            releasePollerLock = undefined;
            resolve();
          };
        });
      })
      .catch(() => {
        // Another tab stole the lock, or this tab dropped its place in line.
        if (round !== lockRound || hasStopped()) return;
        holdsPollerLock = false;
        releasePollerLock = undefined;
        takePollerLock(false);
      });
  }
  function lockEvent(event: PollerLockEvent): void {
    if (!hasLocks) return;
    const action = pollerLockAction({
      event,
      visible: document.visibilityState === 'visible',
      holdsLock: holdsPollerLock,
      hasOpen: openOnes().length > 0,
    });
    if (action === 'steal') takePollerLock(true);
    else if (action === 'release') {
      releasePollerLock?.();
      takePollerLock(false);
    }
  }
  const { signal } = listening;
  document.addEventListener(
    'visibilitychange',
    () => {
      lockEvent(document.visibilityState === 'visible' ? 'visible' : 'hidden');
    },
    { signal },
  );
  window.addEventListener(
    'focus',
    () => {
      lockEvent('focus');
    },
    { signal },
  );
  if (hasLocks) takePollerLock(false);
  signal.addEventListener(
    'abort',
    onAccountChanged(() => releasePollerLock?.()),
  );

  const save = async (mutate: (state: LiveState) => void): Promise<void> => {
    state = await updateLiveState(mutate);
  };

  let pollRunning = false;
  let ticksWhilePolling = 0;
  /** When the request left that Codeforces has not answered. */
  let waitsForAnswerSince: number | null = null;
  let restUntil = 0;
  let lastPollAt = 0;
  let failuresInRow = 0;

  /** `isPulled`: a notice says that a verdict is there, so the next poll does not wait for its time. */
  async function tick(isPulled = false): Promise<void> {
    const now = Date.now();
    const expired = Object.keys(state.subs).filter((id) => {
      const submission = state.subs[id];
      return submission && isLiveSubmissionExpired(submission, now);
    });
    if (expired.length) {
      await save((current) => {
        for (const id of expired) Reflect.deleteProperty(current.subs, id);
      });
    }
    if (pollRunning) {
      ticksWhilePolling++;
      if (waitsForAnswerSince !== null && now - waitsForAnswerSince > SILENT_AFTER_MS && !state.isSilent)
        await save((current) => {
          current.isSilent = true;
        });
      return;
    }
    // After the clock was set back both times lie in the future, and must not stop the polling until then.
    if (now < restUntil && restUntil - now <= LONGEST_POLL_GAP_MS) return;
    const open = openOnes();
    if (!open.length) return;
    const gapMs = pollGapMs(now - Math.max(...open.map((submission) => submission.t)), {
      hidden: document.visibilityState !== 'visible',
      page: open.some((submission) => submission.byPage),
      unlisted: open.every((submission) => submission.unlisted),
    });
    if (!isPulled && now >= lastPollAt && now - lastPollAt < gapMs - TIMER_SLACK_MS) return;
    const polling = isPollingTab(
      { hasLocks, holdsLock: holdsPollerLock, owner: state.owner, tabId: TAB_ID },
      now,
      OWNER_TIMEOUT_MS,
    );
    if (!polling || waitsForOtherPoller(state.owner, TAB_ID, now, POLL_GAP_MS)) return;
    pollRunning = true;
    ticksWhilePolling = 0;
    lastPollAt = now;
    try {
      await save((current) => {
        current.owner = { who: TAB_ID, t: now };
      });
      const slowestMs = await pollVerdicts(open);
      failuresInRow = slowestMs === null ? failuresInRow + 1 : 0;
      const restMs = pollRestMs(slowestMs ?? 0, failuresInRow);
      restUntil = Date.now() + restMs;
      const isSilent = failuresInRow > 0;
      if (restMs || isSilent !== !!state.isSilent) {
        await save((current) => {
          // A tab that takes over rests as long as this one would.
          if (restMs) current.owner = { who: TAB_ID, t: restUntil };
          current.isSilent = isSilent;
        });
      }
    } finally {
      pollRunning = false;
    }
    // The answer took longer than one interval. The API client keeps the calls apart.
    if (ticksWhilePolling > 0 && !hasStopped()) await tick();
  }
  function tickSafely(isPulled = false): void {
    tick(isPulled).catch((error: unknown) => {
      if (!isExtensionGone()) throw error;
    });
  }

  async function saveJudged(submissions: readonly Submission[]): Promise<void> {
    let failed: LiveSubmission[] = [];
    await save((current) => {
      failed = applyJudged(current, submissions, Date.now());
      current.owner = { who: TAB_ID, t: Date.now() };
    });
    await rememberFailed(failed);
  }

  /**
   * Asks for the verdicts of `open` and saves each answer as it comes. Returns how long the slowest answer took, or
   * `null` when Codeforces did not answer.
   */
  async function pollVerdicts(open: readonly LiveSubmission[]): Promise<number | null> {
    let slowestMs = 0;
    const listed = new Set<string>();
    const readAnswer = async <T>(read: (onSent: () => void) => Promise<T>): Promise<T> => {
      let sentAt = Date.now();
      try {
        return await read(() => {
          sentAt = Date.now();
          waitsForAnswerSince = sentAt;
        });
      } finally {
        waitsForAnswerSince = null;
        slowestMs = Math.max(slowestMs, Date.now() - sentAt);
      }
    };
    /** False when Codeforces answers that it refuses the question. That says nothing about its health. */
    const askApi = async (method: 'user.status' | 'contest.status', params: ApiParams): Promise<boolean> => {
      let submissions: readonly Submission[];
      try {
        // The poll itself asks again, so a failure is known at once.
        submissions = await readAnswer((onSent) => callApi(method, params, { onSent, askedBy: 'verdict' }));
      } catch (error) {
        if (error instanceof OutsideTextError) return false;
        throw error;
      }
      for (const { id } of submissions) listed.add(String(id));
      await saveJudged(submissions);
      return true;
    };
    const pages = new Set(open.flatMap(({ byPage, listPage }) => (byPage && listPage ? [listPage] : [])));
    const asked = open.filter((submission) => !submission.byPage);
    try {
      const apiAnswers = asked.length > 0 && (await askApi('user.status', { handle, from: 1, count: 15 }));
      for (const { id, cid, listPage, t } of asked) {
        if (listed.has(String(id)) || !cid) continue;
        const knowsContest = await askApi('contest.status', { contestId: cid, handle, from: 1, count: 100 });
        if (listed.has(String(id)) || !listPage) continue;
        if (!knowsContest && apiAnswers)
          await save((current) => {
            const followed = current.subs[String(id)];
            if (followed) followed.byPage = true;
          });
        if (!knowsContest || Date.now() - t > LISTED_WITHIN_MS) pages.add(listPage);
      }
      let isFirst = !asked.length;
      for (const page of pages) {
        // Codeforces allows one background request in 3 seconds.
        if (!isFirst) await sleep(PAGE_GAP_MS);
        isFirst = false;
        const html = await readAnswer((onSent) => {
          onSent();
          return readCodeforcesPage(page, 'class="status-frame-datatable"', { askedBy: 'verdict' });
        });
        for (const id of await saveRows(html)) listed.add(id);
      }
    } catch (error) {
      if (isExtensionGone()) throw error;
      return null;
    }
    const isUnlisted = (submission: LiveSubmission): boolean =>
      !listed.has(String(submission.id)) && Date.now() - submission.t > LISTED_WITHIN_MS;
    if (open.some((submission) => isUnlisted(submission) !== !!submission.unlisted))
      await save((current) => {
        for (const submission of open) {
          const followed = current.subs[String(submission.id)];
          if (!followed) continue;
          if (isUnlisted(submission)) followed.unlisted = true;
          else delete followed.unlisted;
        }
      });
    return slowestMs;
  }

  /** Saves the verdicts that the person's own list of submissions shows and returns the ids in it, for a contest that the API does not know. */
  async function saveRows(html: string): Promise<string[]> {
    const failed: LiveSubmission[] = [];
    const page = new DOMParser().parseFromString(html, 'text/html');
    const rows = [...page.querySelectorAll('tr[data-submission-id]')].map(readNativeRow).filter((row) => row !== null);
    await save((current) => {
      for (const row of rows) {
        const followed = current.subs[row.id];
        const update = followed && updateFromRow(followed, row, Date.now());
        if (!update) continue;
        Object.assign(followed, update);
        if (followed.doneAt && followed.verdict !== 'OK') failed.push({ ...followed });
      }
      current.owner = { who: TAB_ID, t: Date.now() };
    });
    await rememberFailed(failed);
    return rows.map((row) => row.id);
  }

  const matcher = new NoticeMatcher();
  let stopWatchingNotices: (() => void) | undefined;
  let pulledPoll: ReturnType<typeof setTimeout> | undefined;
  function readNotice(text: string): void {
    const open = openOnes();
    const notice = readVerdictNotice(text);
    if (!notice || !open.length) return;
    if (notice !== 'ask') matcher.match(notice, open);
    // The page that a group needs is a background request, which keeps its own time.
    if (document.visibilityState !== 'visible' || open.some((submission) => submission.byPage)) return;
    clearTimeout(pulledPoll);
    const waitMs = Math.max(0, Math.min(lastPollAt + POLL_GAP_MS - Date.now(), POLL_GAP_MS));
    pulledPoll = setTimeout(() => {
      if (!hasStopped() && document.visibilityState === 'visible') tickSafely(true);
    }, waitMs);
  }
  /** Notices matter only while a submission waits for its verdict. */
  function followNotices(): void {
    matcher.followJudged(Object.values(state.subs).filter((submission) => isSentBy(submission, handle)));
    if (openOnes().length) stopWatchingNotices ??= watchNotices(readNotice);
    else {
      stopWatchingNotices?.();
      stopWatchingNotices = undefined;
    }
  }

  const followState: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
    const change = changes[STORAGE_KEYS.liveVerdicts];
    if (area !== 'local' || !change) return;
    const before = state.subs;
    state = (change.newValue as LiveState | undefined) ?? { subs: {}, owner: null };
    followNotices();
    if (!openOnes().some((submission) => !before[String(submission.id)])) return;
    if (document.hasFocus()) lockEvent('submitted');
    tickSafely();
  };
  const stopFollowing = onStorageChanged(followState);
  const timer = setInterval(() => {
    if (isExtensionGone()) stopLivePoller();
    else tickSafely();
  }, TICK_MS);
  stopRunning = () => {
    listening.abort();
    clearInterval(timer);
    clearTimeout(pulledPoll);
    stopWatchingNotices?.();
    queuedLock?.abort();
    releasePollerLock?.();
    stopFollowing();
  };
  followNotices();
  lockEvent('start');
  tickSafely();
}
