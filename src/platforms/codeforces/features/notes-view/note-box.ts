import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { isBlankNote, markdownToPlainText } from '@/core/format/markdown-text';
import { clipLongNote, type NoteClip } from '@/platforms/codeforces/notes/note-clip';
import type { NoteEditor } from '@/platforms/codeforces/notes/note-editor-loader';
import { createNoteSaver } from '@/platforms/codeforces/notes/note-saver';
import type { SavedNote, StoredNote } from '@/platforms/codeforces/notes/saved-notes';

import type { NotesViewHost } from './notes-view-host';

/** One note, rendered as on the problem page. Clicking its text edits it; Tab passes it. */
export interface NoteBox {
  readonly element: HTMLElement;
  /** Loads the live preview editor in place of the plain text. */
  readonly render: () => void;
  readonly edit: () => void;
  readonly isEditing: () => boolean;
  /** Saves text that still waits for its save delay. */
  readonly flush: () => void;
  /** True when `note`, a change of the stored note, was not written by this box. */
  readonly isFromElsewhere: (note: StoredNote | undefined) => boolean;
  /** While the user writes here, keeps `other`, saved in another tab, under this text and returns true. */
  readonly keepBoth: (other: string) => boolean;
}

/** How an edit ended. */
export interface NoteEdit {
  readonly text: string;
  /** The text at the start of the edit, which Undo brings back when the user cleared the note. */
  readonly before: string;
  /** The focus went elsewhere, so it must stay there. */
  readonly moved: boolean;
}

export interface NoteBoxOptions {
  readonly host: Pick<NotesViewHost, 'loadNoteEditor' | 'playSound'>;
  readonly note: SavedNote;
  /** Shows the whole note, without a Show all button. */
  readonly expanded: boolean;
  /** Runs right before each save, with `null` when the note is removed. */
  readonly onSave: (note: StoredNote | null) => void;
  readonly onEnd: (edit: NoteEdit) => void;
}

export function createNoteBox({ host, note, expanded, onSave, onEnd }: NoteBoxOptions): NoteBox {
  let text = note.text;
  let before = text;
  let rendering: Promise<NoteEditor> | null = null;
  let editor: NoteEditor | null = null;

  const status = el('span', { class: 'oc-note__status', role: 'status' }, 'Saved in this browser');
  const saver = createNoteSaver({
    key: note.key,
    text,
    record: () => ({ name: note.name, ...(note.path ? { path: note.path } : {}) }),
    status,
    onSave,
  });
  const body = keepUntranslated(el('div', { class: 'oc-note__body oc-syntax' }));
  const plain = el('div', { class: 'oc-notes__plain' }, markdownToPlainText(text).trim());
  body.append(plain);
  const clip: NoteClip | null = expanded
    ? null
    : clipLongNote(
        () => element,
        body,
        (all) => editor?.setFull(all),
      );
  const element: HTMLElement = el(
    'div',
    { class: `oc-note oc-note--glance oc-notes__note${expanded ? ' is-expanded' : ''}` },
    [
      body,
      clip ? el('div', { class: 'oc-note__links' }, clip.button) : null,
      el('div', { class: 'oc-note__foot' }, [
        status,
        el(
          'button',
          {
            class: 'oc-button oc-button--sm',
            type: 'button',
            onclick: () => {
              finish();
            },
          },
          ['Done', el('kbd', { class: 'oc-kbd' }, 'Esc')],
        ),
      ]),
    ],
  );

  const isEditing = (): boolean => !element.classList.contains('oc-note--glance');
  const setEditing = (editing: boolean): void => {
    if (editing && !isEditing()) before = text;
    element.classList.toggle('oc-note--glance', !editing);
    element.toggleAttribute('data-oc-own-escape', editing);
    editor?.setEditable(editing);
  };

  function finish(): void {
    if (!isEditing()) return;
    setEditing(false);
    saver.flush();
    if (!isBlankNote(text)) host.playSound('note-saved');
    onEnd({ text, before, moved: false });
  }

  const render = (): Promise<NoteEditor> =>
    (rendering ??= host.loadNoteEditor().then((createEditor) => {
      editor = createEditor({
        parent: body,
        doc: text,
        label: `Note for ${note.key}`,
        placeholder: 'An empty note is removed',
        editable: false,
        full: element.classList.contains('is-expanded'),
        onChange: (next) => {
          text = next;
          saver.changed(next);
        },
        onDone: finish,
        onPlay: () => {
          if (!isEditing()) clip?.setExpanded(true);
        },
      });
      plain.remove();
      element.querySelector('.oc-note__foot')?.before(editor.toolbar);
      clip?.watchEditor();
      return editor;
    }));
  const edit = (): void => {
    void render().then(
      (ready) => {
        host.playSound('note-opened');
        ready.setEditable(true);
        ready.focus();
      },
      () => undefined,
    );
  };

  // Before the editor's own mousedown, which puts the caret under the pointer and needs text that can take the focus.
  element.addEventListener(
    'mousedown',
    (event) => {
      const target = event.target as Element;
      if (isEditing() || event.button !== 0 || target.closest('button, input, iframe, [data-oc-href]')) return;
      if (editor && target.closest('.cm-content')) {
        editor.setEditable(true);
        return;
      }
      event.preventDefault();
      edit();
    },
    true,
  );
  // The text and the tools handle Esc themselves; on Done the open sheet leaves the key to the note.
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !isEditing()) return;
    event.preventDefault();
    finish();
  });
  body.addEventListener('focusin', (event) => {
    if (!(event.target as Element).closest('button, input, iframe')) setEditing(true);
  });
  element.addEventListener('focusout', (event) => {
    if (!isEditing() || element.contains(event.relatedTarget as Node | null)) return;
    saver.flush();
    // The user went to another tab or window, and finds the caret here again.
    if (!document.hasFocus()) return;
    setEditing(false);
    onEnd({ text, before, moved: true });
  });

  return {
    element,
    // Without the editor the plain text stays, which still reads.
    render: () => void render().catch(() => undefined),
    edit,
    isEditing,
    flush: saver.flush,
    isFromElsewhere: saver.isFromElsewhere,
    keepBoth: (other) => {
      const writing = saver.isPending() || (isEditing() && document.hasFocus());
      if (writing) saver.keepBoth(other);
      return writing;
    },
  };
}
