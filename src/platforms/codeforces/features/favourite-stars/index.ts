import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { readNativeStar, readNativeStars, rememberFavourites } from '@/platforms/codeforces/api/favourites';
import { currentHandle } from '@/platforms/codeforces/session';
import { tellUnsentFavourite } from '@/platforms/codeforces/unsent-favourite';

/** Pages that list problems with their stars: a contest, the problemset and the user's favourites. */
const STAR_LIST =
  /^(?:(?:\/group\/[^/]+)?\/(?:contest|gym)\/\d+\/?|\/problemset(?:\/page\/\d+)?\/?|\/favourite\/problems.*)$/;

/**
 * Keeps the favourites cache of the problem page's Save button true to Codeforces' own stars: a problem list fills it
 * without a request, and a click on a native star updates it once Codeforces has changed the star. It also says when
 * the page before this one could not send a favourite.
 */
export const favouriteStars: ContentFeature = {
  name: 'favourite-stars',
  topFrameOnly: true,
  matches: () => true,
  async start(url) {
    const seenAt = Date.now();
    await whenDocumentReady();
    const handle = currentHandle();
    if (!handle) return;
    followNativeStars(handle);
    if (STAR_LIST.test(url.pathname)) await rememberFavourites(handle, readNativeStars(document), seenAt);
    await tellUnsentFavourite();
  },
};

function followNativeStars(handle: string): void {
  const followed = new WeakSet<Element>();
  document.addEventListener(
    'click',
    ({ target }) => {
      if (!(target instanceof Element) || !target.matches('img.toggle-favourite') || followed.has(target)) return;
      followed.add(target);
      new MutationObserver(() => {
        const star = readNativeStar(target);
        if (star) void rememberFavourites(handle, [star], Date.now());
      }).observe(target, { attributes: true, attributeFilter: ['class'] });
    },
    { capture: true, passive: true },
  );
}
