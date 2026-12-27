import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { updateStoredValue } from '@/core/storage/stored-value';
import { getRecentPosts } from '@/platforms/codeforces/api/queries';
import { activityOf, type HomeVisit, type RecentPost, withHomeVisit } from '@/platforms/codeforces/recent-activity';
import { currentHandle } from '@/platforms/codeforces/session';
import { showActivity } from '@/platforms/codeforces/skin/adapters/aside-actions';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

const isOnScreen = (): boolean => document.visibilityState === 'visible';

/** Stores that home is on screen now, and says when the visit before this one ended; 0 for the first visit. */
async function startVisit(): Promise<number> {
  const visit = await updateStoredValue<HomeVisit>(STORAGE_KEYS.homeVisit, (old) => withHomeVisit(old, Date.now()));
  return visit.before;
}

/**
 * The time and the count of new comments in each row of the recent actions of home, which Codeforces' page does not
 * tell. One request of its public API per page view, only in an Overclock look and only once the page is on screen.
 * Without an answer the two columns stay empty, and the rows keep their size.
 */
export const homeActivity: ContentFeature = {
  name: 'home-activity',
  topFrameOnly: true,
  matches: (url) => /^\/(?:index)?$/.test(url.pathname),
  async start() {
    await whenDocumentReady();
    if (!document.querySelector('#sidebar .recent-actions')) return;
    const html = document.documentElement;
    let asked = false;
    const ask = async (): Promise<void> => {
      if (asked || !isOnScreen() || !html.hasAttribute('data-oc-ds')) return;
      asked = true;
      const [lastVisit, posts] = await Promise.all([
        startVisit(),
        getRecentPosts(currentHandle()).then(
          (answer) => answer.value,
          (): readonly RecentPost[] => [],
        ),
      ]);
      showActivity(activityOf(posts, lastVisit));
    };
    document.addEventListener('visibilitychange', () => {
      if (isOnScreen()) void ask();
      else if (asked)
        void updateStoredValue<HomeVisit>(STORAGE_KEYS.homeVisit, (old) => ({
          at: Date.now(),
          before: old?.before ?? 0,
        }));
    });
    new MutationObserver(() => void ask()).observe(html, { attributes: true, attributeFilter: ['data-oc-ds'] });
    await ask();
  },
};
