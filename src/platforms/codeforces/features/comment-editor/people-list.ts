import { el } from '@/core/dom/create-element';

import type { CaretRuler } from './caret-place';
import { NO_FORMULAS } from './native-form';
import type { HandleHit } from './panels';
import { fenceAt, replaceRange, type TextEdit, type TextState } from './text-edits';
import { writeWords } from './written-words';

const SHOWN = 6;
const LIST_ID = 'oc-comment-people';

export interface HandleStart {
  /** Where the `@` or `[user:` stands. */
  readonly from: number;
  readonly query: string;
}

/** The handle that is being written at the caret, after `@` or `[user:`; null inside code and inside a word. */
export function handleStart({ text, start, end }: TextState): HandleStart | null {
  if (start !== end || start === 0) return null;
  const line = text.slice(text.lastIndexOf('\n', start - 1) + 1, start);
  const [, mark, query] = /(?:^|[\s(])(@|\[user:)([\w.-]{0,24})$/.exec(line) ?? [];
  if (mark === undefined || query === undefined) return null;
  if ((line.split('`').length - 1) % 2 || fenceAt(text, start)) return null;
  return { from: start - mark.length - query.length, query };
}

/** The edit that puts the tag of `handle` in place of what was written. */
export function handleEdit({ text, start }: TextState, from: number, handle: string): TextEdit {
  return replaceRange(from, text[start] === ']' ? start + 1 : start, `[user:${handle}]`);
}

/**
 * The list of handles under a `@` in the text. The keyboard stays in the text the whole time, and the rows stay in the
 * page while it is closed, see `writeWords`.
 */
export class PeopleList {
  readonly #rows = Array.from({ length: SHOWN }, (_, at) =>
    el(
      'div',
      {
        role: 'option',
        id: `${LIST_ID}-${String(at)}`,
        onclick: () => {
          const hit = this.#hits[at];
          if (hit) this.#pick(hit);
        },
      },
      el('span', {}),
    ),
  );
  readonly #root = el(
    'div',
    {
      class: `oc-comment-people ${NO_FORMULAS}`,
      id: LIST_ID,
      role: 'listbox',
      'aria-label': 'Handles',
      hidden: true,
      onmousedown: (event) => {
        event.preventDefault();
      },
    },
    this.#rows,
  );
  #from: number | null = null;
  /** The place of a list that Escape closed; it stays closed there. */
  #closedAt: number | null = null;
  #hits: readonly HandleHit[] = [];
  #at = -1;

  constructor(
    private readonly textarea: HTMLTextAreaElement,
    private readonly ruler: CaretRuler,
    private readonly findPeople: (query: string) => readonly HandleHit[],
    private readonly onPick: (edit: TextEdit) => void,
    private readonly announce: (words: string) => void,
  ) {}

  get isOpen(): boolean {
    return this.#from !== null;
  }

  /** Follows the text and the caret. */
  update(): void {
    const start = handleStart(this.#state());
    if (!start) this.#closedAt = null;
    if (!start || start.from === this.#closedAt) {
      this.close();
      return;
    }
    const hits = this.findPeople(start.query).slice(0, SHOWN);
    if (!hits.length) {
      this.close();
      return;
    }
    const isSame =
      this.#from === start.from &&
      hits.length === this.#hits.length &&
      hits.every(({ handle }, at) => handle === this.#hits[at]?.handle);
    if (isSame) return;
    const isNew = this.#from !== start.from;
    this.#from = start.from;
    this.#hits = hits;
    // Without a letter nobody is chosen yet, so Enter still makes a new line.
    this.#at = start.query ? 0 : -1;
    this.#draw();
    if (!isNew) return;
    this.#place(start.from);
    this.announce('Handles. Up and down to choose, Enter to put one in, Escape to close.');
  }

  /** Takes a key while the list is open; false for a key that is not for the list. */
  key({ key, shiftKey }: KeyboardEvent): boolean {
    if (!this.isOpen) return false;
    if (key === 'Escape') {
      this.#closedAt = this.#from;
      this.close();
      return true;
    }
    const count = this.#hits.length;
    if (key === 'ArrowDown') this.#at = (this.#at + 1) % count;
    else if (key === 'ArrowUp') this.#at = this.#at <= 0 ? count - 1 : this.#at - 1;
    else {
      const hit = this.#hits[this.#at];
      if (!hit || shiftKey || (key !== 'Enter' && key !== 'Tab')) return false;
      this.#pick(hit);
      return true;
    }
    this.#mark();
    return true;
  }

  close(): void {
    if (!this.isOpen) return;
    this.#from = null;
    this.#hits = [];
    this.#root.hidden = true;
    for (const name of ['aria-activedescendant', 'aria-controls', 'aria-autocomplete'])
      this.textarea.removeAttribute(name);
  }

  remove(): void {
    this.close();
    this.#root.remove();
  }

  #state(): TextState {
    const { value: text, selectionStart: start, selectionEnd: end } = this.textarea;
    return { text, start, end };
  }

  #pick({ handle }: HandleHit): void {
    if (this.#from === null) return;
    const edit = handleEdit(this.#state(), this.#from, handle);
    this.close();
    this.onPick(edit);
  }

  #draw(): void {
    for (const [at, row] of this.#rows.entries()) {
      const hit = this.#hits[at];
      row.hidden = !hit;
      const name = row.firstElementChild;
      if (!hit || !name) continue;
      name.className = hit.rankClass;
      writeWords(name, hit.handle);
    }
    if (!this.#root.isConnected) this.textarea.parentElement?.append(this.#root);
    this.#root.hidden = false;
    this.textarea.setAttribute('aria-controls', LIST_ID);
    this.textarea.setAttribute('aria-autocomplete', 'list');
    this.#mark();
  }

  #mark(): void {
    for (const [at, row] of this.#rows.entries()) row.setAttribute('aria-selected', String(at === this.#at));
    if (this.#at < 0) this.textarea.removeAttribute('aria-activedescendant');
    else this.textarea.setAttribute('aria-activedescendant', `${LIST_ID}-${String(this.#at)}`);
  }

  /** Under the line of the `@`, or over it when the screen ends there. Measured once, when the list opens. */
  #place(from: number): void {
    const { left, top, lineHeight } = this.ruler.pointOf(from);
    const { offsetWidth: width, offsetHeight: height } = this.#root;
    const below = top + lineHeight + 4;
    // The keyboard of a phone covers a part of the window, which only the visual viewport knows.
    const screenEnd = visualViewport ? visualViewport.offsetTop + visualViewport.height : innerHeight;
    const isOff = this.textarea.getBoundingClientRect().top + below + height > screenEnd;
    this.#root.style.top = `${String(isOff ? top - height - 4 : below)}px`;
    this.#root.style.left = `${String(Math.max(4, Math.min(left, this.textarea.clientWidth - width - 4)))}px`;
  }
}
