import '@/platforms/codeforces/editor-submit/request-card.css';

import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { drawRequestCard } from '@/platforms/codeforces/editor-submit/request-card';

/**
 * The card for code from VS Code, run in a problem tab when the first code arrives (see `features/editor-submit`).
 * Only the full build holds it.
 */
export default defineUnlistedScript(() => {
  window.ocDrawEditorRequestCard = drawRequestCard;
});
