import '@/platforms/codeforces/promotion/crystal.css';
import '@/platforms/codeforces/features/share-card/share-card.css';

import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { openShareCard } from '@/platforms/codeforces/features/share-card';

/** The share window of a new rank, run in a Codeforces tab at the first press on Share (see `promotion/share-api.ts`). */
export default defineUnlistedScript(() => {
  window.ocShareCard = { open: openShareCard };
});
