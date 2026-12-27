/**
 * Everything Overclock keeps, in one place: what each key holds, and what ends it. `stored-data.test.ts` fails when code
 * writes a key that is missing here. A key is written with `*` for a part that differs, such as a problem.
 */

import { browser } from 'wxt/browser';

import { storedKeys } from '@/core/storage/stored-groups';

import { STORAGE_KEYS } from './storage-keys';

/** What a person made. Only that person deletes it: no cleanup and no Clear button may touch it. */
interface OwnWork {
  readonly kind: 'work';
}

/** What goes by itself, with the rule that ends it or keeps it small. */
interface Passing {
  /**
   * `cache` can be read again from Codeforces, and Clear cached data deletes it. `state` is a small note of Overclock to
   * itself. `copy` repeats a setting, for a page that draws before extension storage answers.
   */
  readonly kind: 'cache' | 'state' | 'copy';
  readonly ends: string;
}

const ONE_VALUE = 'one value, replaced';

/** Families in the site's storage that get one key for each contest a person opens. Each keeps its newest keys. */
const KEYS_PER_CONTEST = ['oc-contest-debrief:', 'oc-contest-unrated:'];
const MOST_CONTESTS = 100;

/** `storage.local`, `storage.sync` and `storage.session` of the extension. */
export const EXTENSION_DATA: Readonly<Record<string, OwnWork | Passing>> = {
  'note:*': { kind: 'work' },
  noteReviews: { kind: 'work' },
  'timer:*': { kind: 'work' },
  'draft:*': { kind: 'work' },
  'kept:*': { kind: 'work' },
  userThemes: { kind: 'work' },
  settings: { kind: 'work' },
  /** In `storage.sync`, so that no second computer celebrates the same rank. */
  'rankRecord:*': { kind: 'state', ends: 'one per account of the person, or Clear cached data' },
  shareCard: { kind: 'state', ends: ONE_VALUE },
  'shareCardTurnedOn:*': { kind: 'state', ends: 'one per account of the person' },
  'acceptedDraft:*': { kind: 'state', ends: 'one id and handle per draft that was accepted' },
  'draftOwner:*': { kind: 'state', ends: 'one handle per draft of version 1 or 2; goes with the draft' },
  'openSubmit:*': {
    kind: 'state',
    ends: 'one per submit without an answer, until the answer, the next press or the daily cleanup after a day',
  },
  // The store build may not hold these two names (tools/build/store-build.ts).
  ...(import.meta.env.OC_EDITOR_SUBMIT ? { editorSubmit: { kind: 'work' } as const } : {}),
  /** Kept for 30 days only, which the privacy texts promise, with a Delete button of its own. */
  'keptComment:*': { kind: 'state', ends: '30 days, daily cleanup' },
  'olderComment:*': { kind: 'state', ends: '30 days and the newest 20, daily cleanup' },
  'cache:*': { kind: 'cache', ends: '7 days, or the time to live when longer, daily cleanup' },
  people: { kind: 'cache', ends: '2,000 visited and 500 looked up; 30 days unused, daily cleanup' },
  peoplePictures: { kind: 'cache', ends: 'one per friend; goes with people' },
  organizationIndex: { kind: 'cache', ends: `${ONE_VALUE}; goes with people` },
  writerCards: { kind: 'cache', ends: '30 days each, daily cleanup' },
  seenPosts: { kind: 'cache', ends: 'the newest 50' },
  homeVisit: { kind: 'cache', ends: ONE_VALUE },
  'today2:*': { kind: 'state', ends: 'the day, daily cleanup' },
  'ability:*': { kind: 'state', ends: 'one per account of the person' },
  recent: { kind: 'state', ends: 'the newest 20' },
  lastFail: { kind: 'state', ends: ONE_VALUE },
  submissionReads: { kind: 'state', ends: 'one hour, at most 40' },
  live: { kind: 'state', ends: 'one day' },
  verdictSounds: { kind: 'state', ends: 'the newest, dropped on each write' },
  contestSounds: { kind: 'state', ends: 'one hour, dropped on each write' },
  noteFolds: { kind: 'state', ends: '6 hours, dropped on each write' },
  closedFriendGroups: { kind: 'state', ends: 'one list per way of grouping' },
  practiceChoices: { kind: 'state', ends: '90 days, daily cleanup' },
  practiceUi: { kind: 'state', ends: ONE_VALUE },
  unsentFavourite: { kind: 'state', ends: 'the next page' },
  homeMarkDrawing: { kind: 'state', ends: ONE_VALUE },
  fullScreenHints: { kind: 'state', ends: ONE_VALUE },
  leftZen: { kind: 'state', ends: ONE_VALUE },
  cleanedAt: { kind: 'state', ends: ONE_VALUE },
  telemetry: { kind: 'state', ends: 'the days not yet sent' },
  pause: { kind: 'state', ends: 'the end of the pause' },
  remoteFlags: { kind: 'state', ends: ONE_VALUE },
  /** The pictures themselves are in the Cache Storage of the extension. */
  picturePacks: { kind: 'state', ends: 'one per pack' },
  pictureOfferClosed: { kind: 'state', ends: ONE_VALUE },
  /** `storage.session`, which ends with the browser. */
  ...(import.meta.env.OC_EDITOR_SUBMIT ? { editorSubmitWaiting: { kind: 'state', ends: '10 minutes' } as const } : {}),
  verdictBadge: { kind: 'state', ends: 'the browser session' },
  verdictNotifications: { kind: 'state', ends: 'the browser session' },
  'stateBeforeFullScreen:*': { kind: 'state', ends: 'the full screen, or the browser session' },
};

