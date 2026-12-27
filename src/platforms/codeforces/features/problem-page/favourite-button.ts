import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { playSound } from '@/core/sound/sound-player';
import {
  expectFavourite,
  type KnownFavourite,
  onFavouritesLearned,
  peekFavourite,
  refreshContestFavourites,
  rememberFavourites,
  sendFavourite,
} from '@/platforms/codeforces/api/favourites';
import { peekContestInfo } from '@/platforms/codeforces/api/queries';
import { readCountdownSeconds } from '@/platforms/codeforces/contest-clock';
import { FAVOURITE_ICON_PATHS, favouriteIcon, onFavouriteIconChanged } from '@/platforms/codeforces/favourite-icon';
import { onPageEvent } from '@/platforms/codeforces/page-events';
import type { ProblemRoute } from '@/platforms/codeforces/page-routes';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { readProblemTitle } from '@/platforms/codeforces/ui/problem-title';
import { showToast, type ToastContent } from '@/platforms/codeforces/ui/toast-stack';
import type { UnsentFavourite } from '@/platforms/codeforces/unsent-favourite';

const IDLE_BEFORE_READ_MS = 3000;

/** Resolves once the page has loaded and then stayed idle for 3 seconds. */
async function whenPageIdle(): Promise<void> {
  if (document.readyState !== 'complete')
    await new Promise((resolve) => {
      addEventListener('load', resolve, { once: true });
    });
  await new Promise((resolve) => setTimeout(resolve, IDLE_BEFORE_READ_MS));
  if ('requestIdleCallback' in window) await new Promise((resolve) => requestIdleCallback(resolve));
}

/** True while the problem's contest runs: by the countdown on the page, else by the cached contest list. */
async function isContestRunning({ contestId, kind }: ProblemRoute): Promise<boolean> {
  if (readCountdownSeconds({ contestId, gym: kind === 'gym' }) !== null) return true;
  const info = (await peekContestInfo())?.value[contestId];
  if (!info) return false;
  const [lengthSeconds, startSeconds] = info;
  const now = Date.now() / 1000;
  return startSeconds <= now && now < startSeconds + lengthSeconds;
}

/** Codeforces does not list the problem, so its favourites cannot hold it. */
class NotListedError extends Error {}

/**
 * The Save button of the problem head: the problem's star in the user's Codeforces favourites. It shows the cached
 * state at once. A click fills or empties the icon at once and acts at once; the word changes only when Codeforces has
 * confirmed, and when it does not, the button goes back and says why.
 */
export function favouriteButton(problem: ProblemRoute, handle: string): HTMLButtonElement {
  let entityId: string | null = null;
  /** What Codeforces has. */
  let saved = false;
  /** What the user asked for last; differs from `saved` only while a request is on its way. */
  let wanted = false;
  let sending = false;

  const button = el('button', {
    class: 'oc-button oc-button--ghost oc-button--sm oc-favourite',
    type: 'button',
    onclick: byUser(() => {
      toggle();
    }),
  });

  const paint = (): void => {
    const label = sending
      ? wanted
        ? 'Saving to your Codeforces favourites'
        : 'Removing from your Codeforces favourites'
      : saved
        ? 'Saved in your Codeforces favourites. Click to remove it.'
        : 'Save to your Codeforces favourites';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-busy', String(sending));
    button.toggleAttribute('data-oc-saved', wanted);
    button.toggleAttribute('data-oc-confirmed', saved);
    button.querySelector('svg')?.setAttribute('fill', wanted ? 'currentColor' : 'none');
  };
  const drawIcon = (): void => {
    button.replaceChildren(
      lineIcon(FAVOURITE_ICON_PATHS[favouriteIcon()]),
      el('span', { class: 'oc-favourite__words' }, [
        el('span', { class: 'oc-favourite__save' }, 'Save'),
        el('span', { class: 'oc-favourite__saved' }, 'Saved'),
      ]),
    );
    paint();
  };

  const learn = (known: KnownFavourite): void => {
    // A request on its way for a known id decides the state itself.
    if (sending && entityId !== null) return;
    entityId = known.entityId;
    saved = known.saved ?? false;
    if (!sending) wanted = saved;
    paint();
  };
  const learnFromCache = (): Promise<void> => peekFavourite(handle, problem).then(learn, () => undefined);

  function toggle(announce = false): void {
    wanted = !wanted;
    if (sending) paint();
    else void send(announce);
  }

  /** The problem's id at Codeforces: known, or read from the contest page now, because the user is waiting for it. */
  async function findEntityId(): Promise<string> {
    await fromCache;
    if (entityId !== null) return entityId;
    const read = await refreshContestFavourites(handle, problem, { clicked: true }).catch(() => 'failed');
    const known = await peekFavourite(handle, problem);
    learn(known);
    if (known.entityId !== null) return known.entityId;
    if (read === 'failed') throw new Error('Could not reach Codeforces. Try again.');
    throw new NotListedError('Codeforces has no favourite for this problem.');
  }

  let leftWord = false;
  /** The page goes away before a request could leave: the next page says that the click did nothing. */
  const leaveWord = (): void => {
    if (entityId !== null || wanted === saved) return;
    leftWord = true;
    const unsent: UnsentFavourite = {
      href: location.pathname,
      name: readProblemTitle() || problem.key,
      save: wanted,
      at: Date.now(),
      handle,
    };
    void browser.storage.local.set({ [STORAGE_KEYS.unsentFavourite]: unsent });
  };

  async function send(announce: boolean): Promise<void> {
    sending = true;
    paint();
    addEventListener('pagehide', leaveWord);
    try {
      const id = await findEntityId();
      while (wanted !== saved) {
        const save = wanted;
        await expectFavourite(handle, problem, save).catch(() => undefined);
        await sendFavourite(id, save);
        saved = save;
        await remember(id);
      }
      playSound(saved ? 'toggle-on' : 'toggle-off');
      if (announce)
        showToast({ title: saved ? 'Saved to your Codeforces favourites' : 'Removed from your Codeforces favourites' });
    } catch (error) {
      const title = wanted ? 'Could not save to favourites' : 'Could not remove from favourites';
      wanted = saved;
      if (entityId !== null) await remember(entityId);
      playSound('action-failed');
      const action: ToastContent['action'] =
        error instanceof NotListedError ? { label: 'Open contest', href: problem.basePath } : undefined;
      showToast({ title, text: error instanceof Error ? error.message : 'Try again.', failed: true, action });
    } finally {
      removeEventListener('pagehide', leaveWord);
      // The browser kept this page, and the user came back to it.
      if (leftWord) void browser.storage.local.remove(STORAGE_KEYS.unsentFavourite);
      leftWord = false;
      sending = false;
      paint();
    }
  }

  /** Stores the state Codeforces has. */
  const remember = (id: string): Promise<void> =>
    rememberFavourites(
      handle,
      [{ contestId: problem.contestId, index: problem.index, entityId: id, saved }],
      Date.now(),
    ).catch(() => undefined);

  drawIcon();
  onFavouriteIconChanged(drawIcon);
  const fromCache = learnFromCache();
  // Another tab, or a list page open beside this one, learned a newer state.
  onFavouritesLearned(handle, problem, () => {
    if (!sending) void learnFromCache();
  });
  void whenPageIdle()
    .then(async () => refreshContestFavourites(handle, problem, { contestRunning: await isContestRunning(problem) }))
    .catch(() => undefined);
  // From the palette, which works in Zen mode too, where this button is hidden.
  onPageEvent('oc-toggle-favourite', () => {
    if (button.isConnected) toggle(true);
  });
  return button;
}
