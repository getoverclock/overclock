import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { type EditorState, Facet, type Range, type Text } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

import { type TexNode, texNodes } from '@/core/format/markdown-text';
import { youTubeVideo } from '@/core/format/web-links';

import { COLOR_SPAN_OPEN, noteColorValue, safeCssColor } from './css-color';
import { type DescribeLink, LinkWidget, playingVideos, redrawLinks, VideoWidget } from './link-cards';
import { openLinkPopover } from './link-popover';
import { linkWords, safeLinkHref } from './link-text';
import { ICONS, strokeIcon } from './stroke-icon';

const HIDDEN = Decoration.replace({});
const NO_SPELLCHECK = { spellcheck: 'false' };
const INLINE_CODE = Decoration.mark({ class: 'cm-md-code', attributes: NO_SPELLCHECK });
const MATH_SOURCE = Decoration.mark({ class: 'cm-md-math-source', attributes: NO_SPELLCHECK });
const HIGHLIGHT = Decoration.mark({ class: 'cm-md-highlight' });
const TASK_DONE_TEXT = Decoration.mark({ class: 'cm-md-task-done' });
const RIGHT_TO_LEFT_LINE = Decoration.line({ attributes: { dir: 'auto' } });
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
const lineDecorations = new Map<string, Decoration>();
const markDecorations = new Map<string, Decoration>();

function lineDecoration(className: string, attributes?: Record<string, string>): Decoration {
  const key = attributes ? `${className} ${JSON.stringify(attributes)}` : className;
  let decoration = lineDecorations.get(key);
  if (!decoration) lineDecorations.set(key, (decoration = Decoration.line({ class: className, attributes })));
  return decoration;
}

function colorDecoration(color: string): Decoration {
  const key = `color ${color}`;
  let decoration = markDecorations.get(key);
  if (!decoration) {
    decoration = Decoration.mark({ class: 'cm-md-color oc-ink', attributes: { style: `--oc-ink: ${color}` } });
    markDecorations.set(key, decoration);
  }
  return decoration;
}

function markDecoration(className: string): Decoration {
  let decoration = markDecorations.get(className);
  if (!decoration) markDecorations.set(className, (decoration = Decoration.mark({ class: className })));
  return decoration;
}

/** `$…$` maths drawn as text: symbols, italic letters, raised and lowered groups. */
class MathWidget extends WidgetType {
  constructor(private readonly tex: string) {
    super();
  }

  override eq(other: MathWidget): boolean {
    return other.tex === this.tex;
  }