/**
 * `localStorage` and `sessionStorage` of the site, whose 5 MB Codeforces needs too: nothing here may grow for ever.
 * Only tests may read this list: it names keys of development builds, which `release:verify` allows in no package.
 */
export const PAGE_DATA: Readonly<Record<string, Passing>> = {
  'oc-theme': { kind: 'copy', ends: ONE_VALUE },
  'oc-theme-auto': { kind: 'copy', ends: ONE_VALUE },
  'oc-user-themes': { kind: 'copy', ends: 'as many as the person has' },
  'oc-ds': { kind: 'copy', ends: ONE_VALUE },
  'oc-bar-style': { kind: 'copy', ends: ONE_VALUE },
  'oc-reading': { kind: 'copy', ends: ONE_VALUE },
  'oc-problem-id': { kind: 'copy', ends: ONE_VALUE },
  'oc-problem-rows': { kind: 'copy', ends: ONE_VALUE },
  'oc-problem-layout': { kind: 'copy', ends: ONE_VALUE },
  'oc-desk-ratio': { kind: 'copy', ends: ONE_VALUE },
  'oc-bench-ratio': { kind: 'copy', ends: ONE_VALUE },
  'oc-samples-ratio': { kind: 'copy', ends: ONE_VALUE },
  'oc-problem-list-settings': { kind: 'copy', ends: ONE_VALUE },
  'oc-profile-layout': { kind: 'copy', ends: ONE_VALUE },
  'oc-contests-layout': { kind: 'copy', ends: ONE_VALUE },
  'oc-table-columns': { kind: 'copy', ends: 'one row per kind of table' },
  'oc-table-columns-unsaved': { kind: 'copy', ends: ONE_VALUE },
  'oc-sheet-width:*': { kind: 'copy', ends: 'one per side sheet' },
  'oc-favourite-icon': { kind: 'copy', ends: ONE_VALUE },
  'oc-new-entry-link': { kind: 'state', ends: ONE_VALUE },
  'oc-friend-marks-off': { kind: 'copy', ends: ONE_VALUE },
  'oc-palette-off': { kind: 'copy', ends: ONE_VALUE },
  'oc-place-pictures-off': { kind: 'copy', ends: ONE_VALUE },
  'oc-organization-card-off': { kind: 'copy', ends: ONE_VALUE },
  'oc-zen': { kind: 'copy', ends: ONE_VALUE },
  'oc-paused': { kind: 'copy', ends: ONE_VALUE },
  'oc-flags': { kind: 'copy', ends: ONE_VALUE },
  'oc-picture-packs': { kind: 'copy', ends: 'the names of the packs that are here' },
  'oc-api-sent-at': { kind: 'state', ends: ONE_VALUE },
  'oc-request-rest': { kind: 'state', ends: 'the next answer' },
  'oc-background-at': { kind: 'state', ends: ONE_VALUE },
  'oc-code-size': { kind: 'state', ends: ONE_VALUE },
  'oc-bar-handle': { kind: 'state', ends: ONE_VALUE },
  'oc-friend-list': { kind: 'state', ends: ONE_VALUE },
  'oc-friends-page': { kind: 'state', ends: ONE_VALUE },
  'oc-last-contest': { kind: 'state', ends: ONE_VALUE },
  'oc-own-rating': { kind: 'state', ends: ONE_VALUE },
  'oc-replay-button-until': { kind: 'state', ends: '3 days after a promotion, at the next page' },
  'oc-has-ability': { kind: 'state', ends: ONE_VALUE },
  'oc-registered-contests': { kind: 'state', ends: 'the newest' },
  'oc-contest-plans': { kind: 'state', ends: 'the 20 newest contests' },
  'oc-contest-ends-at': { kind: 'state', ends: ONE_VALUE },
  'oc-round-times': { kind: 'state', ends: 'the end of each round' },
  'oc-virtual-run-ends-at': { kind: 'state', ends: ONE_VALUE },
  'oc-contest-grid': { kind: 'state', ends: ONE_VALUE },
  'oc-own-places': { kind: 'state', ends: ONE_VALUE },
  'oc-ratings-countries': { kind: 'state', ends: 'one per country' },
  'oc-ratings-cities': { kind: 'state', ends: 'one name per city with a rating list' },
  'oc-ratings-places': { kind: 'state', ends: 'the 20 visited last' },
  'oc-aside-open:*': { kind: 'state', ends: 'one per box that folds' },
  'oc-contest-debrief:*': { kind: 'state', ends: 'the 100 newest contests' },
  'oc-contest-unrated:*': { kind: 'state', ends: 'the 100 newest contests' },
  /** `sessionStorage`, which ends with the tab. */
  'oc-contest-clock:*': { kind: 'state', ends: 'the tab' },
  'oc-contest-rank:*': { kind: 'state', ends: 'the tab' },
  'oc-popup-text:*': { kind: 'state', ends: 'the post of the text, an empty text, or the tab' },
  'oc-timer-for-reload:*': { kind: 'state', ends: 'the next load of the page, or the tab' },
  'oc-code-for-reload:*': { kind: 'state', ends: 'the next load of the page, or the tab' },
  'oc-note-for-reload:*': { kind: 'state', ends: 'the next load of any page, or the tab' },
  'oc-comment-for-reload:*': { kind: 'state', ends: 'the next load of any page, or the tab' },
  'oc-comment-posted': { kind: 'state', ends: 'the next load of the page, or the tab' },
  'oc-practice-scroll': { kind: 'state', ends: 'the tab' },
  'oc-import-result': { kind: 'state', ends: 'the next draw of the popup' },
  /** Pins of a development build. */
  'oc-dev-*': { kind: 'state', ends: 'the tab' },
};

