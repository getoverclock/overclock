import { el } from '@/core/dom/create-element';
import { byUser, onUserToggle } from '@/core/dom/user-gesture';
import {
  isColumnChoiceEmpty,
  kindOfTable,
  type ListedColumn,
  listedColumns,
  moveListedColumn,
  onColumnChoiceChanged,
  resetColumns,
  showListedColumn,
} from '@/platforms/codeforces/table-column-choice';
import { columnCell } from '@/platforms/codeforces/table-columns';
import { makeBarLayer } from '@/platforms/codeforces/ui/bar-menu';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { dragRows, slideRows } from '@/platforms/codeforces/ui/row-drag';

const COLUMNS_ICON = ['M4 5h16v14H4z', 'M9.5 5v14', 'M14.5 5v14'];
const GRIP_ICON = ['M9 6h.01', 'M15 6h.01', 'M9 12h.01', 'M15 12h.01', 'M9 18h.01', 'M15 18h.01'];
/** On the head that holds the button, so the button can stand at its end. */
const HEAD_ATTRIBUTE = 'data-oc-columns-head';
const PLACE_ATTRIBUTE = 'data-place';

interface ColumnsButton {
  readonly button: HTMLButtonElement;
  readonly layer: HTMLElement;
  readonly draw: () => void;
}

const buttons = new Map<HTMLTableElement, ColumnsButton>();
let isFollowing = false;

function columnRow(column: ListedColumn): HTMLElement {
  const { role, name, isShown, isFixed, isMovable } = column;
  return el('li', { class: 'oc-columns__row', 'data-column': role }, [
    isMovable
      ? el(
          'button',
          {
            type: 'button',
            class: 'oc-columns__grip',
            title: 'Drag, or press the up and down arrow keys, to move',
            'aria-label': `Move ${name}`,
          },
          lineIcon(GRIP_ICON, 14),
        )
      : el('span', { class: 'oc-columns__no-grip' }),
    el('label', { class: 'oc-checkbox oc-columns__label' }, [
      el('input', { type: 'checkbox', checked: isShown || isFixed ? true : null, disabled: isFixed ? true : null }),
      el('span', { class: 'oc-columns__name' }, name),
    ]),
  ]);
}

/** The list of columns: a row for each with a grip, a checkbox and its name, and Reset under them. */
function columnsPanel(table: HTMLTableElement, layer: HTMLElement): () => void {
  const list = el('ul', { class: 'oc-columns__list' });
  const reset = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--sm',
      onclick: byUser(() => {
        resetColumns(table);
        focusIn('.oc-columns__row', 'input:enabled');
      }),
    },
    'Reset',
  );
  layer.replaceChildren(list, el('div', { class: 'oc-columns__foot' }, reset));

  function focusIn(row: string, control: string): void {
    list.querySelector<HTMLElement>(`${row} ${control}`)?.focus({ preventScroll: true });
  }
  const rowOf = (role: string): string => `.oc-columns__row[data-column="${role}"]`;

  const draw = (): void => {
    const kind = kindOfTable(table);
    const columns = listedColumns(table);
    const rows = new Map([...list.children].map((row) => [(row as HTMLElement).dataset.column, row]));
    const next = columns.map((column) => {
      const row = rows.get(column.role) ?? newRow(column);
      const box = row.querySelector('input');
      if (box) box.checked = column.isShown || column.isFixed;
      return row;
    });
    // A row that stays in its place keeps the focus.
    if (next.length !== list.children.length || next.some((row, index) => row !== list.children[index]))
      list.replaceChildren(...next);
    reset.disabled = !kind || isColumnChoiceEmpty(kind);
  };

  function newRow(column: ListedColumn): HTMLElement {
    const row = columnRow(column);
    const box = row.querySelector('input');
    if (box)
      onUserToggle(box, (isOn) => {
        showListedColumn(table, column.role, isOn);
      });
    return row;
  }

  list.addEventListener(
    'keydown',
    byUser((event) => {
      const grip = event.target instanceof Element ? event.target.closest('.oc-columns__grip') : null;
      const role = grip?.closest<HTMLElement>('.oc-columns__row')?.dataset.column;
      if (role === undefined || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
      event.preventDefault();
      const roles = listedColumns(table).map((column) => column.role);
      const to = roles.indexOf(role) + (event.key === 'ArrowUp' ? -1 : 1);
      if (to < 0 || to >= roles.length) return;
      slideRows(list, () => {
        moveListedColumn(table, role, to);
      });
      focusIn(rowOf(role), '.oc-columns__grip');
    }),
  );
  dragRows({
    list,
    scroller: layer,
    handle: '.oc-columns__grip',
    blocks: () => ([...list.children] as HTMLElement[]).map((row) => [row]),
    lifted: (row) => {
      row.setAttribute('data-lifted', '');
    },
    dropped: (row, index, settle) => {
      row.removeAttribute('data-lifted');
      const role = row.dataset.column ?? '';
      slideRows(list, () => {
        settle();
        moveListedColumn(table, role, index);
      });
      focusIn(rowOf(role), '.oc-columns__grip');
    },
    cancelled: (settle) => {
      for (const row of list.children) row.removeAttribute('data-lifted');
      slideRows(list, settle);
    },
  });
  return draw;
}

