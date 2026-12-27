import { insertNewlineContinueMarkupCommand } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import {
  type ChangeSpec,
  EditorSelection,
  type EditorState,
  type StateCommand,
  type Text,
  type Transaction,
} from '@codemirror/state';
import type { KeyBinding } from '@codemirror/view';

import { INDENT } from '@/core/dom/text-area-editing';

import { COLOR_SPAN_OPEN, noteColorName } from './css-color';
import { finishedTree } from './finished-tree';
import { FORMAT_SHORTCUTS, type MarkdownFormat } from './format-shortcuts';

/**
 * Line prefix changes keep the caret after an inserted prefix: a list started on an empty line takes the text typed
 * next as its first item, not in front of its `- `.
 */
function prefixUpdate(state: EditorState, changes: ChangeSpec): Transaction {
  const changeSet = state.changes(changes);
  return state.update({
    changes: changeSet,
    selection: state.selection.map(changeSet, 1),
    scrollIntoView: true,
    userEvent: 'input.format',
  });
}

const INLINE_MARKS = { bold: '**', italic: '*', strike: '~~', highlight: '==', code: '`' } as const;

/** True when the selection sits between `mark`s, and an italic `*` is not half of a bold `**`. */
function isWrapped(doc: Text, from: number, to: number, mark: string): boolean {
  const n = mark.length;
  if (doc.sliceString(from - n, from) !== mark || doc.sliceString(to, to + n) !== mark) return false;
  if (mark !== '*') return true;
  const bold = doc.sliceString(from - 2, from) === '**' && doc.sliceString(to, to + 2) === '**';
  return !bold || doc.sliceString(from - 3, from) === '***';
}

/** Wraps each selection in `mark`, or unwraps it when it is already wrapped. An empty selection takes its word. */
function toggleInline(mark: string): StateCommand {
  return ({ state, dispatch }) => {
    const n = mark.length;
    const transaction = state.changeByRange((range) => {
      const word = range.empty ? state.wordAt(range.head) : null;
      // Marks must touch the text: `* word*` is not italic, and a double click on Windows takes the trailing space.
      const selected = state.sliceDoc(range.from, range.to);
      const from = word?.from ?? range.from + (selected.length - selected.trimStart().length);
      const to = word?.to ?? Math.max(from, range.to - (selected.length - selected.trimEnd().length));
      const text = state.sliceDoc(from, to);
      if (isWrapped(state.doc, from, to, mark)) {
        return {
          changes: [
            { from: from - n, to: from },
            { from: to, to: to + n },
          ],
          range: EditorSelection.range(range.anchor - n, range.head - n),
        };
      }
      if (text.length >= 2 * n && text.startsWith(mark) && text.endsWith(mark)) {
        return {
          changes: [
            { from, to: from + n },
            { from: to - n, to },
          ],
          range: EditorSelection.range(from, to - 2 * n),
        };
      }
      return {
        changes: [
          { from, insert: mark },
          { from: to, insert: mark },
        ],
        range: range.empty ? EditorSelection.cursor(range.head + n) : EditorSelection.range(from + n, to + n),
      };
    });
    dispatch(state.update(transaction, { scrollIntoView: true, userEvent: 'input.format' }));
    return true;
  };
}

const LIST_PREFIX = /^(\s*)(?:[-*+]\s\[[ xX]\]\s|[-*+]\s|\d{1,9}[.)]\s)/;
const LINE_STYLES = {
  bulletList: { test: /^\s*[-*+]\s(?!\[[ xX]\]\s)/, prefix: () => '- ', strip: LIST_PREFIX },
  numberedList: { test: /^\s*\d{1,9}[.)]\s/, prefix: (i: number) => `${String(i + 1)}. `, strip: LIST_PREFIX },
  taskList: { test: /^\s*[-*+]\s\[[ xX]\]\s/, prefix: () => '- [ ] ', strip: LIST_PREFIX },
  quote: { test: /^\s*>\s?/, prefix: () => '> ', strip: /^(\s*)>\s?/ },
} as const;

function selectedLines(state: EditorState): number[] {
  const lines = new Set<number>();
  for (const range of state.selection.ranges) {
    const last = state.doc.lineAt(range.to).number;
    for (let n = state.doc.lineAt(range.from).number; n <= last; n++) lines.add(n);
  }
  return [...lines].sort((a, b) => a - b);
}

