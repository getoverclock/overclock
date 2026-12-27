import '@/platforms/codeforces/notes/note-editor.css';

import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { createMarkdownEditor } from '@/core/markdown-editor/markdown-editor';
import { buildNoteToolbar, focusNoteTools } from '@/platforms/codeforces/notes/note-toolbar';

/**
 * The live preview note editor, run in a Codeforces tab the first time a note opens (see `loadNoteEditor`). Code
 * blocks without a language are C++, the language most Codeforces users write.
 */
export default defineUnlistedScript(() => {
  window.ocCreateNoteEditor = ({ onToolbarUse, ...options }) => {
    const editor = createMarkdownEditor({
      ...options,
      defaultCodeLanguage: 'cpp',
      onToolsKey: () => {
        focusNoteTools(toolbar);
      },
    });
    const toolbar = buildNoteToolbar(editor, onToolbarUse);
    return { ...editor, toolbar };
  };
});
