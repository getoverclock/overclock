import '@/platforms/codeforces/rich-editor/rich-tools.css';
import '@/platforms/codeforces/features/talk-window/talk-window.css';

import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { startTalkWindow } from '@/platforms/codeforces/features/talk-window/window-host';

/** The message window, run in a tab of Codeforces' talks (see `features/talk-window/index.ts`). */
export default defineUnlistedScript(() => {
  window.ocStartTalkWindow = startTalkWindow;
});
