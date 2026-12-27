import { redo, undo } from '@codemirror/commands';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import {
  Annotation,
  type ChangeSpec,
  EditorSelection,
  EditorState,
  Facet,
  type StateCommand,
  StateEffect,
  StateField,
  Transaction,
} from '@codemirror/state';
import { type Command, Decoration, type DecorationSet, EditorView, keymap, WidgetType } from '@codemirror/view';

import { el } from '@/core/dom/create-element';
import { shortcutKey } from '@/core/dom/keyboard';

import { finishedTree } from './finished-tree';
import { inlineMarkdown } from './inline-markdown';
import { linkMarkdown, pastedAddress } from './link-text';
import { type EditorIcon, ICONS, strokeIcon } from './stroke-icon';
import {
  cellText,
  emptyTable,
  parseTable,
  pastedCells,
  tableMarkdown,
  type TableText,
  withCell,
  withCells,
  withColumnAfter,
  withoutColumn,
  withoutRow,
  withRowAfter,
} from './table-text';

interface DrawnTable {
  readonly from: number;
  readonly to: number;
  readonly table: TableText;
}

interface Tables {
  readonly drawn: readonly DrawnTable[];
  readonly decorations: DecorationSet;
  /** The person types the pipes of a table by hand, so the table the caret is in stays text. */
  readonly typing: boolean;
}

/** Marks a change that a table cell or a table button made. */
const fromTable = Annotation.define<boolean>();
const editorFocused = StateEffect.define<boolean>();
/** Esc and Mod-Enter in a cell: the user finished writing. */
export const onTableDone = Facet.define<() => void, () => void>({
  combine: (values) => values[0] ?? (() => undefined),
});

/** The rendered table: cells to write in, and a strip of tools on its bottom edge while one of them has the focus. */
class TableView {
  readonly dom: HTMLElement;
  private readonly grid = el('div', { class: 'cm-md-table-grid', role: 'table' });
  private table: TableText = { rows: [], align: [] };
  private cells: HTMLElement[][] = [];
  private editable = false;
  private at = { row: 0, column: 0 };

