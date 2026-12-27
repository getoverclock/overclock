import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { drawReplayButton, prepareMoment } from '@/platforms/codeforces/features/rank-up/moment';

/** The rank up moment, run in a Codeforces tab only when it plays or its button shows (see `features/rank-up/index.ts`). */
export default defineUnlistedScript(() => {
  window.ocRankUp = { prepare: prepareMoment, drawReplayButton };
});
