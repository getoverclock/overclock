import { type Children, el } from '@/core/dom/create-element';
import { shortcutKey } from '@/core/dom/keyboard';
import { byUser } from '@/core/dom/user-gesture';
import { timeAgo } from '@/core/format/time';
import type { NoteReview } from '@/platforms/codeforces/notes/saved-notes';
import { editingSurfaceOf, isTypingField } from '@/platforms/codeforces/shortcut-keys';

import type { NoteBox, NoteEdit } from './note-box';
import type { NoteEntry } from './note-entries';
import { problemFacts, problemLink } from './note-parts';
import type { NotesViewHost } from './notes-view-host';

/** A session a person can finish: this many notes, then the result and the choice of as many again. */
const SESSION_NOTES = 10;

const countNotes = (n: number): string => `${n.toString()} ${n === 1 ? 'note' : 'notes'}`;

export interface ReviseOptions {
  readonly host: Pick<NotesViewHost, 'playSound'>;
  /** Problem keys in the order to ask. */
  readonly order: readonly string[];
  /** The note as it is now; undefined once it is deleted. */
  readonly entry: (key: string) => NoteEntry | undefined;
  readonly openBox: (entry: NoteEntry, onEnd: (edit: NoteEdit) => void) => NoteBox;
  readonly onReview: (key: string, review: NoteReview) => void;
  readonly onDone: () => void;
}

/** Revise mode: one note at a time, the problem first and the note once the user asks for it. */
export interface Revise {
  readonly card: HTMLElement;
  readonly foot: HTMLElement;
  /** Draws the first note; call it once `card` and `foot` stand in the page. */
  readonly start: () => void;
  readonly onKey: (event: KeyboardEvent) => void;
  readonly flush: () => void;
  /** The open note of `key`, when Revise shows it. */
  readonly box: (key: string) => NoteBox | undefined;
  /** The stored note of `key` changed in another tab. */
  readonly noteChanged: (key: string) => void;
}