  constructor(private readonly view: EditorView) {
    const tool = (icon: EditorIcon, word: string, title: string, run: () => void): HTMLElement =>
      el(
        'button',
        {
          class: 'oc-button oc-button--ghost oc-button--xs',
          type: 'button',
          title,
          'aria-label': title,
          onmousedown: (event) => {
            event.preventDefault();
          },
          onclick: run,
        },
        [strokeIcon(ICONS[icon], 14), word],
      );
    const tools = el('div', { class: 'cm-md-table-tools', role: 'group', 'aria-label': 'Table' }, [
      tool('plus', 'Row', 'Add a row below', () => {
        this.write(withRowAfter(this.table, this.at.row), this.at.row + 1, this.at.column);
      }),
      tool('plus', 'Column', 'Add a column to the right', () => {
        this.write(withColumnAfter(this.table, this.at.column), this.at.row, this.at.column + 1);
      }),
      tool('minus', 'Row', 'Remove this row', () => {
        if (this.table.rows.length === 1) this.remove();
        else this.write(withoutRow(this.table, this.at.row), this.at.row, this.at.column);
      }),
      tool('minus', 'Column', 'Remove this column', () => {
        if (this.table.align.length === 1) this.remove();
        else this.write(withoutColumn(this.table, this.at.column), this.at.row, this.at.column);
      }),
      tool('remove', 'Table', 'Remove the table', () => {
        this.remove();
      }),
    ]);
    this.dom = el('div', { class: 'cm-md-table', contenteditable: 'false' }, [
      el('div', { class: 'cm-md-table-scroll' }, this.grid),
      tools,
    ]);
    this.grid.addEventListener('focusin', (event) => {
      const place = this.placeOf(event.target);
      if (!place) return;
      this.at = place;
      this.showSource(place.row, place.column);
    });
    this.grid.addEventListener('focusout', (event) => {
      const place = this.placeOf(event.target);
      if (place) this.drawCell(place.row, place.column);
    });
    this.grid.addEventListener('input', (event) => {
      const place = this.placeOf(event.target);
      if (!place) return;
      const text = this.cells[place.row]?.[place.column]?.textContent ?? '';
      this.dispatch(withCell(this.table, place.row, place.column, text), 'input.type');
    });
    this.grid.addEventListener('beforeinput', (event) => {
      if (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') return;
      event.preventDefault();
      this.history(event.inputType === 'historyUndo' ? undo : redo);
    });
    this.grid.addEventListener('keydown', (event) => {
      this.onKey(event);
    });
    this.grid.addEventListener('paste', (event) => {
      this.onPaste(event);
    });
    // Text dragged in would arrive with its formatting, past the paste above.
    this.grid.addEventListener('drop', (event) => {
      event.preventDefault();
    });
    this.grid.addEventListener('mousedown', (event) => {
      const link = event.target instanceof Element ? event.target.closest('[data-oc-href]') : null;
      const href = link?.getAttribute('data-oc-href');
      if (!href || event.button !== 0 || (this.editable && !event.metaKey && !event.ctrlKey)) return;
      event.preventDefault();
      window.open(href, '_blank', 'noopener,noreferrer');
    });
  }

  /** Shows `table`; the cell that is being written in keeps its element, so the caret stays. */
  update(table: TableText, editable: boolean): void {
    const sameShape = table.rows.length === this.table.rows.length && table.align.length === this.table.align.length;
    const before = this.table;
    this.table = table;
    this.editable = editable;
    this.dom.classList.toggle('is-editable', editable);
    if (!sameShape) {
      this.cells = table.rows.map((row) =>
        row.map(() => el('div', { class: 'cm-md-cell', role: 'textbox', 'aria-multiline': 'true' })),
      );
      this.grid.replaceChildren(
        ...this.cells.map((row, r) =>
          el(
            'div',
            { class: `cm-md-table-row${r === 0 ? ' cm-md-table-head' : ''}`, role: 'row' },
            row.map((cell) => el('div', { class: 'cm-md-table-cell', role: r === 0 ? 'columnheader' : 'cell' }, cell)),
          ),
        ),
      );
    }
    this.cells.forEach((row, r) => {
      row.forEach((cell, c) => {
        cell.style.textAlign = table.align[c] ?? '';
        cell.setAttribute('aria-label', `Row ${(r + 1).toString()}, column ${(c + 1).toString()}`);
        if (editable) cell.setAttribute('contenteditable', 'plaintext-only');
        else cell.removeAttribute('contenteditable');
        const text = table.rows[r]?.[c] ?? '';
        if (cell === document.activeElement) {
          if (cell.textContent !== text && cellText(cell.textContent) !== text) this.showSource(r, c);
        } else if (!sameShape || before.rows[r]?.[c] !== text) this.drawCell(r, c);
      });
    });
  }

  focusCell(row: number, column: number): void {
    const r = Math.max(0, Math.min(row, this.cells.length - 1));
    const cell = this.cells[r]?.[Math.max(0, Math.min(column, this.table.align.length - 1))];
    if (!cell) return;
    cell.focus();
    cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    getSelection()?.selectAllChildren(cell);
    getSelection()?.collapseToEnd();
  }

  /** Runs a text command, such as Bold, on what is selected in the cell with the focus; false when none has it. */
  runInCell(command: StateCommand): boolean {
    const place = this.placeOf(document.activeElement);
    const cell = place ? this.cells[place.row]?.[place.column] : undefined;
    const selection = getSelection();
    if (!place || !cell || !selection?.rangeCount) return false;
    const range = selection.getRangeAt(0);
    const offsetOf = (node: Node, offset: number): number => {
      const before = document.createRange();
      before.selectNodeContents(cell);
      before.setEnd(node, offset);
      return before.toString().length;
    };
    const doc = cell.textContent;
    const state = EditorState.create({
      doc,
      selection: EditorSelection.range(
        Math.min(doc.length, offsetOf(range.startContainer, range.startOffset)),
        Math.min(doc.length, offsetOf(range.endContainer, range.endOffset)),
      ),
    });
    command({
      state,
      dispatch: (transaction) => {
        const text = transaction.newDoc.toString();
        // Chrome draws no line after a last line break and types over it, so the cell ends with one more.
        cell.textContent = text.endsWith('\n') ? `${text}\n` : text;
        const { from, to } = transaction.newSelection.main;
        const node = cell.firstChild;
        if (node) selection.setBaseAndExtent(node, from, node, to);
        this.dispatch(withCell(this.table, place.row, place.column, text), 'input.format');
      },
    });
    return true;
  }

  private placeOf(target: EventTarget | null): { row: number; column: number } | null {
    for (const [row, cells] of this.cells.entries()) {
      const column = cells.findIndex((cell) => cell === target);
      if (column >= 0) return { row, column };
    }
    return null;
  }

  private drawCell(row: number, column: number): void {
    this.cells[row]?.[column]?.replaceChildren(...inlineMarkdown(this.table.rows[row]?.[column] ?? ''));
  }

  /** The cell's text as it is stored, for writing. */
  private showSource(row: number, column: number): void {
    const cell = this.cells[row]?.[column];
    const text = this.table.rows[row]?.[column] ?? '';
    if (!cell || (cell.textContent === text && !cell.firstElementChild)) return;
    cell.textContent = text;
    getSelection()?.selectAllChildren(cell);
    getSelection()?.collapseToEnd();
  }

  private range(): DrawnTable | undefined {
    const from = this.view.posAtDOM(this.dom);
    return this.view.state.field(tables).drawn.find((drawn) => drawn.from === from);
  }

  /** Writes the table back as Markdown, changing only the characters that differ, so typing is one undo step. */
  private dispatch(table: TableText, userEvent: string): void {
    const range = this.range();
    if (!range) return;
    const old = this.view.state.sliceDoc(range.from, range.to);
    const next = tableMarkdown(table);
    let start = 0;
    while (start < old.length && start < next.length && old[start] === next[start]) start++;
    let end = 0;
    while (end < old.length - start && end < next.length - start && old.at(-1 - end) === next.at(-1 - end)) end++;
    if (old === next) return;
    this.view.dispatch({
      changes: { from: range.from + start, to: range.to - end, insert: next.slice(start, next.length - end) },
      annotations: fromTable.of(true),
      userEvent,
    });
  }

  private write(table: TableText, row: number, column: number): void {
    // New rows are new elements, and a cell that is removed with the focus in it reads as the user leaving the note.
    this.view.focus();
    this.dispatch(table, 'input.table');
    this.focusCell(row, column);
  }

  private remove(): void {
    const range = this.range();
    if (!range) return;
    this.view.focus();
    this.view.dispatch({
      changes: { from: range.from, to: range.to },
      selection: { anchor: range.from },
      annotations: fromTable.of(true),
      userEvent: 'delete.table',
    });
  }

  private history(command: Command): void {
    const { row, column } = this.at;
    this.view.focus();
    command(this.view);
    if (this.dom.isConnected) this.focusCell(row, column);
  }

  /** Puts the caret on the line above or below the table; a table at the edge of the note first gets an empty line. */
  private leave(direction: -1 | 1): void {
    const range = this.range();
    if (!range) return;
    const { doc } = this.view.state;
    if (direction === 1 && range.to === doc.length)
      this.view.dispatch({ changes: { from: range.to, insert: '\n\n' }, annotations: fromTable.of(true) });
    else if (direction === -1 && range.from === 0) {
      this.view.dispatch({
        changes: { from: 0, insert: '\n\n' },
        selection: { anchor: 0 },
        annotations: fromTable.of(true),
      });
      this.view.focus();
      return;
    }
    const after = this.view.state.doc;
    this.view.dispatch({
      selection: {
        anchor:
          direction === 1
            ? Math.min(after.length, range.to + (after.lineAt(range.to + 1).text ? 1 : 2))
            : range.from - 1,
      },
      scrollIntoView: true,
    });
    this.view.focus();
  }

  private onKey(event: KeyboardEvent): void {
    const place = this.placeOf(event.target);
    if (!place || event.isComposing) return;
    const { row, column } = place;
    const lastRow = this.table.rows.length - 1;
    const lastColumn = this.table.align.length - 1;
    const mod = event.metaKey || event.ctrlKey;
    const caret = getSelection();
    const cell = this.cells[row]?.[column];
    const length = cell?.textContent.length ?? 0;
    const atStart = !!caret?.isCollapsed && caret.anchorOffset === 0;
    const atEnd =
      !!caret?.isCollapsed && (length === 0 || (caret.anchorNode !== cell && caret.anchorOffset === length));
    if (event.key === 'Escape' || (mod && event.key === 'Enter')) this.view.state.facet(onTableDone)();
    else if (mod && shortcutKey(event).toLowerCase() === 'z') this.history(event.shiftKey ? redo : undo);
    else if (mod && !event.shiftKey && shortcutKey(event).toLowerCase() === 'y') this.history(redo);
    else if (mod || event.altKey) return;
    else if (event.key === 'Tab' && event.shiftKey) {
      if (column > 0) this.focusCell(row, column - 1);
      else if (row > 0) this.focusCell(row - 1, lastColumn);
      else this.leave(-1);
    } else if (event.key === 'Tab') {
      if (column < lastColumn) this.focusCell(row, column + 1);
      else if (row < lastRow) this.focusCell(row + 1, 0);
      else this.write(withRowAfter(this.table, row), row + 1, 0);
    } else if (event.key === 'Enter' && event.shiftKey) {
      this.runInCell(({ state, dispatch }) => {
        dispatch(state.update(state.replaceSelection('\n')));
        return true;
      });
    } else if (event.key === 'Enter') {
      if (row < lastRow) this.focusCell(row + 1, column);
      else this.write(withRowAfter(this.table, row), row + 1, 0);
    } else if (event.key === 'ArrowUp') {
      if (row > 0) this.focusCell(row - 1, column);
      else this.leave(-1);
    } else if (event.key === 'ArrowDown') {
      if (row < lastRow) this.focusCell(row + 1, column);
      else this.leave(1);
    } else if (event.key === 'ArrowLeft' && atStart && (column > 0 || row > 0)) {
      if (column > 0) this.focusCell(row, column - 1);
      else this.focusCell(row - 1, lastColumn);
    } else if (event.key === 'ArrowRight' && atEnd && (column < lastColumn || row < lastRow)) {
      if (column < lastColumn) this.focusCell(row, column + 1);
      else this.focusCell(row + 1, 0);
    } else return;
    event.preventDefault();
  }

  private onPaste(event: ClipboardEvent): void {
    const place = this.placeOf(event.target);
    if (!place || !event.clipboardData) return;
    event.preventDefault();
    const cells = pastedCells(event.clipboardData);
    if (cells) {
      this.write(withCells(this.table, place.row, place.column, cells), place.row, place.column);
      return;
    }
    const text = event.clipboardData.getData('text/plain').replace(/\s+/g, ' ').trim();
    const words = getSelection()?.toString() ?? '';
    const address = pastedAddress(text);
    const insert = address && words ? linkMarkdown(address, words) : text;
    this.runInCell(({ state, dispatch }) => {
      dispatch(state.update(state.replaceSelection(insert)));
      return true;
    });
  }
}

const views = new WeakMap<HTMLElement, TableView>();

class TableWidget extends WidgetType {
  private readonly source: string;

