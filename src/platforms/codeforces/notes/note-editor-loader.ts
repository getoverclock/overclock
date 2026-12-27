import type { MarkdownEditor, MarkdownEditorOptions } from '@/core/markdown-editor/markdown-editor';
import { loadTabScript } from '@/platforms/codeforces/tab-scripts';
import { count } from '@/telemetry/count';

import { createNoteLinks } from './note-links';

/** The note's editor with its formatting toolbar, which the note places. */
export interface NoteEditor extends MarkdownEditor {
  readonly toolbar: HTMLElement;
}

/** Creates the live preview note editor. */
export type CreateNoteEditor = (
  options: Omit<MarkdownEditorOptions, 'defaultCodeLanguage' | 'describeLink' | 'onToolsKey'>,
) => NoteEditor;

declare global {
  interface Window {
    /** Set by the note editor script. It holds no state of the page, so the page's own facts come in as options. */
    ocCreateNoteEditor?: (
      options: Omit<MarkdownEditorOptions, 'defaultCodeLanguage' | 'onToolsKey'> & {
        readonly onToolbarUse: () => void;
      },
    ) => NoteEditor;
  }
}

let editorLoad: Promise<CreateNoteEditor> | null = null;

/**
 * Loads the note editor into this tab once. CodeMirror is about 120 KB compressed, so pages load it only when a
 * note first opens, not on every Codeforces page.
 */
export function loadNoteEditor(): Promise<CreateNoteEditor> {
  editorLoad ??= (async () => {
    if (!window.ocCreateNoteEditor) await loadTabScript('note-editor');
    const create = window.ocCreateNoteEditor;
    if (!create) throw new Error('The note editor script did not load');
    const editors = new Set<NoteEditor>();
    const describeLink = createNoteLinks(() => {
      for (const editor of editors) editor.redrawLinks();
    });
    return (options) => {
      const editor = create({
        ...options,
        describeLink,
        onToolbarUse: () => {
          count('note.toolbar');
        },
      });
      editors.add(editor);
      return editor;
    };
  })();
  editorLoad.catch(() => {
    editorLoad = null;
  });
  return editorLoad;
}
