import '@/platforms/codeforces/features/settings-panel/home-mark-picker.css';

import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { openHomeMarkPicker } from '@/platforms/codeforces/features/settings-panel/home-mark-picker';

/** The picker of the home mark, run in a Codeforces tab the first time it opens (see `home-mark-row.ts`). */
export default defineUnlistedScript(() => {
  window.ocOpenHomeMarkPicker = openHomeMarkPicker;
});