  constructor(
    private readonly table: TableText,
    private readonly editable: boolean,
  ) {
    super();
    this.source = tableMarkdown(table);
  }

  override eq(other: TableWidget): boolean {
    return other.source === this.source && other.editable === this.editable;
  }

  override toDOM(view: EditorView): HTMLElement {
    const table = new TableView(view);
    table.update(this.table, this.editable);
    views.set(table.dom, table);
    return table.dom;
  }

  override updateDOM(dom: HTMLElement): boolean {
    const table = views.get(dom);
    table?.update(this.table, this.editable);
    return !!table;
  }

  override get estimatedHeight(): number {
    return this.table.rows.length * 32;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

function findTables(state: EditorState, typing: boolean, focused: boolean): Tables {
  const drawn: DrawnTable[] = [];
  const { main } = state.selection;
  let stillTyping = false;
  const tree = ensureSyntaxTree(state, state.doc.length, 50) ?? syntaxTree(state);
  if (state.doc.length)
    for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
      if (node.name !== 'Table') continue;
      const { from } = node;
      const { to } = state.doc.lineAt(node.to);
      if (typing && focused && main.head >= from && main.head <= to) {
        stillTyping = true;
        continue;
      }
      // A block is drawn from the start of its line; an indented table keeps its text.
      if (state.doc.lineAt(from).from !== from) continue;
      const table = parseTable(state.sliceDoc(from, to));
      if (table) drawn.push({ from, to, table });
    }
  const editable = state.facet(EditorView.editable);
  return {
    drawn,
    typing: stillTyping,
    decorations: Decoration.set(
      drawn.map(({ from, to, table }) =>
        Decoration.replace({ widget: new TableWidget(table, editable), block: true }).range(from, to),
      ),
    ),
  };
}

const focusState = StateField.define<boolean>({
  create: () => false,
  update(focused, transaction) {
    for (const effect of transaction.effects) if (effect.is(editorFocused)) focused = effect.value;
    return focused;
  },
});

/** The tables of the note that are drawn as tables, in order. */
export const tables = StateField.define<Tables>({
  create: (state) => findTables(state, false, false),
  update(value, transaction) {
    const { state, startState } = transaction;
    const focused = state.field(focusState);
    const typed =
      transaction.docChanged &&
      !transaction.annotation(fromTable) &&
      /^(?:input|input\.type.*|delete.*)$/.test(transaction.annotation(Transaction.userEvent) ?? '');
    const typing = value.typing || typed;
    if (
      !transaction.docChanged &&
      !(value.typing && transaction.selection) &&
      focused === startState.field(focusState) &&
      syntaxTree(state) === syntaxTree(startState) &&
      state.facet(EditorView.editable) === startState.facet(EditorView.editable)
    )
      return value;
    return findTables(state, typing, focused);
  },
  provide: (field) => [
    EditorView.decorations.from(field, (value) => value.decorations),
    EditorView.atomicRanges.of((view) => view.state.field(field).decorations),
  ],
});

/**
 * Keeps text that is written next to a drawn table out of it. In Markdown every line right under a table is one more
 * row, and a line right above it ends it, so such text gets the empty line that separates it. A line that starts with
 * `|` is a row on purpose.
 */
function keepTextOutOfTables(transaction: Transaction): readonly ChangeSpec[] {
  const { startState, changes, newDoc } = transaction;
  const extra: ChangeSpec[] = [];
  for (const { from, to } of startState.field(tables).drawn) {
    const newFrom = changes.mapPos(from, 1);
    const newTo = changes.mapPos(to, -1);
    if (newTo <= newFrom || changes.touchesRange(from + 1, to - 1)) continue;
    if (newFrom > 0) {
      const above = newDoc.lineAt(newFrom);
      if (above.from !== newFrom) extra.push({ from: newFrom, insert: '\n\n' });
      else if (newDoc.line(above.number - 1).text.trim() && !hasTextLine(startState, from, -1))
        extra.push({ from: newFrom, insert: '\n' });
    }
    if (newTo < newDoc.length) {
      const below = newDoc.lineAt(newTo);
      if (below.to !== newTo) extra.push({ from: newTo, insert: '\n\n' });
      else if (/^\s*[^\s|]/.test(newDoc.line(below.number + 1).text) && !hasTextLine(startState, to, 1))
        extra.push({ from: newTo, insert: '\n' });
    }
  }
  return extra;
}

function hasTextLine({ doc }: EditorState, pos: number, step: -1 | 1): boolean {
  const number = doc.lineAt(pos).number + step;
  return number >= 1 && number <= doc.lines && !!doc.line(number).text.trim();
}

const separateTables = EditorState.transactionFilter.of((transaction) => {
  if (
    !transaction.docChanged ||
    transaction.annotation(fromTable) ||
    transaction.isUserEvent('undo') ||
    transaction.isUserEvent('redo') ||
    !transaction.startState.field(tables).drawn.length
  )
    return transaction;
  const extra = keepTextOutOfTables(transaction);
  return extra.length ? [transaction, { changes: extra, sequential: true }] : transaction;
});

function viewOfTable(view: EditorView, from: number): TableView | undefined {
  return [...view.contentDOM.querySelectorAll<HTMLElement>('.cm-md-table')]
    .filter((dom) => view.posAtDOM(dom) === from)
    .map((dom) => views.get(dom))[0];
}

/** Moves the caret from a line next to a table into the table. */
function enterTable(direction: -1 | 1, atLineEdge: boolean): Command {
  return (view) => {
    const { main } = view.state.selection;
    const line = view.state.doc.lineAt(main.head);
    if (!main.empty) return false;
    // In a line that wraps, the arrow keys first go through its rows.
    const next = view.moveVertically(main, direction === 1).head;
    if (
      atLineEdge
        ? main.head !== (direction === 1 ? line.to : line.from)
        : next !== main.head && next >= line.from && next <= line.to
    )
      return false;
    const target = view.state.field(tables).drawn.find(({ from, to }) => {
      const gap = direction === 1 ? view.state.sliceDoc(line.to, from) : view.state.sliceDoc(to, line.from);
      const near = direction === 1 ? from > line.to : to < line.from;
      // The empty line between text and a table is no place to stop at.
      return near && (gap === '\n' || (gap === '\n\n' && !!line.text.trim()));
    });
    if (!target) return false;
    viewOfTable(view, target.from)?.focusCell(
      direction === 1 ? 0 : target.table.rows.length - 1,
      direction === 1 ? 0 : Infinity,
    );
    return true;
  };
}

/** Puts a table under the caret's line, or in its place when the line is empty, and the caret in `focus`. */
export function insertTable(table: TableText, focus: { row: number; column: number } = { row: 0, column: 0 }): Command {
  return (view) => {
    const { state } = view;
    let line = state.doc.lineAt(state.selection.main.to);
    for (let node = finishedTree(state).resolveInner(line.to, -1); node.parent; node = node.parent)
      if (node.name === 'FencedCode' || node.name === 'Table') line = state.doc.lineAt(node.to);
    const blank = !line.text.trim();
    const above = line.number > 1 ? state.doc.line(line.number - 1).text.trim() : '';
    const below = line.number < state.doc.lines ? state.doc.line(line.number + 1).text.trim() : null;
    const lead = blank ? (above ? '\n' : '') : '\n\n';
    const text = tableMarkdown(table);
    const at = blank ? line.from : line.to;
    // The table always has an empty line after it, so there is a place to go on writing.
    const tail = below === null ? '\n\n' : below ? '\n' : '';
    view.dispatch({
      changes: { from: at, to: line.to, insert: lead + text + tail },
      selection: { anchor: Math.min(at + lead.length + text.length + 1, at + lead.length + text.length + tail.length) },
      annotations: fromTable.of(true),
      userEvent: 'input.table',
    });
    viewOfTable(view, at + lead.length)?.focusCell(focus.row, focus.column);
    return true;
  };
}

export const insertSmallTable: Command = insertTable(emptyTable(3, 3));

/** Runs `command` in the table cell that has the focus; false when no cell has it. */
export function runInFocusedCell(view: EditorView, command: StateCommand | null): boolean {
  const dom = document.activeElement?.closest<HTMLElement>('.cm-md-table');
  const table = dom && view.contentDOM.contains(dom) ? views.get(dom) : undefined;
  if (!table) return false;
  if (command) table.runInCell(command);
  return true;
}

/** Tables drawn and written as tables. */
export function noteTables() {
  return [
    focusState,
    EditorView.focusChangeEffect.of((_state, focused) => editorFocused.of(focused)),
    tables,
    separateTables,
    keymap.of([
      { key: 'ArrowDown', run: enterTable(1, false) },
      { key: 'ArrowUp', run: enterTable(-1, false) },
      { key: 'ArrowRight', run: enterTable(1, true) },
      { key: 'ArrowLeft', run: enterTable(-1, true) },
      { key: 'Backspace', run: enterTable(-1, true) },
      { key: 'Delete', run: enterTable(1, true) },
    ]),
  ];
}