function makeColumnsButton(table: HTMLTableElement): ColumnsButton {
  const word = el('span', { class: 'oc-columns-button__word' });
  const count = el('span', { class: 'oc-columns-button__count' });
  const button = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--sm oc-columns-button',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
      // In the head of a table a press must not sort the table.
      onclick: (event: Event) => {
        event.stopPropagation();
      },
    },
    [lineIcon(COLUMNS_ICON, 16), word, count],
  );
  // At the end of the page: inside a head, a drag in the list would drag the column.
  const layer = el('div', { class: 'oc oc-columns', role: 'dialog', 'aria-label': 'Columns' });
  makeBarLayer(layer, {
    trigger: button,
    align: 'end',
    focus: () => layer.querySelector<HTMLElement>('input:enabled'),
  });
  let drawPanel: (() => void) | null = null;
  layer.addEventListener('beforetoggle', (event) => {
    if (event.target !== layer || event.newState !== 'open') return;
    drawPanel ??= columnsPanel(table, layer);
    drawPanel();
  });
  layer.addEventListener('toggle', (event) => {
    if (event.target === layer) button.setAttribute('aria-expanded', String(event.newState === 'open'));
  });
  button.popoverTargetElement = layer;
  document.body.append(layer);

  const draw = (): void => {
    const hidden = listedColumns(table).filter(({ isShown, isFixed }) => !isShown && !isFixed).length;
    const text = hidden ? `Columns, ${String(hidden)} hidden` : 'Columns';
    word.textContent = text;
    count.textContent = hidden ? String(hidden) : '';
    button.title = text;
    button.setAttribute('aria-label', text);
    if (layer.matches(':popover-open')) drawPanel?.();
  };
  draw();
  return { button, layer, draw };
}

/**
 * The button that lists the columns of the table in `frame`, or null for a table whose columns are not remembered. The
 * caller puts it in the tool row; with no tool row {@link putColumnsButtonInHead} finds it a place.
 */
export function columnsButton(frame: Element, place: 'bar' | 'label' | 'head'): HTMLButtonElement | null {
  const table = frame.querySelector<HTMLTableElement>('table');
  if (!table || !kindOfTable(table)) return null;
  if (!isFollowing) {
    isFollowing = true;
    onColumnChoiceChanged(() => {
      for (const [drawn, { draw }] of buttons) if (drawn.isConnected) draw();
    });
  }
  let own = buttons.get(table);
  if (!own) {
    own = makeColumnsButton(table);
    buttons.set(table, own);
  }
  own.draw();
  own.button.setAttribute(PLACE_ATTRIBUTE, place);
  return own.button;
}

/** Puts the button at the end of the widest head, the name of the problem or person: it is always shown. */
export function putColumnsButtonInHead(frame: Element): void {
  const button = columnsButton(frame, 'head');
  const row = frame.querySelector('table')?.rows[0];
  const head = columnCell(row, 'name') ?? columnCell(row, 'problem') ?? columnCell(row, 'who');
  if (!button || !head || button.parentElement === head) return;
  head.setAttribute(HEAD_ATTRIBUTE, '');
  head.append(button);
}

export function removeColumnsButton(frame: Element): void {
  const table = frame.querySelector<HTMLTableElement>('table');
  const own = table && buttons.get(table);
  if (!own) return;
  own.button.closest(`[${HEAD_ATTRIBUTE}]`)?.removeAttribute(HEAD_ATTRIBUTE);
  own.button.remove();
  own.layer.remove();
  buttons.delete(table);
}
