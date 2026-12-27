import { whenDocumentReady, whenElementParsed } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';

import type { ProfileUiState } from './panel-state';
import { FIRST_BLOCK_PARSED, mountProfilePanel } from './profile-panel';

const PROFILE_PATH = /^\/profile\/([^/?#]+)\/?$/;

/** The Practice insights panel on profile pages: solve charts, contest tracker, contest strengths and practice picks. */
export const profileInsights: ContentFeature = {
  name: 'profile-insights',
  matches: (url) => PROFILE_PATH.test(url.pathname),
  start: (url) => {
    const handle = decodeURIComponent(PROFILE_PATH.exec(url.pathname)?.[1] ?? '');
    const ui: ProfileUiState = {
      selectedBucket: null,
      seed: Date.now() % 100000,
      expanded: {},
    };
    // With a saved order a section can sit above the rating graph, so the sections must be there before the first paint.
    const ready = document.documentElement.hasAttribute('data-oc-po')
      ? whenElementParsed(FIRST_BLOCK_PARSED)
      : whenDocumentReady();
    void ready.then(() => mountProfilePanel(handle, ui));
  },
};
