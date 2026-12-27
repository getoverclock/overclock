import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { openPracticeView } from '@/platforms/codeforces/features/practice-view/practice-view';

/** My practice, run in a Codeforces tab the first time it opens (see `features/practice-view/index.ts`). */
export default defineUnlistedScript(() => {
  window.ocOpenPracticeView = openPracticeView;
});
