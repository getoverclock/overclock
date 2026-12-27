import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { openNotesView } from '@/platforms/codeforces/features/notes-view/notes-view';

/** The Notes view, run in a Codeforces tab the first time it opens (see `features/notes-view/index.ts`). */
export default defineUnlistedScript(() => {
  window.ocOpenNotesView = openNotesView;
});
