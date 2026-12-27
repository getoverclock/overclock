import { browser } from 'wxt/browser';

import { savedOwnRating } from '@/platforms/codeforces/own-rating';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { loadTabScript } from '@/platforms/codeforces/tab-scripts';

import type { RankUpScript } from './moment-api';
import { ratingOnPage } from './page-rating';
import { type Promotion, type RankRecord, REPLAY_BUTTON_MS, replayPlace } from './rank-record';
import { readRankRecord } from './record-store';

/** The site's own `localStorage`, because the profile card is drawn before `storage.sync` can answer. */
const BUTTON_DUE_KEY = 'oc-replay-button-until';

let owner = '';
let record: RankRecord | null = null;
let reading: Promise<void> | null = null;

function rememberWhetherButtonIsDue(): void {
  const replay = currentReplay();
  try {
    if (replay?.place === 'button') {
      const until = replay.promotion.shownAt + REPLAY_BUTTON_MS;
      localStorage.setItem(BUTTON_DUE_KEY, `${owner.toLowerCase()}:${String(until)}`);
    } else localStorage.removeItem(BUTTON_DUE_KEY);
  } catch {
    // The site may block storage; the replay is then in the menus only.
  }
}

/** True when an earlier page saw that the profile card of `handle` has the loud button, so its place is kept. */
export function isReplayButtonDue(handle: string): boolean {
  try {
    const [person, until] = localStorage.getItem(BUTTON_DUE_KEY)?.split(':') ?? [];
    return handle !== '' && person === handle.toLowerCase() && Date.now() < Number(until);
  } catch {
    return false;
  }
}

/** Clear cached data can be pressed in the popup or in another tab while this page is open. */
function forgetClearedRecord(handle: string): void {
  const key = STORAGE_KEYS.rankRecord(handle);
  browser.storage.onChanged.addListener((changes, area) => {
    const change = area === 'sync' ? changes[key] : undefined;
    if (!change || change.newValue || owner !== handle) return;
    record = null;
    rememberWhetherButtonIsDue();
    emitPageEvent('oc-promotion-changed');
  });
}

/** Reads once per page which promotion the person can watch again. */
export function readReplay(handle: string): Promise<void> {
  if (owner !== handle) {
    owner = handle;
    forgetClearedRecord(handle);
    reading = readRankRecord(handle).then((stored) => {
      record = stored;
      rememberWhetherButtonIsDue();
      if (stored?.last) emitPageEvent('oc-promotion-changed');
    });
  }
  return reading ?? Promise.resolve();
}

/** Tells the menu, the profile card and the search about a record that changed on this page. */
export function setReplayRecord(next: RankRecord): void {
  record = next;
  rememberWhetherButtonIsDue();
  emitPageEvent('oc-promotion-changed');
}

/** The promotion to watch again and where it stands, as far as this page knows by now. */
export function currentReplay(): { readonly promotion: Promotion; readonly place: 'button' | 'quiet' } | null {
  if (!record?.last) return null;
  // Overclock's copy is older than the promotion for a while, so the page comes first. A rating that is not known is no
  // reason to hide the button.
  const rating = ratingOnPage(owner) ?? savedOwnRating(owner) ?? record.last.now;
  const place = replayPlace(record, rating, Date.now());
  return place === 'none' ? null : { promotion: record.last, place };
}

export async function loadRankUpScript(): Promise<RankUpScript> {
  if (!window.ocRankUp) await loadTabScript('rank-up');
  if (!window.ocRankUp) throw new Error('The rank up script did not load');
  return window.ocRankUp;
}
