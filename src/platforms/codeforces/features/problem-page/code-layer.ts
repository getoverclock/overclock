import { el } from '@/core/dom/create-element';

import { type CodeLanguage, codeLanguage, plainText, type TokenClass } from './code-languages';
import { codeLineHeight, USUAL_CODE_TEXT_SIZE } from './code-text-size';
import { type LineState, scanLine } from './highlighter';
import { LineStates } from './line-states';

/** Lines drawn above and below the ones in view. Each drawn line costs about 0.02 ms per key. */
const MARGIN_LINES = 10;
/** Reading the lines above the view may take this long at once; the rest follows in the next frames. */
const READ_BUDGET_MS = 6;
/** Text behind this column stays plain: one line of 100,000 characters would have tens of thousands of tokens. */
const MAX_COLORED_COLUMNS = 2000;

/** The height in px of the lines in the largest text area, without its padding: 32 lines of the usual size. */
export const LARGEST_TEXT_HEIGHT = 640;

const PAINTED_CLASS = 'oc-editor__text--painted';

interface DrawnLine {
  readonly node: HTMLElement;
  /** The only child of `node`. Its data changes; a new text node would restyle every drawn line. */
  readonly content: Text;
  readonly text: string;
  readonly state: LineState;
  readonly composed: string;
  readonly marks: readonly (readonly [Highlight, AbstractRange])[];
}

/** The text an input method is still working on, as offsets into the text area. */
interface Composition {
  readonly start: number;
  readonly end: number;
}

/** The colors under the code box. */
export interface CodeLayer {
  /** Draws `lines`, the text area's value split at line ends, in the same frame. */
  readonly draw: (lines: readonly string[]) => void;
  /** Takes the rules of a Codeforces compiler name. */
  readonly setLanguage: (compiler: string) => void;
  readonly setEnabled: (enabled: boolean) => void;
  /** Takes the height of a line in px, as the style of the text area has it. The next `draw` uses it. */
  readonly setLineHeight: (height: number) => void;
}

/** Each color is one named highlight, so a line stays one run of text whose glyphs stand where the text area has them. */
const HIGHLIGHT_NAMES: Readonly<Record<TokenClass | 'composed', string>> = {
  't-k': 'oc-code-keyword',
  't-t': 'oc-code-type',
  't-p': 'oc-code-function',
  't-s': 'oc-code-string',
  't-n': 'oc-code-number',
  't-c': 'oc-code-comment',
  composed: 'oc-code-composed',
};

function highlightOf(kind: keyof typeof HIGHLIGHT_NAMES): Highlight {
  const name = HIGHLIGHT_NAMES[kind];
  const known = CSS.highlights.get(name);
  if (known) return known;
  const highlight = new Highlight();
  CSS.highlights.set(name, highlight);
  return highlight;
}

function eraseMarks(marks: DrawnLine['marks']): void {
  for (const [highlight, range] of marks) highlight.delete(range);
}

function removeLine(line: DrawnLine): void {
  eraseMarks(line.marks);
  line.node.remove();
}

/**
 * Paints the text of `textarea` in colors, in a layer under it, while the text area's own text is transparent. Caret,
 * selection, undo, search and everything else stay those of the text area. Without code there is no layer.
 */
