import { defineContentScript } from 'wxt/utils/define-content-script';

import { startPageWorldRatingGraph } from '@/platforms/codeforces/rating-graph/page-world-graph';

export default defineContentScript({
  matches: ['https://codeforces.com/profile/*'],
  world: 'MAIN',
  runAt: 'document_idle',
  main() {
    // Set on every page where Overclock runs, in every look; a paused page does not have it.
    if (!document.documentElement.hasAttribute('data-oc-mode')) return;
    startPageWorldRatingGraph();
  },
});
