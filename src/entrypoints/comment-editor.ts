import '@/platforms/codeforces/features/comment-editor/comment-editor.css';

import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { startCommentEditors } from '@/platforms/codeforces/features/comment-editor/editor-host';

/** The comment editor, run in a Codeforces tab that has a comment form (see `features/comment-editor/index.ts`). */
export default defineUnlistedScript(() => {
  window.ocStartCommentEditors = startCommentEditors;
});
