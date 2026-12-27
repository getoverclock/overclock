import { el } from '@/core/dom/create-element';
import { type KeptComment, setAside } from '@/platforms/codeforces/kept-comments';
import { notSentWords } from '@/platforms/codeforces/send-outcome';
import { restAfter } from '@/platforms/codeforces/sent-print';
import { currentHandle } from '@/platforms/codeforces/session';

import { editorIcon } from './icons';
import { boxOfPlace, NEW_COMMENT, NO_FORMULAS } from './native-form';
import { textStart } from './panels';
import { arrivalAt } from './thread-look';

function stateOf({ label, place, text, sent, sentPrints = [] }: KeptComment): string {
  if (!sent) return `${label}: ${notSentWords('comment', 'yet').slice(0, -1).toLowerCase()}`;
  const arrival = arrivalAt(document, currentHandle(), place, sent, sentPrints);
  if (arrival && !arrival.print)
    return `${label}: a new text of yours is in the thread. Compare it before you send this one.`;
  if (sentPrints.some((print) => restAfter(print, text) === '')) {
    return arrival
      ? `${label}: it is in the thread. Your text is kept.`
      : `${label}: sent, but no answer came. Look in the thread before you send it again.`;
  }
  return arrival
    ? `${label}: your earlier text is in the thread. This one waits here.`
    : `${label}: you sent another text here before, and no answer came. This one waits here.`;
}

/** The texts of this page that were not posted, each in the place where it was written, and their count over the thread. */
export class WaitingTexts {
  readonly #rows = new Map<string, HTMLElement>();
  #count: HTMLElement | null = null;

  constructor(private readonly onContinue: (place: string) => void) {}

  /** Shows `comment` in its place; without `wasClosed` it waits from an earlier visit. */
  show(comment: KeptComment, wasClosed = false): HTMLElement | null {
    this.hide(comment.place);
    const box = boxOfPlace(comment.place);
    if (!box) return null;
    const { place } = comment;
    const row = el('div', { class: `oc-comment-waiting ${NO_FORMULAS}` }, [
      editorIcon('drafts'),
      el('div', {}, [
        el('strong', {}, wasClosed && !comment.sent ? 'Closed. Your text is kept.' : stateOf(comment)),
        el('p', { dir: 'auto' }, textStart(comment.text)),
      ]),
      el('span', {}, [
        el(
          'button',
          {
            type: 'button',
            class: 'oc-button oc-button--sm',
            onclick: () => {
              this.onContinue(place);
            },
          },
          wasClosed ? 'Undo' : 'Continue',
        ),
        el(
          'button',
          {
            type: 'button',
            class: 'oc-button oc-button--sm oc-button--ghost',
            onclick: () => {
              void setAside(comment);
              this.hide(place);
            },
          },
          'Move to Drafts',
        ),
      ]),
    ]);
    const item = place === NEW_COMMENT ? row : el('li', {}, row);
    // The title and the links float in the row of the title, and a box in that row gets only the room between them.
    if (place === NEW_COMMENT) box.after(item);
    else box.prepend(item);
    this.#rows.set(place, item);
    this.#drawCount();
    return row;
  }

  hide(place: string): void {
    this.#rows.get(place)?.remove();
    this.#rows.delete(place);
    this.#drawCount();
  }

  clear(): void {
    for (const place of [...this.#rows.keys()]) this.hide(place);
  }

  #drawCount(): void {
    const { size } = this.#rows;
    if (!size) {
      this.#count?.remove();
      this.#count = null;
      return;
    }
    this.#count ??= el('button', { type: 'button', class: 'oc-comment-waits', onclick: this.#goToNext });
    this.#count.textContent = size === 1 ? '1 text waits' : `${String(size)} texts wait`;
    if (!this.#count.isConnected) document.querySelector('a.new-root-comment')?.before(this.#count);
  }

  /** Goes down the thread from one waiting text to the next, then to the first again. */
  readonly #goToNext = (): void => {
    const rows = [...this.#rows.values()].sort((a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );
    const next = rows.find((row) => row.getBoundingClientRect().top > innerHeight * 0.55) ?? rows[0];
    next?.scrollIntoView({ block: 'center' });
    next?.querySelector('button')?.focus({ preventScroll: true });
  };
}