  override toDOM(): HTMLElement {
    const append = (parent: HTMLElement, nodes: readonly TexNode[]): void => {
      for (const node of nodes) {
        if (node.kind === 'text') {
          parent.append(node.text);
        } else if (node.kind === 'var') {
          const variable = document.createElement('i');
          variable.textContent = node.text;
          parent.append(variable);
        } else {
          const group = document.createElement(node.kind);
          append(group, node.children);
          parent.append(group);
        }
      }
    };
    const math = document.createElement('span');
    math.className = 'cm-md-math';
    append(math, texNodes(this.tex));
    return math;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

/** The copy button in the top right corner of a code block: copies the code alone, without its fences. */
class CopyCodeWidget extends WidgetType {
  constructor(private readonly code: string) {
    super();
  }

  override eq(other: CopyCodeWidget): boolean {
    return other.code === this.code;
  }

  override toDOM(): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cm-md-copy';
    button.title = 'Copy code';
    button.setAttribute('aria-label', 'Copy code');
    button.append(strokeIcon(ICONS.copy));
    let reset: ReturnType<typeof setTimeout> | undefined;
    // Keeps the caret and the rendered view where they were.
    button.addEventListener('mousedown', (event) => {
      event.preventDefault();
    });
    button.addEventListener('click', (event) => {
      event.preventDefault();
      void navigator.clipboard.writeText(this.code).then(() => {
        button.classList.add('is-done');
        button.setAttribute('aria-label', 'Copied');
        button.replaceChildren(strokeIcon(ICONS.done));
        clearTimeout(reset);
        reset = setTimeout(() => {
          button.classList.remove('is-done');
          button.setAttribute('aria-label', 'Copy code');
          button.replaceChildren(strokeIcon(ICONS.copy));
        }, 1400);
      });
    });
    return button;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

/**
 * A list item's indentation and marker, drawn in a column as wide as the marker needs: a bullet shaped by its depth,
 * the item's number, or a task's checkbox. A click on the checkbox writes `[x]` or `[ ]` back into the text.
 */
class ListMarkerWidget extends WidgetType {
  constructor(
    /** The number with its `.` or `)`, or '' for a bullet. */
    private readonly label: string,
    private readonly depth: number,
    private readonly task: 'open' | 'done' | null,
    /** Where the task's `[` is, from the start of the replaced range. */
    private readonly taskOffset: number,
  ) {
    super();
  }

  override eq(other: ListMarkerWidget): boolean {
    return (
      other.label === this.label &&
      other.depth === this.depth &&
      other.task === this.task &&
      other.taskOffset === this.taskOffset
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const column = document.createElement('span');
    column.className = 'cm-md-li-mark';
    if (this.task) {
      const checked = this.task === 'done';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.className = 'cm-md-task';
      box.checked = checked;
      box.tabIndex = -1;
      box.setAttribute('aria-label', checked ? 'Done, click to reopen' : 'Open, click to mark done');
      // Keeps the caret where it was, so the task line does not switch to its raw text under the pointer.
      box.addEventListener('mousedown', (event) => {
        event.preventDefault();
      });
      box.addEventListener('click', (event) => {
        event.preventDefault();
        const at = view.posAtDOM(column) + this.taskOffset + 1;
        view.dispatch({ changes: { from: at, to: at + 1, insert: checked ? ' ' : 'x' } });
      });
      column.append(box);
    } else if (this.label) {
      column.classList.add('cm-md-li-number');
      column.textContent = this.label;
    } else {
      const bullet = document.createElement('span');
      bullet.className = `cm-md-bullet cm-md-bullet-${String(Math.min(this.depth, 3))}`;
      column.append(bullet);
    }
    return column;
  }

  override ignoreEvent(event: Event): boolean {
    return this.task !== null && event.type !== 'mousedown';
  }
}

const LISTS = new Set(['BulletList', 'OrderedList']);

/** The number an ordered list starts at, as its first item writes it. */
function listStart(list: SyntaxNode, doc: Text): number {
  const mark = list.getChild('ListItem')?.getChild('ListMark');
  return mark ? Number.parseInt(doc.sliceString(mark.from, mark.to), 10) || 0 : 1;
}

/** The width in pixels of a list's marker column, in steps of 4: a bullet or a task box, or its widest number. */
function markerColumn(list: SyntaxNode, doc: Text): number {
  if (list.name !== 'OrderedList') return 24;
  const items = list.getChildren('ListItem').length;
  const digits = String(listStart(list, doc) + items - 1).length;
  return Math.max(24, 4 * Math.ceil((9 * digits + 13) / 4));
}

function linkDecoration(href: string | null): Decoration {
  return href
    ? Decoration.mark({ class: 'cm-md-link', attributes: { 'data-oc-href': href, title: href, role: 'link' } })
    : markDecoration('cm-md-link');
}

/** How links are drawn: what the page knows about them, and whether videos show their picture. */
export interface LinkDrawing {
  readonly describe: DescribeLink;
  /** A short preview: a video is one row, which asks YouTube for nothing. */
  readonly short: boolean;
  readonly playing: ReadonlySet<string>;
  /** The last change was typed: an address that ends at the caret may not be complete yet. */
  readonly typing: boolean;
}

/** The line numbers that show raw Markdown: every line a selection touches while the editor has focus. */
export function activeLineNumbers(state: EditorState, focused: boolean): ReadonlySet<number> {
  const lines = new Set<number>();
  if (!focused) return lines;
  for (const range of state.selection.ranges) {
    const last = state.doc.lineAt(range.to).number;
    for (let n = state.doc.lineAt(range.from).number; n <= last; n++) lines.add(n);
  }
  return lines;
}

/**
 * The live preview: on lines outside `activeLines` the Markdown syntax is hidden or drawn (bullets, checkboxes,
 * rules, maths), so the text reads as rendered. Lines the caret is on keep their raw syntax for editing, except list
 * markers, which show raw only while the selection is in them. Code inside fenced blocks is coloured by the block's
 * own language parser, not here.
 */
export function buildPreviewDecorations(
  state: EditorState,
  activeLines: ReadonlySet<number>,
  { describe, short, playing, typing }: LinkDrawing,
): DecorationSet {
  const { doc } = state;
  const ranges: Range<Decoration>[] = [];
  const isActive = (from: number, to = from): boolean => {
    for (let n = doc.lineAt(from).number, last = doc.lineAt(to).number; n <= last; n++)
      if (activeLines.has(n)) return true;
    return false;
  };
  /** True when a selection on an active line reaches into `from` to `to`. */
  const touches = (from: number, to: number): boolean =>
    isActive(from) && state.selection.ranges.some((range) => range.from <= to && range.to >= from);
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n);
    if (RIGHT_TO_LEFT.test(line.text)) ranges.push(RIGHT_TO_LEFT_LINE.range(line.from));
  }
  const hide = (from: number, to: number): void => {
    if (to > from) ranges.push(HIDDEN.range(from, to));
  };
  const markLine = (pos: number, className: string): void => {
    ranges.push(lineDecoration(className).range(doc.lineAt(pos).from));
  };
  /** Hides a syntax mark with the one space that separates it from its text. */
  const hideMark = (from: number, to: number): void => {
    if (doc.sliceString(to, to + 1) === ' ') hide(from, to + 1);
    else if (doc.sliceString(from - 1, from) === ' ') hide(from - 1, to);
    else hide(from, to);
  };

  /**
   * Draws the link from `from` to `to`. Words of its own inside a line stay text; every other link is drawn by its
   * name. Its Markdown shows only while the caret is in it, and an address being typed is not drawn yet.
   */
  const drawLink = (from: number, to: number, href: string, words: { from: number; to: number } | null): void => {
    const line = doc.lineAt(from);
    // Only the few characters around the link are read: a line of 1 MB can hold thousands of links.
    const around = line.length - (to - from);
    const alone = around < 80 && !(doc.sliceString(line.from, from) + doc.sliceString(to, line.to)).trim();
    const text = words ? linkWords(doc.sliceString(words.from, words.to)) : '';
    const { head } = state.selection.main;
    if (isActive(from) && head > from && (head < to || (head === to && !words && typing))) {
      const shown = words ?? { from, to };
      ranges.push(linkDecoration(null).range(shown.from, shown.to));
      return;
    }
    const video = alone ? youTubeVideo(href) : null;
    if (video) {
      const shows = playing.has(href) ? 'player' : short ? 'row' : 'card';
      ranges.push(Decoration.replace({ widget: new VideoWidget(href, video, text, shows) }).range(from, to));
      markLine(from, 'cm-md-card-line');
    } else if (alone || !words) {
      ranges.push(Decoration.replace({ widget: new LinkWidget(href, text, alone, describe) }).range(from, to));
      if (alone) markLine(from, 'cm-md-card-line');
    } else {
      ranges.push(linkDecoration(href).range(words.from, words.to));
      hide(from, words.from);
      hide(words.to, to);
    }
  };

  /** Open `<span>` tags waiting for their `</span>`; a span without a usable colour keeps the pairs aligned. */
  const openSpans: { from: number; to: number; color: string | null }[] = [];

  const tree = ensureSyntaxTree(state, doc.length, 200) ?? syntaxTree(state);
  const codeLines = new Set<number>();
  tree.iterate({
    enter: (node) => {
      const { name, from, to } = node;
      const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(name);
      if (heading) {
        markLine(from, `cm-md-h${String(Math.min(Number(heading[1]), 3))}`);
        return;
      }
      switch (name) {
        case 'HeaderMark':
        case 'QuoteMark':
          if (name === 'QuoteMark') markLine(from, 'cm-md-quote');
          if (!isActive(from)) hideMark(from, to);
          return;
        case 'EmphasisMark':
        case 'StrikethroughMark':
        case 'HighlightMark':
          if (!isActive(from)) hide(from, to);
          return;
        case 'Highlight':
          ranges.push(HIGHLIGHT.range(from, to));
          return;
        case 'InlineCode':
          ranges.push(INLINE_CODE.range(from, to));
          if (!isActive(from)) for (const mark of node.node.getChildren('CodeMark')) hide(mark.from, mark.to);
          return false;
        case 'ListMark': {
          const item = node.node.parent;
          const list = item?.parent;
          if (!item || !list || !LISTS.has(list.name)) return;
          const line = doc.lineAt(from);
          const lead = doc.sliceString(line.from, from);
          const prefixFrom = /^\s*$/.test(lead) ? line.from : from;
          const taskMarker = item.getChild('Task')?.getChild('TaskMarker') ?? null;
          const markEnd = taskMarker?.to ?? to;
          // The marker shows raw only while the caret is in it, so a line being typed keeps its bullet.
          if (touches(prefixFrom, markEnd)) return;
          const prefixTo = /[ \t]/.test(doc.sliceString(markEnd, markEnd + 1)) ? markEnd + 1 : markEnd;
          let column = markerColumn(list, doc);
          let depth = 1;
          for (let outer = list.parent; outer; outer = outer.parent) {
            if (!LISTS.has(outer.name)) continue;
            depth++;
            column += markerColumn(outer, doc);
          }
          let label = '';
          if (list.name === 'OrderedList' && !taskMarker) {
            let index = 0;
            for (let sibling = item.prevSibling; sibling; sibling = sibling.prevSibling)
              if (sibling.name === 'ListItem') index++;
            label = String(listStart(list, doc) + index) + doc.sliceString(to - 1, to);
          }
          const task = taskMarker
            ? /x/i.test(doc.sliceString(taskMarker.from + 1, taskMarker.from + 2))
              ? 'done'
              : 'open'
            : null;
          const widget = new ListMarkerWidget(label, depth, task, taskMarker ? taskMarker.from - prefixFrom : 0);
          ranges.push(Decoration.replace({ widget }).range(prefixFrom, prefixTo));
          ranges.push(lineDecoration('cm-md-li', { style: `--oc-li: ${column.toString()}px` }).range(line.from));
          return;
        }
        case 'TaskMarker': {
          const done = /x/i.test(doc.sliceString(from + 1, from + 2));
          const textFrom = doc.sliceString(to, to + 1) === ' ' ? to + 1 : to;
          const taskEnd = node.node.parent?.to ?? to;
          if (done && taskEnd > textFrom) ranges.push(TASK_DONE_TEXT.range(textFrom, taskEnd));
          return;
        }
        case 'ColorSpan': {
          const marks = node.node.getChildren('ColorMark');
          const open = marks[0];
          const close = marks.at(-1);
          if (!open || !close || open === close) return;
          const name = /\{\.([a-z]+)\}/.exec(doc.sliceString(close.from, close.to))?.[1];
          const color = name ? noteColorValue(name) : null;
          if (color && close.from > open.to) ranges.push(colorDecoration(color).range(open.to, close.from));
          if (!isActive(from, to)) {
            hide(open.from, open.to);
            hide(close.from, close.to);
          }
          return;
        }
        case 'InlineMath':
          if (isActive(from)) ranges.push(MATH_SOURCE.range(from, to));
          else
            ranges.push(
              Decoration.replace({ widget: new MathWidget(doc.sliceString(from + 1, to - 1)) }).range(from, to),
            );
          return false;
        case 'Link':
        case 'Image': {
          const marks = node.node.getChildren('LinkMark');
          const [open, close] = marks;
          const url = node.node.getChild('URL');
          // Notes define no references, so `a[i]` written outside code is text, not a link with its brackets hidden.
          if (!open || !close || !url) return;
          const words = close.from > open.to ? { from: open.to, to: close.from } : null;
          const href = safeLinkHref(doc.sliceString(url.from, url.to));
          if (href && doc.lineAt(from).to >= to) {
            drawLink(from, to, href, words);
            return !words;
          }
          if (words) ranges.push(linkDecoration(null).range(words.from, words.to));
          if (words && !isActive(from, to)) {
            hide(from, open.to);
            hide(close.from, to);
          }
          return;
        }
        case 'URL': {
          const parent = node.node.parent?.name;
          if (parent === 'Link' || parent === 'Image') return;
          const address = doc.sliceString(from, to);
          // GitHub links mail addresses too; as an address of a page they would lead nowhere.
          const href = /^(?:https?:\/\/|www\.)/i.test(address) ? safeLinkHref(address) : null;
          if (href) drawLink(from, to, href, null);
          else ranges.push(linkDecoration(null).range(from, to));
          return;
        }
        case 'Autolink': {
          const address = doc.sliceString(from + 1, to - 1);
          const href = /^https?:/i.test(address) ? safeLinkHref(address) : null;
          if (href) drawLink(from, to, href, null);
          return false;
        }
        case 'Table':
          // The cells of a drawn table read their own text (tables.ts).
          return false;
        case 'HTMLTag': {
          const tag = doc.sliceString(from, to);
          if (/^<span\b/i.test(tag)) {
            const color = COLOR_SPAN_OPEN.exec(tag)?.[1];
            openSpans.push({ from, to, color: color ? safeCssColor(color) : null });
            return;
          }
          const open = /^<\/span\s*>$/i.test(tag) ? openSpans.pop() : undefined;
          if (!open?.color) return;
          if (from > open.to) ranges.push(colorDecoration(open.color).range(open.to, from));
          if (!isActive(open.from, to)) {
            hide(open.from, open.to);
            hide(from, to);
          }
          return;
        }
        case 'HorizontalRule':
          if (isActive(from)) return;
          markLine(from, 'cm-md-hr');
          hide(from, to);
          return;
        case 'FencedCode': {
          const first = doc.lineAt(from).number;
          const last = doc.lineAt(to).number;
          for (let n = first; n <= last; n++) {
            codeLines.add(n);
            const edge = n === first ? ' cm-md-codeblock-first' : n === last ? ' cm-md-codeblock-last' : '';
            ranges.push(lineDecoration(`cm-md-codeblock${edge}`, NO_SPELLCHECK).range(doc.line(n).from));
          }
          const code = node.node.getChild('CodeText');
          const copy = new CopyCodeWidget(code ? doc.sliceString(code.from, code.to) : '');
          ranges.push(Decoration.widget({ widget: copy, side: 1 }).range(doc.lineAt(from).to));
          if (!isActive(from, to)) {
            const marks = node.node.getChildren('CodeMark');
            for (const mark of marks) {
              const line = doc.lineAt(mark.from);
              markLine(line.from, 'cm-md-fence');
              hide(line.from, line.to);
            }
          }
          return false;
        }
        default:
          return;
      }
    },
  });
  // The gap between two blocks. It is the same while editing, so the click that starts editing moves no line.
  for (let n = 1; n <= doc.lines && doc.length > 0; n++) {
    const line = doc.line(n);
    if (!line.text.trim() && !activeLines.has(n) && !codeLines.has(n)) markLine(line.from, 'cm-md-blank');
  }
  return Decoration.set(ranges, true);
}

/**
 * A click on a drawn link: while the note is written it opens the link's popover, and in a note that is only shown,
 * or with Cmd or Ctrl held, it opens the page in a new tab.
 */
const clickDrawnLinks = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (event.button !== 0 || !(event.target instanceof Element)) return false;
    const link = event.target.closest('[data-oc-href]');
    const href = link?.getAttribute('data-oc-href');
    if (!link || !href) return false;
    event.preventDefault();
    const editing = view.state.facet(EditorView.editable) && !event.metaKey && !event.ctrlKey;
    if (!editing || !openLinkPopover(view, view.posAtDOM(link.closest('.cm-md-video') ?? link)))
      window.open(href, '_blank', 'noopener,noreferrer');
    return true;
  },
});

