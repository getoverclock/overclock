import '@/platforms/codeforces/rich-editor/rich-tools.css';

import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { dressRichEditor } from '@/platforms/codeforces/rich-editor/rich-form';

/** Our tools on the site's rich text editor, run in a tab that has one (see `skin/adapters/rich-editor.ts`). */
export default defineUnlistedScript(() => {
  window.ocDressRichEditor = dressRichEditor;
});
