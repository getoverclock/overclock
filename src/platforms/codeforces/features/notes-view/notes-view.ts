import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { timeAgo } from '@/core/format/time';
import { onStorageChanged } from '@/core/storage/storage-changes';
import {
  noteProblemKey,
  type NoteReview,
  notesAmong,
  readSavedNotes,
  removeNote,
  restoreNote,
  restoreRemovedNotes,
  type SavedNote,
  saveNoteReview,
} from '@/platforms/codeforces/notes/saved-notes';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { CLOSE_ICON } from '@/platforms/codeforces/ui/side-sheet';

import { createNoteBox, type NoteBox, type NoteEdit } from './note-box';
import { findNotes, noteEntries, type NoteEntry, type NoteFilter, type NoteSort, reviseOrder } from './note-entries';
import { problemFacts, problemLink } from './note-parts';
import type { NotesViewHost, OpenNotesView } from './notes-view-host';
import { createRevise, type Revise } from './revise';

const PEN_ICON = ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z'];
const TRASH_ICON = ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v5', 'M14 11v5'];
const CHEVRON_ICON = ['m6 9 6 6 6-6'];

/** As wide as Customize Overclock: a full line of a note is about 80 characters. */
const SHEET_WIDTH = '600px';
/** Rows this far outside the view render their note, so scrolling shows no plain text. */
const RENDER_MARGIN = '800px';

const SORTS: readonly (readonly [NoteSort, string])[] = [
  ['edited', 'Recently edited'],
  ['rating', 'Problem rating'],
  ['id', 'Problem id'],
];
const FILTERS: readonly (readonly [NoteFilter, string])[] = [
  ['all', 'All'],
  ['solved', 'Solved'],
  ['unsolved', 'Not solved'],
];

const countNotes = (n: number): string => `${n.toString()} ${n === 1 ? 'note' : 'notes'}`;

/** A row of the list. Its note stays while the row's facts are redrawn, so an open editor keeps its text. */
interface NoteRow {
  readonly element: HTMLElement;
  readonly head: HTMLElement;
  box: NoteBox;
}

