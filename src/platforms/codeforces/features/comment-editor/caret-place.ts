import { el } from '@/core/dom/create-element';

const COPIED = ['font', 'padding', 'tabSize', 'lineHeight', 'letterSpacing', 'overflowWrap'] as const;

interface CaretPoint {
  readonly left: number;
  readonly top: number;
  readonly lineHeight: number;
}

/** A hidden copy of the text box that says where a letter stands. It stays in the page, see `writeWords`. */
export class CaretRuler {
  readonly #words = document.createTextNode('');
  readonly #mark = el('span', {}, '\u200b');
  readonly #copy = el('div', { 'aria-hidden': 'true' }, [this.#words, this.#mark]);

  constructor(private readonly textarea: HTMLTextAreaElement) {}

  /** Where the character at `at` stands in the text box. */
  pointOf(at: number): CaretPoint {
    const { textarea } = this;
    const style = getComputedStyle(textarea);
    for (const property of COPIED) this.#copy.style[property] = style[property];
    Object.assign(this.#copy.style, {
      display: 'block',
      position: 'fixed',
      visibility: 'hidden',
      whiteSpace: 'pre-wrap',
      boxSizing: 'border-box',
      width: `${String(textarea.clientWidth)}px`,
    });
    this.#words.data = textarea.value.slice(0, at);
    if (!this.#copy.isConnected) document.body.append(this.#copy);
    const { offsetLeft: left, offsetTop, offsetHeight: lineHeight } = this.#mark;
    this.#words.data = '';
    this.#copy.style.display = 'none';
    return { left, top: offsetTop - textarea.scrollTop, lineHeight };
  }

  remove(): void {
    this.#copy.remove();
  }
}
