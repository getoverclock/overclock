import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { listenToCommentRequests, type PageJquery } from '@/platforms/codeforces/features/comment-editor/page-listener';

/** Runs in the page's own world, once per page, when a comment form opens with the editor on. */
export default defineUnlistedScript(() => {
  const page = window as typeof window & { jQuery?: PageJquery; ocHearsCommentRequests?: boolean };
  // An updated extension runs this again in a tab that still has the first listener.
  if (page.ocHearsCommentRequests || !page.jQuery) return;
  page.ocHearsCommentRequests = true;
  listenToCommentRequests(page.jQuery);
});
