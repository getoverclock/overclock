import { keepUntranslated } from '@/core/dom/untranslated';
const MARK = 'data-oc-writing-frame';

/**
 * Gives the frame of the site's editor the colours of the page. `--oc-rich-editor-edge` on it is
 * the room left and right of the text, `--oc-rich-editor-top` the room over and under it. The rules name only the root and the body: Chrome copies
 * author rules of an element into the text when a person joins two paragraphs, so a rule on `p` or `a` would change the
 * message that is sent. The colours of links and tables come from `color-scheme`.
 */
export class WritingFrame {
  readonly #frame: HTMLIFrameElement;
  readonly #page: Document;
  readonly #style: HTMLStyleElement;
  readonly #size: ResizeObserver;

  /** Gives the font rule of a look. The page's own rules do not reach a frame. */
  readonly #fontRule: (system: string) => string;

  constructor(frame: HTMLIFrameElement, page: Document, fontRule: (system: string) => string) {
    this.#fontRule = fontRule;
    this.#frame = frame;
    this.#page = page;
    this.#style = page.createElement('style');
    this.#style.setAttribute(MARK, '');
    page.head.append(this.#style);
    keepUntranslated(page.body);
    this.paint();
    this.#size = new ResizeObserver(() => {
      this.#fit();
    });
    this.#size.observe(page.body);
    this.#fit();
  }

  /** Reads the colours of the page again, after a change of the theme. */
  paint(): void {
    const look = getComputedStyle(this.#frame);
    const { color, colorScheme, font, caretColor } = look;
    const top = look.getPropertyValue('--oc-rich-editor-top') || '12px';
    const edge = look.getPropertyValue('--oc-rich-editor-edge') || '12px';
    const system = document.documentElement.getAttribute('data-oc-ds') ?? '';
    this.#style.textContent = `${this.#fontRule(system)}
html { color-scheme: ${colorScheme}; background: transparent; }
body.wysiwyg {
  box-sizing: border-box; min-height: 0; margin: 0 !important; padding: ${top} ${edge}; border: 0 !important;
  overflow: visible !important; background: transparent; color: ${color}; -webkit-text-fill-color: ${color};
  caret-color: ${caretColor}; font: ${font}; overflow-wrap: anywhere;
}`;
  }

  /** The frame is as high as its text; the stylesheet sets the least and the most. */
  #fit(): void {
    const height = Math.ceil(this.#page.body.getBoundingClientRect().height);
    if (height) this.#frame.style.height = `${String(height)}px`;
  }

  remove(): void {
    this.#size.disconnect();
    this.#style.remove();
    this.#page.body.removeAttribute('translate');
    this.#page.body.classList.remove('notranslate');
  }
}
