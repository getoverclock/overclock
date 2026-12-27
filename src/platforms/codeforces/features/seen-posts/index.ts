import { browser } from 'wxt/browser';

import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { updateStoredValue } from '@/core/storage/stored-value';
import { postsSeenBefore, type SeenPosts, seenPostsOf, withPostsSeen } from '@/platforms/codeforces/seen-posts';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { getSettings, onSettingsChanged } from '@/settings/settings';

const LABEL_CLASS = 'oc-seen-line';

/** The posts of the feed, top to bottom: the entry id and the block that holds the post. */
function postsInFeed(): readonly { readonly id: number; readonly frame: Element }[] {
  return [...document.querySelectorAll('#pageContent .topic')].flatMap((topic) => {
    const href = topic.querySelector(':scope > .title a')?.getAttribute('href') ?? '';
    const id = /\/blog\/entry\/(\d+)/.exec(href)?.[1];
    return id && topic.parentElement ? [{ id: Number(id), frame: topic.parentElement }] : [];
  });
}

/**
 * Draws the label at the first post in `seen`: over it the posts are new. It is hidden here and shown by the skin, so
 * Classic stays native.
 */
function drawLabel(seen: readonly number[]): void {
  document.querySelector(`.${LABEL_CLASS}`)?.remove();
  const posts = postsInFeed();
  const first = posts.find((post) => seen.includes(post.id));
  if (!first) return;
  const label = document.createElement('div');
  label.className = LABEL_CLASS;
  label.hidden = true;
  label.textContent = first === posts[0] ? 'Nothing new since your last visit' : 'Here on your last visit';
  first.frame.prepend(label);
}

function whenPageIdle(work: () => void): void {
  const wait = (): void => {
    requestIdleCallback(work, { timeout: 10_000 });
  };
  if (document.readyState === 'complete') wait();
  else window.addEventListener('load', wait, { once: true });
}

const isOnScreen = (): boolean => document.visibilityState === 'visible';

/**
 * Home says over the first post that was there on the last visit in this browser that it was, or that nothing is new.
 * Only a page on screen counts, so a background or restored tab is no visit. A visit goes on while home comes back
 * within `VISIT_GAP_MS`: the posts that were new stay new after one of them was read.
 */
export const seenPosts: ContentFeature = {
  name: 'seen-posts',
  topFrameOnly: true,
  matches: (url) => /^\/(?:index)?$/.test(url.pathname),
  async start() {
    const stored = browser.storage.local.get<Record<string, unknown>>(STORAGE_KEYS.seenPosts);
    const [settings, local] = await Promise.all([getSettings(), stored, whenDocumentReady()]);
    let isOn = settings.homeSeenLine;
    let isStored = false;
    /** The posts of the visits before this one, known once the page is on screen. */
    let before = isOnScreen() ? postsSeenBefore(local[STORAGE_KEYS.seenPosts], Date.now()) : null;

    const visit = async (): Promise<void> => {
      const shown = postsInFeed().map((post) => post.id);
      if (!isOn || !isOnScreen() || shown.length === 0) return;
      isStored = true;
      const visits = await updateStoredValue<SeenPosts>(STORAGE_KEYS.seenPosts, (old) =>
        withPostsSeen(old, shown, Date.now()),
      );
      if (before) return;
      before = visits.before;
      drawLabel(before);
    };
    const leave = (): void => {
      if (!isOn || !isStored) return;
      void updateStoredValue<SeenPosts>(STORAGE_KEYS.seenPosts, (old) => ({ ...seenPostsOf(old), at: Date.now() }));
    };

    if (isOn && before) drawLabel(before);
    whenPageIdle(() => void visit());
    document.addEventListener('visibilitychange', () => {
      if (isOnScreen()) void visit();
      else leave();
    });
    onSettingsChanged((next) => {
      if (next.homeSeenLine === isOn) return;
      isOn = next.homeSeenLine;
      if (!isOn) document.querySelector(`.${LABEL_CLASS}`)?.remove();
      else if (before) drawLabel(before);
      void visit();
    });
  },
};