/** Gives every selected line the style, or removes it when all of them have it already. */
function toggleLineStyle(style: keyof typeof LINE_STYLES): StateCommand {
  return ({ state, dispatch }) => {
    const { test, prefix, strip } = LINE_STYLES[style];
    const lines = selectedLines(state).map((n) => state.doc.line(n));
    const remove = lines.every((line) => test.test(line.text));
    const changes = lines.map((line, i) => {
      const existing = strip.exec(line.text);
      const indent = existing?.[1] ?? /^\s*/.exec(line.text)?.[0] ?? '';
      const from = line.from + indent.length;
      const to = line.from + (existing?.[0].length ?? indent.length);
      return { from, to, insert: remove ? '' : prefix(i) };
    });
    dispatch(prefixUpdate(state, changes));
    return true;
  };
}

/** Steps the caret line through no heading, `#`, `##` and `###`, and back. */
const cycleHeading: StateCommand = ({ state, dispatch }) => {
  const changes = selectedLines(state).map((n) => {
    const line = state.doc.line(n);
    const marks = /^(#{1,6})\s/.exec(line.text);
    const level = marks?.[1]?.length ?? 0;
    const insert = level >= 3 ? '' : `${'#'.repeat(level + 1)} `;
    return { from: line.from, to: line.from + (marks?.[0].length ?? 0), insert };
  });
  dispatch(prefixUpdate(state, changes));
  return true;
};

function setHeading(level: number): StateCommand {
  return ({ state, dispatch }) => {
    const changes = selectedLines(state).map((n) => {
      const line = state.doc.line(n);
      const marks = /^#{1,6}\s/.exec(line.text);
      return {
        from: line.from,
        to: line.from + (marks?.[0].length ?? 0),
        insert: level ? `${'#'.repeat(level)} ` : '',
      };
    });
    dispatch(prefixUpdate(state, changes));
    return true;
  };
}

/** Puts the selected lines in a fenced code block, or opens an empty block on a blank line. */
const insertCodeBlock: StateCommand = ({ state, dispatch }) => {
  const range = state.selection.main;
  const first = state.doc.lineAt(range.from);
  const last = state.doc.lineAt(range.to);
  if (range.empty && !first.text.trim()) {
    dispatch(
      state.update({
        changes: { from: first.from, to: first.to, insert: '```\n\n```' },
        selection: EditorSelection.cursor(first.from + 4),
        scrollIntoView: true,
        userEvent: 'input.format',
      }),
    );
    return true;
  }
  dispatch(
    state.update({
      changes: [
        { from: first.from, insert: '```\n' },
        { from: last.to, insert: '\n```' },
      ],
      scrollIntoView: true,
      userEvent: 'input.format',
    }),
  );
  return true;
};

/** The actions that only change the text. A link and a table also open something, see `markdown-editor.ts`. */
export type TextFormat = Exclude<MarkdownFormat, 'link' | 'table'>;
export const FORMAT_COMMANDS: Readonly<Record<TextFormat, StateCommand>> = {
  bold: toggleInline(INLINE_MARKS.bold),
  italic: toggleInline(INLINE_MARKS.italic),
  strike: toggleInline(INLINE_MARKS.strike),
  highlight: toggleInline(INLINE_MARKS.highlight),
  code: toggleInline(INLINE_MARKS.code),
  codeBlock: insertCodeBlock,
  heading: cycleHeading,
  bulletList: toggleLineStyle('bulletList'),
  numberedList: toggleLineStyle('numberedList'),
  taskList: toggleLineStyle('taskList'),
  quote: toggleLineStyle('quote'),
};

export const FORMAT_KEYMAP: readonly KeyBinding[] = [
  ...(Object.keys(FORMAT_COMMANDS) as TextFormat[]).map((format) => ({
    key: FORMAT_SHORTCUTS[format],
    run: FORMAT_COMMANDS[format],
  })),
  { key: 'Mod-Alt-0', run: setHeading(0) },
  { key: 'Mod-Alt-1', run: setHeading(1) },
  { key: 'Mod-Alt-2', run: setHeading(2) },
  { key: 'Mod-Alt-3', run: setHeading(3) },
];

const OLD_COLOR_OPEN_BEFORE = /<span\s+style\s*=\s*"[^"]*"\s*>$/i;
const OLD_COLOR_CLOSE = /^<\/span\s*>/i;
const COLOR_CLASS_AFTER = /^\]\{\.[a-z]+\}/;
const COLORED_TEXT = /^\[([\s\S]*)\]\{\.[a-z]+\}$|^<span\s+style\s*=\s*"[^"]*"\s*>([\s\S]*)<\/span\s*>$/i;

