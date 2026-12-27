import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { isExtensionGone } from '@/core/features/extension-context';
import { getRatingHistory } from '@/platforms/codeforces/api/queries';
import { onOwnRatingChanged, savedOwnRating } from '@/platforms/codeforces/own-rating';
import { onPageEvent } from '@/platforms/codeforces/page-events';
import { whenIdleFor } from '@/platforms/codeforces/person-idle';
import { ratingOnPage } from '@/platforms/codeforces/promotion/page-rating';
import {
  firstRecord,
  mayBePromoted,
  type Promotion,
  promotionOf,
  type RankRecord,
} from '@/platforms/codeforces/promotion/rank-record';
import { changeRankRecord, readRankRecord } from '@/platforms/codeforces/promotion/record-store';
import { currentReplay, loadRankUpScript, readReplay, setReplayRecord } from '@/platforms/codeforces/promotion/replay';
import { openShareCard } from '@/platforms/codeforces/promotion/share-api';
import { currentHandle } from '@/platforms/codeforces/session';
import { getSettings } from '@/settings/settings';

import { isCalmMoment, isPageCalm } from './calm-page';

/**
 * Classic shows only layers that the person opens (invariant a). A promotion is noted in silence there, so it does not
 * open later in another look either; the search plays it. The page tells, not the settings: a flag can switch the look
 * off. Classic has a mode as well, but no theme.
 */
const isDrawnInClassic = (): boolean => !document.documentElement.dataset.ocTheme;

/** The page belongs to the person first: the moment waits until they have touched nothing for this long. */
const IDLE_MS = 1200;

async function openMoment(
  handle: string,
  promotion: Promotion,
  isReplay: boolean,
  record: RankRecord | null,
): Promise<() => void> {
  const [settings, script] = await Promise.all([getSettings(), loadRankUpScript()]);
  const rating = ratingOnPage(handle) ?? savedOwnRating(handle);
  return script.prepare({
    promotion,
    handle,
    isReplay,
    isPast: isReplay && rating !== null && rating !== promotion.now,
    // A browser plays no sound before a press, so the first showing is always silent.
    startsWithSound: isReplay && (record?.withSound ?? settings.soundEnabled),
    soundVolume: settings.soundVolume,
    share: () => openShareCard({ promotion, handle }),
    onSoundChange(withSound) {
      if (isExtensionGone()) return;
      void changeRankRecord(handle, (stored) => stored && { ...stored, withSound });
    },
    onClose() {
      isOpen = false;
    },
  });
}

let isOpen = false;

async function playAgain(handle: string): Promise<void> {
  const replay = currentReplay();
  if (!replay || isOpen) return;
  isOpen = true;
  try {
    const { promotion } = replay;
    const show = await openMoment(handle, promotion, true, await readRankRecord(handle));
    show();
    if (promotion.relived) return;
    const last: Promotion = { ...promotion, relived: true };
    await changeRankRecord(handle, (stored) => {
      if (!stored) return null;
      const next = { ...stored, last };
      setReplayRecord(next);
      return next;
    });
  } catch (error) {
    isOpen = false;
    throw error;
  }
}

/** Compares the known rating with the record, and celebrates a new rank once. */
async function lookForPromotion(handle: string): Promise<void> {
  const known = ratingOnPage(handle) ?? savedOwnRating(handle);
  if (known === null || isOpen) return;
  // Codeforces gives an unrated person no number, which Overclock keeps as 0.
  const rating = known === 0 ? null : known;
  const record = await readRankRecord(handle);
  if (!record) {
    await changeRankRecord(handle, (stored) => stored ?? firstRecord(rating, null, Math.floor(Date.now() / 1000)));
    return;
  }
  if (!mayBePromoted(record, rating)) return;

  const { value: history } = await getRatingHistory(handle);
  const { show } = promotionOf(record, history, Date.now());
  const isOn = (await getSettings()).rankUpMoment;
  const opens = show !== null && isOn && !isDrawnInClassic();
  let open: (() => void) | null = null;
  if (opens) {
    await whenIdleFor(IDLE_MS);
    if (!(await isCalmMoment())) return;
    open = await openMoment(handle, show, false, record);
    if (!isPageCalm()) return;
  }
  // Another tab or computer may have been first, so the record decides again under its lock.
  let isMine = false as boolean;
  await changeRankRecord(handle, (stored) => {
    if (!stored) return null;
    // With the setting off nothing is loud: a showing long ago leaves only the quiet entries.
    const { record: next, show: mine } = promotionOf(stored, history, isOn ? Date.now() : 0);
    if (next === stored) return null;
    isMine = mine !== null;
    setReplayRecord(next);
    return next;
  });
  if (!isMine || !open) return;
  isOpen = true;
  open();
}

/** The look waits for the person and for Codeforces, and an update can come meanwhile. The next page looks again. */
async function lookUnlessGone(handle: string): Promise<void> {
  try {
    await lookForPromotion(handle);
  } catch (error) {
    if (!isExtensionGone()) throw error;
  }
}

/**
 * The rank up moment: after a contest that brought the person a new rank, the next calm page shows it once over the
 * whole window. The page behind stays as it is. The scene is a script of its own, loaded only for this.
 */
export const rankUp: ContentFeature = {
  name: 'rank-up',
  topFrameOnly: true,
  matches: () => true,
  async start() {
    await whenDocumentReady();
    const handle = currentHandle();
    if (!handle) return;
    onPageEvent('oc-relive-promotion', () => void playAgain(handle));
    await readReplay(handle);
    onOwnRatingChanged(() => void lookUnlessGone(handle));
    await lookUnlessGone(handle);
  },
};