/** True for a short preview, set by the note's box. */
export const shortPreview = Facet.define<boolean, boolean>({ combine: (values) => values[0] ?? false });

/** The live preview extension: rebuilds the decorations when the text, the caret, the focus or the parse changes. */
export function livePreview(describe: DescribeLink) {
  const build = (view: EditorView, typing: boolean): DecorationSet =>
    buildPreviewDecorations(view.state, activeLineNumbers(view.state, view.hasFocus), {
      describe,
      short: view.state.facet(shortPreview),
      playing: view.state.field(playingVideos),
      typing,
    });
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      private typing = false;

      constructor(view: EditorView) {
        this.decorations = build(view, false);
      }

      update(update: ViewUpdate): void {
        if (update.docChanged)
          this.typing = update.transactions.some(
            (transaction) => transaction.isUserEvent('input.type') || transaction.isUserEvent('delete'),
          );
        else if (update.selectionSet) this.typing = false;
        if (
          update.docChanged ||
          update.selectionSet ||
          update.focusChanged ||
          syntaxTree(update.startState) !== syntaxTree(update.state) ||
          update.startState.facet(shortPreview) !== update.state.facet(shortPreview) ||
          update.startState.field(playingVideos) !== update.state.field(playingVideos) ||
          update.transactions.some((transaction) => transaction.effects.some((effect) => effect.is(redrawLinks)))
        ) {
          this.decorations = build(update.view, this.typing);
        }
      }
    },
    { decorations: (value) => value.decorations },
  );
  return [playingVideos, plugin, clickDrawnLinks];
}