/**
 * Colours the selection as `[text]{.red}`, or changes or removes the colour of a span the selection fills. A span in
 * the `<span style="color: …">` form notes used before is rewritten in the short form. An empty selection takes its
 * word.
 */
export function setTextColor(color: string | null): StateCommand {
  return ({ state, dispatch }) => {
    const name = color ? noteColorName(color) : null;
    const transaction = state.changeByRange((range) => {
      const word = range.empty ? state.wordAt(range.head) : null;
      const from = word?.from ?? range.from;
      const to = word?.to ?? range.to;
      const close = name ? `]{.${name}}` : '';
      const open = name ? '[' : '';
      const after = state.sliceDoc(to, to + 40);
      const newClose = state.sliceDoc(from - 1, from) === '[' ? COLOR_CLASS_AFTER.exec(after) : null;
      const before = state.sliceDoc(Math.max(0, from - 80), from);
      const oldOpen = OLD_COLOR_OPEN_BEFORE.exec(before);
      const oldClose = oldOpen && COLOR_SPAN_OPEN.test(oldOpen[0]) ? OLD_COLOR_CLOSE.exec(after) : null;
      const wrapper = newClose
        ? { openLength: 1, closeLength: newClose[0].length }
        : oldOpen && oldClose
          ? { openLength: oldOpen[0].length, closeLength: oldClose[0].length }
          : null;
      if (wrapper) {
        const shift = open.length - wrapper.openLength;
        return {
          changes: [
            { from: from - wrapper.openLength, to: from, insert: open },
            { from: to, to: to + wrapper.closeLength, insert: close },
          ],
          range: EditorSelection.range(range.anchor + shift, range.head + shift),
        };
      }
      const selected = state.sliceDoc(from, to);
      const colored = COLORED_TEXT.exec(selected);
      if (colored && !range.empty) {
        const text = colored[1] ?? colored[2] ?? '';
        const insert = open + text + close;
        return {
          changes: { from, to, insert },
          range: EditorSelection.range(from + open.length, from + open.length + text.length),
        };
      }
      if (!name || from === to) return { range };
      return {
        changes: [
          { from, insert: open },
          { from: to, insert: close },
        ],
        range: EditorSelection.range(range.anchor + open.length, range.head + open.length),
      };
    });
    dispatch(state.update(transaction, { scrollIntoView: true, userEvent: 'input.format' }));
    return true;
  };
}

const LIST_LINE = /^(\s*)([-*+]|(\d{1,9})([.)]))([ \t]+)/;

interface ListLine {
  readonly indent: number;
  /** Where the item's text starts: the indent a child item needs. */
  readonly content: number;
  readonly number: number | null;
  readonly delimiter: string;
}

function readListLine(text: string): ListLine | null {
  const match = LIST_LINE.exec(text);
  if (!match) return null;
  const indent = (match[1] ?? '').replace(/\t/g, '    ').length;
  return {
    indent,
    content: match[0].replace(/\t/g, '    ').length,
    number: match[3] ? Number(match[3]) : null,
    delimiter: match[4] ?? '',
  };
}

/** The list line above `lineNumber` that `test` picks, looking no further up than the first line outside the list. */
function listLineAbove(doc: Text, lineNumber: number, test: (line: ListLine) => boolean): ListLine | null {
  for (let n = lineNumber - 1; n >= 1; n--) {
    const text = doc.line(n).text;
    if (!text.trim()) return null;
    const item = readListLine(text);
    if (!item) {
      if (/^\S/.test(text)) return null;
      continue;
    }
    if (test(item)) return item;
  }
  return null;
}

/**
 * Tab and Shift-Tab on list lines: the item moves under the item above it, to where that item's text starts, or
 * back out to its parent's level, with the lines nested under it. Numbered items take the number of their new place,
 * so `1.` under `1.` becomes a nested list that Markdown reads as one. Off list lines `indentText` takes the key.
 */