export function createRevise({ host, order, entry, openBox, onReview, onDone }: ReviseOptions): Revise {
  const waiting = [...order];
  /** The notes of this session; a forgotten one stands in it again at the end. */
  let queue: string[] = [];
  let at = 0;
  let revealed = false;
  let current: NoteBox | null = null;
  let reviewed = new Set<string>();
  /** Notes forgotten since Revise opened. Recalling one again a minute later does not make it a known one. */
  const forgotten = new Set<string>();

  const card = el('div', { class: 'oc-sheet__body oc-notes__card' });
  const foot = el('div', { class: 'oc-sheet__foot oc-notes__foot' });
  const kbd = (key: string): HTMLElement => el('kbd', { class: 'oc-kbd' }, key);
  const button = (label: Children, run: () => void, attributes: Record<string, string | boolean> = {}) =>
    el('button', { class: 'oc-button', type: 'button', ...attributes, onclick: byUser(run) }, label);

  function startSession(): void {
    queue = waiting.splice(0, SESSION_NOTES);
    reviewed = new Set();
    show(0);
  }
  function show(next: number): void {
    if (next < 0) return;
    current?.flush();
    current = null;
    at = Math.min(next, queue.length);
    revealed = false;
    draw();
  }
  function reveal(): void {
    const note = entry(queue[at] ?? '');
    if (revealed || !note) return;
    revealed = true;
    reviewed.add(note.key);
    // Without an answer a note forgotten before still counts as forgotten.
    onReview(note.key, note.forgotten ? { at: Date.now(), forgot: true } : Date.now());
    host.playSound('note-shown');
    draw();
  }
  function answer(recalled: boolean): void {
    const key = queue[at];
    if (!revealed || key === undefined) return;
    if (!recalled) {
      forgotten.add(key);
      if (!queue.includes(key, at + 1)) queue.push(key);
    }
    onReview(key, forgotten.has(key) ? { at: Date.now(), forgot: true } : Date.now());
    host.playSound('item-chosen');
    show(at + 1);
  }

  function draw(): void {
    // Notes deleted in another tab leave the session.
    while (at < queue.length && !entry(queue[at] ?? '')) {
      queue.splice(at, 1);
      revealed = false;
      current = null;
    }
    const note = entry(queue[at] ?? '');
    card.scrollTop = 0;
    foot.hidden = !note;
    if (note) drawNote(note);
    else drawResult();
  }

  function redraw(): void {
    current = null;
    draw();
  }

  function drawNote(note: NoteEntry): void {
    const place = el(
      'span',
      { class: 'oc-notes__place', role: 'status' },
      `${(at + 1).toString()} of ${queue.length.toString()}`,
    );
    const gotIt = button(['Got it', kbd('2')], () => {
      answer(true);
    });
    const showNote = button(['Show note', kbd('Space')], reveal, { class: 'oc-button oc-button--primary' });
    if (revealed) {
      current = openBox(note, ({ text, moved }) => {
        // Deleted, or joined with text from another tab: the card shows what is stored.
        if (entry(note.key)?.note.text !== text) redraw();
        else if (!moved) gotIt.focus();
      });
      current.render();
    }
    const lastReview = note.reviewedAt
      ? `${note.forgotten ? 'Forgotten' : 'Reviewed'} ${timeAgo(note.reviewedAt)}`
      : 'Not reviewed yet';
    card.replaceChildren(
      el('div', { class: 'oc-notes__head' }, [
        el('div', { class: 'oc-notes__title-row' }, problemLink(note, { newTab: true })),
        // Tags and rating name the idea, so the question side never shows them.
        ...problemFacts(note, revealed ? [] : [lastReview], { spoilers: revealed }),
      ]),
      current?.element ??
        el('div', { class: 'oc-notes__recall' }, [
          el('div', { class: 'oc-empty__title' }, 'What was the key idea?'),
          el('div', { class: 'oc-empty__text' }, 'Recall it first, then compare it with your note.'),
          showNote,
        ]),
    );
    foot.replaceChildren(
      ...(revealed
        ? [
            button(
              ['Forgot', kbd('1')],
              () => {
                answer(false);
              },
              { title: 'Asks this note again at the end, and first next time' },
            ),
            place,
            gotIt,
          ]
        : [
            button(
              [kbd('←'), 'Previous'],
              () => {
                show(at - 1);
              },
              { disabled: at === 0 },
            ),
            place,
            button([at === queue.length - 1 ? 'Finish' : 'Next', kbd('→')], () => {
              show(at + 1);
            }),
          ]),
    );
    (revealed ? gotIt : showNote).focus();
  }

  function drawResult(): void {
    const missed = [...reviewed].filter((key) => forgotten.has(key)).length;
    const left = waiting.filter((key) => entry(key)).length;
    const more = Math.min(left, SESSION_NOTES);
    const text = [
      missed ? `${missed.toString()} forgotten: ${missed === 1 ? 'it comes' : 'they come'} first next time.` : '',
      left ? `${countNotes(left)} left.` : 'That was every note in the list.',
    ];
    const done = button('Done', onDone, more ? {} : { class: 'oc-button oc-button--primary' });
    const next = more
      ? button(`${more.toString()} more`, startSession, { class: 'oc-button oc-button--primary' })
      : null;
    card.replaceChildren(
      el('div', { class: 'oc-notes__recall', role: 'status' }, [
        el('div', { class: 'oc-empty__title' }, `${countNotes(reviewed.size)} reviewed`),
        el('div', { class: 'oc-empty__text' }, text.filter(Boolean).join(' ')),
        el('div', { class: 'oc-notes__result-actions' }, [done, next]),
      ]),
    );
    (next ?? done).focus();
  }

  return {
    card,
    foot,
    start: startSession,
    onKey: (event) => {
      const target = event.target as Element;
      if (event.metaKey || event.ctrlKey || event.altKey || isTypingField(target) || editingSurfaceOf(target)) return;
      if (event.key === 'ArrowRight' && at < queue.length) show(at + 1);
      else if (event.key === 'ArrowLeft') show(at - 1);
      else if (shortcutKey(event) === '1' && revealed) answer(false);
      else if (shortcutKey(event) === '2' && revealed) answer(true);
      // A held Space must not answer the note it has just shown.
      else if (event.key === ' ' && (event.repeat || !target.closest('button, a, input'))) {
        if (!event.repeat) reveal();
      } else return;
      event.preventDefault();
    },
    flush: () => current?.flush(),
    box: (key) => (revealed && queue[at] === key ? (current ?? undefined) : undefined),
    noteChanged: (key) => {
      if (queue[at] === key) redraw();
    },
  };
}
