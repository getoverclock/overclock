import { logError } from '@/core/features/error-log';
import type { StopRichForm } from '@/platforms/codeforces/rich-editor/rich-form';
import { loadTabScript } from '@/platforms/codeforces/tab-scripts';

import { textFontRule } from '../early-fonts';
import type { SkinAdapter } from './adapter';

/** An editor that waits for our script has null. */
const lives = new WeakMap<HTMLElement, StopRichForm | null>();

export const richEditor: SkinAdapter = {
  name: 'rich-editor',
  selector: 'div.wysiwyg',
  reason: "The site's rich text editor writes in a frame, which no stylesheet of the page reaches.",
  looks: 'skinned',
  adapt(editor) {
    if (lives.has(editor) || editor.closest('.send-talk-form')) return;
    lives.set(editor, null);
    loadTabScript('rich-editor').then(
      () => {
        const dress = window.ocDressRichEditor;
        if (dress && lives.has(editor)) lives.set(editor, dress(editor, textFontRule));
      },
      (error: unknown) => {
        logError('rich-editor', error);
      },
    );
  },
  revert(editor) {
    lives.get(editor)?.();
    lives.delete(editor);
  },
};