export function indentListItem(direction: 1 | -1): StateCommand {
  return ({ state, dispatch }) => {
    const { doc } = state;
    const first = doc.lineAt(state.selection.main.from);
    const last = doc.lineAt(state.selection.main.to);
    const item = readListLine(first.text);
    if (!item) return false;
    let target: number;
    let number: number;
    if (direction === 1) {
      const parent = listLineAbove(doc, first.number, (line) => line.indent <= item.indent);
      if (!parent || parent.content <= item.indent) return true;
      target = parent.content;
      const sibling = listLineAbove(doc, first.number, (line) => line.indent <= target);
      number = sibling?.indent === target && sibling.number !== null ? sibling.number + 1 : 1;
    } else {
      const parent = listLineAbove(doc, first.number, (line) => line.indent < item.indent);
      target = parent?.indent ?? 0;
      if (target >= item.indent) return true;
      number = (parent?.number ?? 0) + 1;
    }
    const delta = target - item.indent;
    let end = last.number;
    while (end < doc.lines) {
      const next = doc.line(end + 1).text;
      const nextIndent = /^\s*/.exec(next)?.[0].replace(/\t/g, '    ').length ?? 0;
      if (!next.trim() || nextIndent <= item.indent) break;
      end++;
    }
    const changes: ChangeSpec[] = [];
    for (let n = first.number; n <= end; n++) {
      const line = doc.line(n);
      const lead = /^\s*/.exec(line.text)?.[0] ?? '';
      const width = lead.replace(/\t/g, '    ').length;
      if (!line.text.trim() && n !== first.number) continue;
      let insert = ' '.repeat(Math.max(0, width + delta));
      let to = line.from + lead.length;
      if (n === first.number && item.number !== null) {
        const mark = /^\d{1,9}/.exec(line.text.slice(lead.length))?.[0] ?? '';
        insert += String(number);
        to += mark.length;
      }
      changes.push({ from: line.from, to, insert });
    }
    dispatch(
      state.update({ changes, scrollIntoView: true, userEvent: direction === 1 ? 'input.indent' : 'delete.dedent' }),
    );
    return true;
  };
}

/**
 * Tab and Shift-Tab off list lines, as in the solution box: Tab indents at the caret or indents the selected lines, and
 * Shift-Tab takes one indent from each line. Both always take the key, so the focus never leaves the text by Tab.
 */
export function indentText(direction: 1 | -1): StateCommand {
  return ({ state, dispatch }) => {
    const { main } = state.selection;
    if (direction === 1 && main.empty) {
      dispatch(state.update(state.replaceSelection(INDENT), { scrollIntoView: true, userEvent: 'input.indent' }));
      return true;
    }
    const changes: ChangeSpec[] = [];
    for (let n = state.doc.lineAt(main.from).number; n <= state.doc.lineAt(main.to).number; n++) {
      const { from, text } = state.doc.line(n);
      if (direction === 1) {
        if (text.trim()) changes.push({ from, insert: INDENT });
      } else {
        const strip = /^ {1,4}|^\t/.exec(text)?.[0].length ?? 0;
        if (strip) changes.push({ from, to: from + strip });
      }
    }
    if (changes.length > 0) {
      dispatch(
        state.update({ changes, scrollIntoView: true, userEvent: direction === 1 ? 'input.indent' : 'delete.dedent' }),
      );
    }
    return true;
  };
}

/** Enter on a quote line with no text ends the quote, one level at a time, as Enter ends a list. */
const endEmptyQuote: StateCommand = ({ state, dispatch }) => {
  const range = state.selection.main;
  if (!range.empty || state.selection.ranges.length > 1) return false;
  const line = state.doc.lineAt(range.head);
  const marks = /^(\s*(?:>\s?)*)>\s?$/.exec(line.text);
  if (!marks || range.head !== line.to) return false;
  const outer = (marks[1] ?? '').trimEnd();
  const insert = outer ? `${outer} ` : '';
  dispatch(
    state.update({
      changes: { from: line.from, to: line.to, insert },
      selection: EditorSelection.cursor(line.from + insert.length),
      userEvent: 'input',
    }),
  );
  return true;
};

/** Without `nonTightLists: false`, Enter on an empty second item adds a blank line instead of ending the list. */
const continueMarkup = insertNewlineContinueMarkupCommand({ nonTightLists: false });

/**
 * Enter: continues a list, task list or quote on the next line, and on an empty item or quote line ends it (or steps
 * out one level), as notes apps do.
 */
export const continueOrEndMarkup: StateCommand = (target) => {
  if (endEmptyQuote(target)) return true;
  const { dispatch } = target;
  let { state } = target;
  if (finishedTree(state) !== syntaxTree(state)) {
    // CodeMirror's command reads only the tree inside the state, and an empty transaction puts the finished one there.
    const finished = state.update({});
    dispatch(finished);
    state = finished.state;
  }
  return continueMarkup({ state, dispatch });
};
