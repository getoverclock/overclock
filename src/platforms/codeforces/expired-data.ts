import { browser } from 'wxt/browser';

import { logError } from '@/core/features/error-log';
import { deleteExpiredCacheEntries, isCacheStorageKey } from '@/core/storage/cache';
import { storedKeys } from '@/core/storage/stored-groups';

import { deleteExpiredKeptComments } from './kept-comments';
import { deleteOldOpenSubmits } from './open-submit';
import { deleteExpiredPeople } from './people/people-store';
import { deleteExpiredWriterCards } from './people/writer-cards';
import { deleteOldPracticeChoices } from './practice/practice-choices';
import { CODEFORCES_PAGES } from './site-pages';
import { STORAGE_KEYS } from './storage-keys';

const CLEANUP_ALARM = 'oc-expired-data';
const FIRST_CLEANUP_MINUTES = 5;
const CLEANUP_PERIOD_MINUTES = 24 * 60;
const NEXT_LOOK_MINUTES = 30;
/** A browser that is never at rest, such as one left open on a contest page, is cleaned up after this long anyway. */
const LONGEST_WAIT_MS = 7 * 24 * 60 * 60_000;
const CONTEST_PAGE = /^https?:\/\/[^/]+(?:\/group\/[^/]+)?\/(?:contest|gym)\/\d/;

/** Also deletes a plan of today that names no account, as versions 1 and 2 stored it. */
async function deleteOldDayPlans(): Promise<void> {
  const today = STORAGE_KEYS.todayPlan(new Date(), '');
  const prefix = today.slice(0, today.indexOf(':') + 1);
  const old = await storedKeys((key) => key.startsWith(prefix) && (key === today || !key.startsWith(today)));
  if (old.length > 0) await browser.storage.local.remove(old);
}

const CLEANUP_STEPS: Readonly<Record<string, () => Promise<void>>> = {
  cache: deleteExpiredCacheEntries,
  people: deleteExpiredPeople,
  writers: deleteExpiredWriterCards,
  'day-plans': deleteOldDayPlans,
  'practice-choices': deleteOldPracticeChoices,
  comments: deleteExpiredKeptComments,
  'open-submits': deleteOldOpenSubmits,
};

/**
 * Deletes cached Codeforces data past its lifetime, the palette's plans of earlier days, old choices in My practice, old
 * unposted comments and old notes of a submit without an answer, one step after another. A step that fails, for example on a damaged record, stops no other.
 */
export async function deleteExpiredData(): Promise<void> {
  for (const [name, step] of Object.entries(CLEANUP_STEPS)) {
    try {
      await step();
    } catch (error) {
      logError(`cleanup-${name}`, error);
    }
  }
}

/** True while the person looks at Codeforces, or has a contest open in any window, also behind their own editor. */
async function isPersonAtWork(): Promise<boolean> {
  const tabs = await browser.tabs.query({ active: true, url: CODEFORCES_PAGES });
  if (tabs.length === 0) return false;
  if (tabs.some(({ url = '' }) => CONTEST_PAGE.test(url))) return true;
  const { focused, id } = await browser.windows.getLastFocused();
  return focused && tabs.some(({ windowId }) => windowId === id);
}

async function cleanUpAtQuietMoment(): Promise<void> {
  const key = STORAGE_KEYS.cleanedAt;
  const cleanedAt = (await browser.storage.local.get<Record<string, unknown>>(key))[key];
  const waitedMs = typeof cleanedAt === 'number' ? Date.now() - cleanedAt : 0;
  if (waitedMs < LONGEST_WAIT_MS && (await isPersonAtWork())) {
    if (typeof cleanedAt !== 'number') await browser.storage.local.set({ [key]: Date.now() });
    await browser.alarms.create(CLEANUP_ALARM, {
      delayInMinutes: NEXT_LOOK_MINUTES,
      periodInMinutes: CLEANUP_PERIOD_MINUTES,
    });
    return;
  }
  await deleteExpiredData();
  await browser.storage.local.set({ [key]: Date.now() });
}

/**
 * Runs {@link deleteExpiredData} once a day from the service worker, also when no Codeforces page is open. An update
 * drops every cached answer, because the new version may read it as another shape.
 */
export function startExpiredDataCleanup(): void {
  const logFailure = (error: unknown): void => {
    logError('cleanup', error);
  };
  browser.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
    if (reason !== 'update' || previousVersion === browser.runtime.getManifest().version) return;
    storedKeys(isCacheStorageKey)
      .then((keys) => browser.storage.local.remove(keys))
      .catch(logFailure);
  });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === CLEANUP_ALARM) cleanUpAtQuietMoment().catch(logFailure);
  });
  // Creating an alarm again restarts its wait, and the worker starts many times a day.
  browser.alarms
    .get(CLEANUP_ALARM)
    .then(async (alarm) => {
      if (alarm) return;
      await browser.alarms.create(CLEANUP_ALARM, {
        delayInMinutes: FIRST_CLEANUP_MINUTES,
        periodInMinutes: CLEANUP_PERIOD_MINUTES,
      });
    })
    .catch(logFailure);
}