/** Opens the sheet with every saved note. */
export const openNotesView: OpenNotesView = async (host) => {
  const [stored, cached] = await Promise.all([readSavedNotes(), host.cachedFacts()]);
  let facts = cached;
  const reviews: Record<string, NoteReview> = { ...stored.reviews };
  const notes = new Map(stored.notes.map((note) => [note.key, note]));
  /** Notes deleted while the sheet is open, here or in another tab; their rows offer Undo. */
  const deleted = new Map<string, SavedNote>();
  /** The ones deleted in this sheet, which offers Undo once more after it closes. */
  const deletedHere = new Set<string>();
  const view = { query: '', sort: 'edited' as NoteSort, filter: 'all' as NoteFilter };
  const rows = new Map<string, NoteRow>();
  let entries: NoteEntry[] = [];
  let revise: Revise | null = null;
  /** A change waits to be drawn until the user has finished the edit it would interrupt. */
  let redrawAfterEdit = false;

  const title = el('span', { class: 'oc-notes__count', role: 'status' });
  const actions = el('span', { class: 'oc-notes__sheet-actions' });
  const list = el('div', { class: 'oc-sheet__body oc-notes__list' });
  const toolbar = el('div', { class: 'oc-notes__toolbar' });
  const root = el('div', { class: 'oc-notes' }, [toolbar, list]);

  const renderWhenNear = new IntersectionObserver(
    (seen) => {
      for (const { isIntersecting, target } of seen) {
        if (!isIntersecting) continue;
        renderWhenNear.unobserve(target);
        [...rows.values()].find((row) => row.box.element === target)?.box.render();
      }
    },
    { root: list, rootMargin: RENDER_MARGIN },
  );

  const refreshEntries = (): void => {
    entries = noteEntries([...notes.values(), ...deleted.values()], reviews, facts, host.settings);
  };
  const shownNotes = (): NoteEntry[] => findNotes(entries, view).filter((entry) => !deleted.has(entry.key));
  const isEditingRow = (): boolean => [...rows.values()].some((row) => row.box.isEditing());

  function deleteNote(entry: NoteEntry): void {
    const note = notes.get(entry.key);
    if (!note) return;
    void removeNote(note.key);
    markDeleted(note);
    rows.get(note.key)?.head.querySelector('button')?.focus();
  }
  function markDeleted(note: SavedNote): void {
    notes.delete(note.key);
    deleted.set(note.key, note);
    deletedHere.add(note.key);
    refreshEntries();
    if (!revise) drawList();
  }
  function undoDelete(note: SavedNote): void {
    const { key, ...record } = note;
    void restoreNote(key, record);
    deleted.delete(key);
    deletedHere.delete(key);
    notes.set(key, note);
    replaceBox(key);
    drawList();
    rows.get(key)?.head.querySelector('a')?.focus();
  }
  function offerUndoAfterClose(): void {
    const lost = [...deletedHere].flatMap((key) => deleted.get(key) ?? []);
    if (!lost.length) return;
    host.showToast({
      title: `${countNotes(lost.length)} deleted`,
      action: {
        label: 'Undo',
        run: () => void restoreRemovedNotes(lost),
      },
    });
  }

  function newBox(note: SavedNote, expanded: boolean, onEnd: (edit: NoteEdit) => void): NoteBox {
    let cleared = false;
    return createNoteBox({
      host,
      note,
      expanded,
      onSave: (saved) => {
        cleared = !saved;
        if (saved) {
          deleted.delete(note.key);
          deletedHere.delete(note.key);
          notes.set(note.key, { key: note.key, ...saved });
          refreshEntries();
        }
        // The list row behind Revise holds a box of its own with the old text.
        if (expanded) replaceBox(note.key);
      },
      onEnd: (edit) => {
        // Text the user cleared is a deleted note. Undo brings back the text from before the edit, not its last scrap.
        const last = notes.get(note.key);
        if (cleared && last) markDeleted({ ...last, text: edit.before });
        cleared = false;
        onEnd(edit);
      },
    });
  }

  function rowOf(entry: NoteEntry): NoteRow {
    const existing = rows.get(entry.key);
    if (existing) return existing;
    const head = el('div', { class: 'oc-notes__head' });
    const newRow: NoteRow = {
      head,
      box: newBox(entry.note, false, ({ text, moved }) => {
        const now = notes.get(entry.key);
        // Joined with text from another tab: the row shows what is stored.
        if (now && now.text !== text) replaceBox(entry.key);
        if (redrawAfterEdit || !rows.has(entry.key)) drawList();
        else drawRow(entry.key);
        if (!moved) rows.get(entry.key)?.head.querySelector<HTMLElement>('button')?.focus();
      }),
      element: el('article', { class: 'oc-notes__row', 'aria-label': `${entry.key} ${entry.name}` }, head),
    };
    newRow.element.append(newRow.box.element);
    renderWhenNear.observe(newRow.box.element);
    rows.set(entry.key, newRow);
    return newRow;
  }

  /** Shows text that changed outside this row: in Revise mode, in another tab, or by Undo. */
  function replaceBox(key: string): void {
    const row = rows.get(key);
    if (!row) return;
    renderWhenNear.unobserve(row.box.element);
    row.element.remove();
    rows.delete(key);
  }

  function drawRow(key: string): void {
    const entry = entries.find((candidate) => candidate.key === key);
    if (!entry) return;
    const row = rowOf(entry);
    const removed = deleted.get(key);
    row.box.element.hidden = !!removed;
    row.head.replaceChildren(
      ...(removed
        ? [
            el('div', { class: 'oc-notes__removed', role: 'status' }, [
              el('span', { class: 'oc-notes__removed-text' }, [
                `Note on ${entry.key} `,
                entry.name ? el('b', {}, entry.name) : null,
                ' deleted.',
              ]),
              el(
                'button',
                {
                  class: 'oc-button oc-button--ghost oc-button--sm',
                  type: 'button',
                  onclick: byUser(() => {
                    undoDelete(removed);
                  }),
                },
                'Undo',
              ),
            ]),
          ]
        : [
            el('div', { class: 'oc-notes__title-row' }, [
              problemLink(entry),
              el('div', { class: 'oc-notes__row-actions' }, [
                iconButton('Edit note', PEN_ICON, () => {
                  row.box.edit();
                }),
                iconButton('Delete note', TRASH_ICON, () => {
                  deleteNote(entry);
                }),
              ]),
            ]),
            ...problemFacts(entry, [`Edited ${timeAgo(entry.note.t)}`]),
          ]),
    );
  }

  function drawCount(): void {
    const total = notes.size;
    const shown = shownNotes().length;
    const text =
      total && shown < total ? `${shown.toString()} of ${countNotes(total)}` : total ? countNotes(total) : 'Notes';
    if (title.textContent !== text) title.textContent = text;
    actions.replaceChildren(
      ...(total
        ? [
            el(
              'button',
              {
                class: 'oc-button oc-button--sm',
                type: 'button',
                'data-oc-revise': '',
                disabled: shown === 0,
                title:
                  'One note at a time, hidden until you recall it. Forgotten ones come first, then the longest ago.',
                onclick: byUser(() => {
                  startRevise();
                }),
              },
              'Revise',
            ),
          ]
        : []),
    );
  }

  function drawList(): void {
    redrawAfterEdit = false;
    refreshEntries();
    drawCount();
    const found = findNotes(entries, view);
    toolbar.hidden = !entries.length;
    list.classList.toggle('is-empty', !found.length);
    if (!found.length) {
      list.replaceChildren(entries.length ? noMatch() : noNotes(host));
      return;
    }
    for (const entry of found) drawRow(entry.key);
    list.replaceChildren(...found.map((entry) => rowOf(entry).element));
  }

  function noMatch(): HTMLElement {
    return el('div', { class: 'oc-empty' }, [
      el('div', { class: 'oc-empty__title' }, 'No note matches'),
      el(
        'div',
        { class: 'oc-empty__text' },
        `Search looks in the note, the problem name, its id, its contest${host.settings.hideTags ? '' : ' and its tags'}.`,
      ),
      el(
        'button',
        {
          class: 'oc-button oc-button--sm',
          type: 'button',
          onclick: () => {
            view.query = '';
            view.filter = 'all';
            drawToolbar();
            drawList();
            search.focus();
          },
        },
        'Show every note',
      ),
    ]);
  }

  const showFromTop = (): void => {
    drawList();
    list.scrollTop = 0;
  };
  const search = el('input', {
    class: 'oc-input oc-notes__search',
    type: 'search',
    placeholder: 'Search notes and problems',
    'aria-label': 'Search notes and problems',
    spellcheck: 'false',
    autocomplete: 'off',
    oninput: () => {
      setQuery(search.value);
    },
  });
  // Not a tab stop, like the browser's own cross in a search field.
  const clear = el(
    'button',
    {
      class: 'oc-notes__clear',
      type: 'button',
      tabindex: '-1',
      title: 'Clear the search',
      'aria-label': 'Clear the search',
      hidden: true,
      onclick: () => {
        search.value = '';
        setQuery('');
        search.focus();
      },
    },
    lineIcon(CLOSE_ICON, 14),
  );
  const find = el('span', { class: 'oc-notes__find' }, [search, clear]);
  function setQuery(query: string): void {
    view.query = query;
    clear.hidden = !query;
    showFromTop();
  }

  function drawToolbar(): void {
    if (search.value !== view.query) search.value = view.query;
    clear.hidden = !view.query;
    const sort = el(
      'select',
      {
        class: 'oc-input oc-notes__select',
        'aria-label': 'Sort notes',
        onchange: () => {
          view.sort = sort.value as NoteSort;
          showFromTop();
        },
      },
      // An order by rating would tell the ratings the user hides.
      SORTS.filter(([id]) => id !== 'rating' || host.settings.ratingDisplay !== 'hidden').map(([id, label]) =>
        el('option', { value: id }, label),
      ),
    );
    sort.value = view.sort;
    const filters = el(
      'div',
      { class: 'oc-segmented', role: 'group', 'aria-label': 'Solved or not' },
      FILTERS.map(([id, label]) =>
        el(
          'button',
          {
            type: 'button',
            'aria-pressed': String(view.filter === id),
            onclick: (event) => {
              view.filter = id;
              for (const button of filters.children)
                button.setAttribute('aria-pressed', String(button === event.currentTarget));
              showFromTop();
            },
          },
          label,
        ),
      ),
    );
    toolbar.replaceChildren(
      find,
      el('span', { class: 'oc-notes__sort' }, [sort, lineIcon(CHEVRON_ICON, 14)]),
      ...(facts.progress ? [filters] : []),
    );
  }

  /** Brings the note of `key` to the top of the list with the focus on its problem. False when it is not there. */
  function showFirst(key: string | undefined): boolean {
    const row = key ? rows.get(key) : undefined;
    if (!row) return false;
    row.box.render();
    row.element.scrollIntoView({ block: 'start' });
    row.head.querySelector('a')?.focus({ preventScroll: true });
    return true;
  }

  /** Asks the notes the list shows one at a time. */
  function startRevise(): void {
    const listScroll = list.scrollTop;
    const mode = createRevise({
      host,
      order: reviseOrder(shownNotes()).map((entry) => entry.key),
      entry: (key) => (deleted.has(key) ? undefined : entries.find((entry) => entry.key === key)),
      openBox: (entry, onEnd) => newBox(entry.note, true, onEnd),
      onReview: (key, review) => {
        reviews[key] = review;
        void saveNoteReview(key, review);
        refreshEntries();
      },
      onDone: finish,
    });
    function finish(): void {
      mode.flush();
      mode.card.remove();
      mode.foot.remove();
      root.hidden = false;
      revise = null;
      drawToolbar();
      drawList();
      list.scrollTop = listScroll;
      actions.querySelector<HTMLElement>('[data-oc-revise]')?.focus();
    }
    title.textContent = 'Revise';
    actions.replaceChildren(
      el(
        'button',
        { class: 'oc-button oc-button--ghost oc-button--sm', type: 'button', onclick: byUser(finish) },
        'All notes',
      ),
    );
    for (const row of rows.values()) row.box.flush();
    root.hidden = true;
    root.after(mode.card, mode.foot);
    revise = mode;
    mode.start();
  }

  const onStorageChange = (changes: Record<string, { newValue?: unknown }>, area: string): void => {
    if (area !== 'local') return;
    let changed = false;
    for (const [storageKey, { newValue }] of Object.entries(changes)) {
      const key = noteProblemKey(storageKey);
      if (!key) continue;
      const [incoming] = notesAmong({ [storageKey]: newValue });
      const known = notes.get(key);
      if (incoming?.text === known?.text) continue;
      const open = revise?.box(key) ?? rows.get(key)?.box;
      if (open?.isFromElsewhere(incoming) === false) continue;
      // Text the user is writing now stays, and the other tab's text goes under it.
      if (open?.keepBoth(incoming?.text ?? '')) continue;
      if (incoming) {
        deleted.delete(key);
        deletedHere.delete(key);
        notes.set(key, incoming);
      } else if (known) {
        notes.delete(key);
        deleted.set(key, known);
      }
      refreshEntries();
      replaceBox(key);
      revise?.noteChanged(key);
      changed = true;
    }
    if (!changed || revise) return;
    if (isEditingRow()) redrawAfterEdit = true;
    else drawList();
  };

  drawToolbar();
  drawList();
  const sheet = host.openSideSheet({
    title,
    label: 'Notes',
    actions,
    body: root,
    width: SHEET_WIDTH,
    modal: true,
    onClose: () => {
      revise?.flush();
      for (const row of rows.values()) row.box.flush();
      offerUndoAfterClose();
      renderWhenNear.disconnect();
      stopFollowingStorage();
    },
  });
  sheet.element.classList.add('oc-notes-panel');
  sheet.element.addEventListener(
    'keydown',
    byUser((event) => {
      revise?.onKey(event);
    }),
  );
  const stopFollowingStorage = onStorageChanged(onStorageChange);
  if (host.request?.mode === 'revise' && entries.length) startRevise();
  else if (!showFirst(host.request?.key) && entries.length) search.focus();
  if (!entries.length) return;
  void host.loadMissingFacts(facts)?.then((loaded) => {
    if (!sheet.element.isConnected) return;
    facts = loaded;
    refreshEntries();
    if (revise) return;
    if (isEditingRow()) {
      redrawAfterEdit = true;
      return;
    }
    const searching = document.activeElement === search;
    drawToolbar();
    drawList();
    if (searching) search.focus();
  });
};

function iconButton(label: string, icon: readonly string[], run: () => void): HTMLButtonElement {
  return el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--sm oc-button--icon',
      type: 'button',
      title: label,
      'aria-label': label,
      onclick: byUser(run),
    },
    lineIcon(icon, 16),
  );
}

function noNotes(host: Pick<NotesViewHost, 'settings'>): HTMLElement {
  return el('div', { class: 'oc-empty' }, [
    el('div', { class: 'oc-empty__mark' }, lineIcon(PEN_ICON, 18)),
    el('div', { class: 'oc-empty__title' }, 'No notes yet'),
    el(
      'div',
      { class: 'oc-empty__text' },
      host.settings.notes
        ? 'Open a problem and press Note above the statement. Every note you write there is listed here, ready to revise.'
        : 'Notes are turned off. Turn on Private notes in Customize Overclock, then press Note on a problem page.',
    ),
    el('a', { class: 'oc-button oc-button--sm', href: '/problemset' }, 'Open the problemset'),
  ]);
}
