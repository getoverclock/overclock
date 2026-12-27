import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { rememberContestOfPage } from '@/platforms/codeforces/contest-page-facts';

/** Keeps the name and the problems of a contest that the person opens, for My practice and the Grid. No request. */
export const contestFacts: ContentFeature = {
  name: 'contest-facts',
  topFrameOnly: true,
  matches: (url) => /^(?:\/group\/[^/]+)?\/(?:contest|gym)\/\d+(?:\/|$)/.test(url.pathname),
  async start(url) {
    await whenDocumentReady();
    await rememberContestOfPage(document, url.pathname);
  },
};