/** The entry of `data` for a stored key, or undefined for a key that Overclock does not know. */
export function registeredKey(data: Readonly<Record<string, unknown>>, key: string): string | undefined {
  if (Object.hasOwn(data, key)) return key;
  return Object.keys(data).find((pattern) => pattern.endsWith('*') && key.startsWith(pattern.slice(0, -1)));
}

function kindOf(key: string): (OwnWork | Passing)['kind'] | undefined {
  return EXTENSION_DATA[registeredKey(EXTENSION_DATA, key) ?? '']?.kind;
}

/** True for a key of `storage.local` that Clear cached data deletes, because the next visit reads it again. */
export const isCachedData = (key: string): boolean => kindOf(key) === 'cache';

/** True for a key of `storage.local` that holds what the person made, without the comments that end after 30 days. */
export const isOwnWork = (key: string): boolean => kindOf(key) === 'work';

/**
 * What Clear cached data does. Nothing that the person made goes. The promotion for the replay goes too, in every
 * browser that Chrome sync joins: the next page saves the present rank again, so no rank is celebrated twice.
 */
export async function clearCachedData(): Promise<void> {
  await browser.storage.local.remove(await storedKeys(isCachedData));
  const synced = Object.keys(await browser.storage.sync.get(null));
  await browser.storage.sync.remove(synced.filter((key) => key.startsWith(STORAGE_KEYS.rankRecord(''))));
}

/**
 * Deletes the oldest keys of each family that grows with the contests a person opens. Ids of contests grow with time, so
 * the highest are the newest. An open page only draws a moment later without such a key.
 */
export function trimPageStorage(storage: Storage): void {
  const keys = Object.keys(storage);
  for (const prefix of KEYS_PER_CONTEST)
    keys
      .filter((key) => key.startsWith(prefix))
      .sort((a, b) => Number(b.slice(prefix.length)) - Number(a.slice(prefix.length)))
      .slice(MOST_CONTESTS)
      .forEach((key) => {
        storage.removeItem(key);
      });
}

/** Runs {@link trimPageStorage} once the page is loaded and idle. */
export function startPageStorageTrim(): void {
  const trim = (): void => {
    try {
      trimPageStorage(localStorage);
    } catch {
      // The site may block storage; then there is nothing to trim.
    }
  };
  addEventListener('load', () => requestIdleCallback(trim), { once: true });
}
