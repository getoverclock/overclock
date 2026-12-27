import { whenDocumentReady } from '@/core/dom/document-ready';
import { peekRatingHistory, peekUserInfo } from '@/platforms/codeforces/api/queries';
import { currentHandle } from '@/platforms/codeforces/session';
import { startCounting } from '@/telemetry/count';
import type { Look, PageFacts, RatingBand } from '@/telemetry/state';

/** The wide band a rating falls in: the only thing the usage counts say about a rating. */
export function ratingBand(rating: number): RatingBand {
  if (rating <= 0) return 'none';
  if (rating < 1200) return 'lt1200';
  if (rating < 1600) return '1200_1599';
  return rating < 1900 ? '1600_1899' : '1900_plus';
}

function currentLook(): Look {
  const { ocTheme, ocMode } = document.documentElement.dataset;
  if (!ocTheme) return 'classic';
  return ocMode === 'dark' ? 'dark' : 'light';
}

/** The signed-in user's band from data already in the cache, or null when the cache has no rating of theirs. */
async function cachedBand(): Promise<RatingBand | null> {
  const handle = currentHandle();
  if (!handle) return 'none';
  const user = (await peekUserInfo(handle))?.value;
  if (user) return ratingBand(user.rating ?? 0);
  const history = (await peekRatingHistory(handle))?.value;
  return history ? ratingBand(history.at(-1)?.newRating ?? 0) : null;
}

/**
 * Starts the usage counts of a Codeforces page and makes today an active day. The rating is looked up only once a
 * control was used, or for the first page of a day.
 */
export function startPageCounts(): void {
  let band: RatingBand | null = null;
  let asked = false;
  const facts = (): PageFacts => ({ look: currentLook(), handle: currentHandle(), ...(band ? { band } : {}) });
  void startCounting({
    facts,
    dayFacts: async () => {
      // The handle and the look are in the page only once it is parsed.
      await whenDocumentReady();
      await new Promise((resolve) => requestIdleCallback(resolve, { timeout: 2000 }));
      band ??= await cachedBand().catch(() => null);
      return facts();
    },
    firstUse: () => {
      if (asked) return;
      asked = true;
      cachedBand().then(
        (found) => {
          band = found;
        },
        () => undefined,
      );
    },
  });
}