export function createCodeLayer(textarea: HTMLTextAreaElement): CodeLayer {
  let language: CodeLanguage = plainText();
  const states = new LineStates(language);
  const sheet = el('div', { class: 'oc-editor__sheet' });
  // Inert keeps the copy out of find in page and out of a selection of the whole page.
  const layer = el('div', { class: 'oc-editor__layer', 'aria-hidden': 'true', inert: true }, sheet);

  let isEnabled = true;
  let lines: readonly string[] = [''];
  let drawn: DrawnLine[] = [];
  let drawnFrom = 0;
  let lineHeight = codeLineHeight(USUAL_CODE_TEXT_SIZE);
  /** Its largest height without a scroll bar, until the browser has told the size of the text area. */
  let viewHeight = LARGEST_TEXT_HEIGHT;
  let width = '';
  let linesAbove = 0;
  let sheetLines = 0;
  let composition: Composition | null = null;
  let nextRead = 0;
  let sizeObserver: ResizeObserver | null = null;

  // From the start, also without text: a class that changes later lays out the whole text again, 3.5 s for 30,000 lines.
  textarea.classList.add(PAINTED_CLASS);

  const linesInView = (): number => Math.ceil(viewHeight / lineHeight) + 1;

  const isShown = (): boolean => layer.parentNode !== null;

  const firstInView = (): number => Math.max(0, Math.floor(textarea.scrollTop / lineHeight) - 1);

  function composedColumns(line: number): readonly [start: number, end: number] | null {
    if (!composition || composition.start === composition.end) return null;
    let offset = 0;
    for (let i = 0; i < line; i++) offset += (lines[i]?.length ?? 0) + 1;
    const start = Math.max(composition.start - offset, 0);
    const end = Math.min(composition.end - offset, lines[line]?.length ?? 0);
    return start < end ? [start, end] : null;
  }

  function drawLine(index: number, old: DrawnLine | undefined): DrawnLine {
    const text = lines[index] ?? '';
    const state = states.before(index);
    const columns = composition ? composedColumns(index) : null;
    const composed = columns?.join() ?? '';
    if (old?.text === text && old.state === state && old.composed === composed) return old;
    const { node, content, marks: oldMarks } = old ?? blankLine();
    eraseMarks(oldMarks);
    if (content.data !== text) content.data = text;
    const marks: [Highlight, AbstractRange][] = [];
    const mark = (startOffset: number, endOffset: number, kind: keyof typeof HIGHLIGHT_NAMES): void => {
      if (startOffset > MAX_COLORED_COLUMNS) return;
      const range = new StaticRange({ startContainer: content, startOffset, endContainer: content, endOffset });
      const highlight = highlightOf(kind);
      highlight.add(range);
      marks.push([highlight, range]);
    };
    scanLine(text, state, language, mark);
    if (columns) mark(...columns, 'composed');
    return { node, content, text, state, composed, marks };
  }

  function drawWindow(): void {
    const top = firstInView();
    const from = Math.max(0, Math.min(top, lines.length - 1) - MARGIN_LINES);
    const to = Math.min(lines.length, top + linesInView() + MARGIN_LINES);
    const started = performance.now();
    if (!states.readTo(to, () => performance.now() - started > READ_BUDGET_MS)) readOnLater();
    const old = drawn;
    const oldFrom = drawnFrom;
    drawn = [];
    drawnFrom = from;
    for (let i = from; i < to; i++) drawn.push(drawLine(i, old[i - oldFrom]));
    for (const [i, line] of old.entries()) if (i + oldFrom < from || i + oldFrom >= to) removeLine(line);
    let place = sheet.firstElementChild;
    for (const { node } of drawn) {
      if (node === place) place = place.nextElementSibling;
      else sheet.insertBefore(node, place);
    }
    if (from !== linesAbove) {
      linesAbove = from;
      sheet.style.paddingTop = `calc(var(--oc-space-3) + ${from * lineHeight}px)`;
    }
    if (lines.length !== sheetLines) {
      sheetLines = lines.length;
      // Exactly the text area's own height: a layer that scrolls when the text area does not is snapped to other pixels.
      sheet.style.height = `calc(2 * var(--oc-space-3) + ${lines.length * lineHeight}px)`;
    }
  }

  /** Long texts: reads a part of the lines per frame, then draws the lines in view again with what is now known. */
  function readOnLater(): void {
    nextRead ||= requestAnimationFrame(() => {
      nextRead = 0;
      if (isShown()) drawWindow();
    });
  }

  function followScroll(): void {
    const { scrollTop, scrollLeft, scrollWidth, clientWidth } = textarea;
    // Exactly the text area's own width, for the same reason as the height. The longest line may not be drawn.
    const nextWidth = scrollWidth > clientWidth ? `${scrollWidth}px` : '';
    if (nextWidth !== width) {
      width = nextWidth;
      sheet.style.width = nextWidth;
    }
    layer.scrollTop = scrollTop;
    layer.scrollLeft = scrollLeft;
  }

  const followFont = (): void => {
    if (isShown()) followScroll();
  };

  function show(): void {
    if (isShown()) return;
    textarea.before(layer);
    // A code font that arrives late changes the width of the text, and the size of the text area stays.
    document.fonts.addEventListener('loadingdone', followFont);
    sizeObserver ??= new ResizeObserver(() => {
      // Scroll bars take room from the text area. What lies under them must not show through.
      const { clientWidth, clientHeight, offsetWidth, offsetHeight } = textarea;
      if (!clientHeight) return;
      layer.style.margin = `0 ${offsetWidth - clientWidth}px ${offsetHeight - clientHeight}px 0`;
      viewHeight = clientHeight;
      if (!isShown()) return;
      if (!coversView()) drawWindow();
      followScroll();
    });
    sizeObserver.observe(textarea);
  }

  function eraseLines(): void {
    for (const line of drawn) removeLine(line);
    drawn = [];
  }

  function hide(): void {
    eraseLines();
    layer.remove();
  }

  const coversView = (): boolean => {
    const first = firstInView();
    return (
      Math.min(first, lines.length) >= drawnFrom &&
      Math.min(first + linesInView(), lines.length) <= drawnFrom + drawn.length
    );
  };

  function draw(next: readonly string[]): void {
    const edit = states.setLines(next);
    lines = next;
    if (!isEnabled || (next.length === 1 && !next[0])) {
      hide();
      return;
    }
    const isDrawn = (line: number): boolean => line >= drawnFrom && line <= drawnFrom + drawn.length;
    if (edit.removed !== edit.added && isDrawn(edit.start)) {
      // Lines behind the edit keep their elements: only their numbers changed.
      const at = edit.start - drawnFrom;
      for (const line of drawn.splice(at, edit.removed)) removeLine(line);
      const added = Array.from({ length: Math.min(edit.added, MARGIN_LINES * 4) }, blankLine);
      drawn.splice(at, 0, ...added);
    }
    drawWindow();
    show();
    followScroll();
  }

  textarea.addEventListener('scroll', () => {
    if (!isShown()) return;
    if (!coversView()) drawWindow();
    followScroll();
  });
  textarea.addEventListener('compositionstart', () => {
    composition = { start: textarea.selectionStart, end: textarea.selectionStart };
  });
  textarea.addEventListener('compositionupdate', ({ data }) => {
    if (composition) composition = { start: composition.start, end: composition.start + data.length };
  });
  textarea.addEventListener('compositionend', () => {
    composition = null;
    if (isShown()) drawWindow();
  });

  return {
    draw,
    setLanguage(compiler) {
      language = codeLanguage(compiler) ?? plainText();
      states.setLanguage(language);
      eraseLines();
      if (isShown()) drawWindow();
    },
    setEnabled(enabled) {
      if (enabled === isEnabled) return;
      isEnabled = enabled;
      textarea.classList.toggle(PAINTED_CLASS, enabled);
      draw(lines);
    },
    setLineHeight(height) {
      if (height === lineHeight) return;
      lineHeight = height;
      // Both lengths of the sheet are counted in lines, so they are written again.
      linesAbove = 0;
      sheet.style.paddingTop = '';
      sheetLines = 0;
    },
  };
}

function blankLine(): DrawnLine {
  const content = document.createTextNode('');
  return {
    node: el('div', { class: 'oc-editor__line' }, content),
    content,
    text: '',
    state: '',
    composed: '',
    marks: [],
  };
}
