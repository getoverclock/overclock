import { el } from '@/core/dom/create-element';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

/** One row of a picker list. Rows have a fixed height per kind, so the list can draw only the rows in view. */
export interface PickerRow {
  readonly key: string;
  /** A heading that expands acts like an option. */
  readonly kind: 'heading' | 'option' | 'note';
  readonly height: number;
  /** The native select value an option sets; null for a group header, which only expands. */
  readonly value?: string | null;
  readonly depth?: number;
  /** Set for a row that expands: true while it is open. */
  readonly expanded?: boolean;
  readonly selected?: boolean;
  /** The row's accessible name. */
  readonly label: string;
  readonly render: (row: HTMLElement) => void;
}

/** Buttons under the search field that show one part of the list each. The first one shows all of it. */
export interface PickerFilters {
  readonly label: string;
  readonly choices: readonly { readonly value: string; readonly label: string }[];
  readonly choose: (value: string) => void;
}

export interface PickerOptions {
  /** Unique per page, the prefix of the element ids. */
  readonly id: string;
  /** The filter's name on the trigger ("Country"). */
  readonly name: string;
  readonly searchLabel: string;
  readonly emptyText: string;
  readonly rows: (query: string) => readonly PickerRow[];
  readonly choose: (value: string) => void;
  readonly filters?: PickerFilters;
  /** Expands or collapses the row with `key`. */
  readonly toggle?: (key: string) => void;
  /** Fills the trigger's value slot and tells whether the filter is on. */
  readonly renderValue: (slot: HTMLElement) => boolean;
  /** The trigger is the title of the page of a chosen place: its value alone, in the size of a heading. */
  readonly asTitle?: boolean;
}

export interface Picker {
  readonly control: HTMLElement;
  readonly trigger: HTMLButtonElement;
  /** Reads the rows again, for example after the index finished or a row expanded. */
  readonly refresh: () => void;
  readonly isOpen: () => boolean;
  readonly setDisabled: (disabled: boolean) => void;
}

const OVERSCAN_PX = 240;
const CHEVRON = ['m6 9 6 6 6-6'];

/**
 * A filter bar control that opens a searchable list box over a fixed set of rows. Only the rows in view are in the DOM,
 * so a list of 20,000 organizations opens as fast as a list of 20 countries. The search field keeps the focus and
 * points at the active row with `aria-activedescendant`.
 */
export function locationPicker(options: PickerOptions): Picker {
  const { id } = options;
  const value = el('span', { class: 'oc-filter-bar__value oc-loc-value' });
  const trigger = el(
    'button',
    {
      type: 'button',
      class: options.asTitle
        ? 'oc-place-head__title oc-loc-title'
        : 'oc-button oc-button--sm oc-filter-bar__trigger oc-loc-trigger',
      'aria-haspopup': 'listbox',
      'aria-expanded': 'false',
      'aria-controls': `${id}-panel`,
      title: options.asTitle ? `Choose another ${options.name.toLowerCase()}` : null,
    },
    [
      options.asTitle ? null : el('span', { class: 'oc-filter-bar__name' }, options.name),
      value,
      lineIcon(CHEVRON, options.asTitle ? 16 : 14),
    ],
  );
  const search = el('input', {
    type: 'text',
    class: 'oc-loc-search',
    placeholder: options.searchLabel,
    role: 'combobox',
    'aria-expanded': 'true',
    'aria-controls': `${id}-list`,
    'aria-autocomplete': 'list',
    'aria-label': options.searchLabel,
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const filterButtons = (options.filters?.choices ?? []).map(({ value: choice, label }, at) =>
    el('button', { type: 'button', value: choice, 'aria-pressed': String(at === 0) }, label),
  );
  const filterRow =
    options.filters &&
    el(
      'div',
      { class: 'oc-segmented oc-segmented--sm oc-loc-filters', role: 'group', 'aria-label': options.filters.label },
      filterButtons,
    );
  const spacer = el('div', { class: 'oc-loc-spacer' });
  const list = el('div', { class: 'oc-loc-list', role: 'listbox', id: `${id}-list`, 'aria-label': options.name }, [
    spacer,
  ]);
  const empty = el('div', { class: 'oc-loc-empty', hidden: true }, options.emptyText);
  const panel = el(
    'div',
    { class: 'oc-popover oc-filter-bar__panel oc-loc-panel', id: `${id}-panel`, hidden: true, 'data-oc-loc': id },
    [search, filterRow ?? null, list, empty],
  );
  const control = el(
    'div',
    { class: 'oc-filter-bar__control oc-filter-bar__control--menu oc-loc-control', 'data-oc-loc': id },
    [options.asTitle ? el('h2', {}, trigger) : trigger, panel],
  );

  let rows: readonly PickerRow[] = [];
  let offsets: number[] = [0];
  let active = -1;
  let frame = 0;

  function isActionable(index: number): boolean {
    const row = rows[index];
    return row?.kind === 'option' || (row?.kind === 'heading' && row.expanded !== undefined);
  }

  function rowAt(top: number): number {
    let low = 0;
    let high = rows.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((offsets[middle + 1] ?? 0) <= top) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  function drawRow(index: number): HTMLElement {
    const row = rows[index];
    if (!row) return el('div');
    const node = el('div', {
      class: `oc-loc-row oc-loc-row--${row.kind}`,
      id: `${id}-row-${index}`,
      'data-index': index,
      style: { top: `${offsets[index] ?? 0}px`, height: `${row.height}px`, '--oc-loc-depth': row.depth ?? 0 },
    });
    if (isActionable(index)) {
      node.setAttribute('role', 'option');
      node.setAttribute('aria-selected', String(row.selected === true));
      node.setAttribute('aria-setsize', String(rows.length));
      node.setAttribute('aria-posinset', String(index + 1));
      node.setAttribute('aria-label', row.label);
      if (row.expanded !== undefined) node.setAttribute('aria-expanded', String(row.expanded));
      if (index === active) node.setAttribute('data-oc-active', '');
    } else {
      node.setAttribute('role', 'presentation');
    }
    row.render(node);
    return node;
  }

  function draw(): void {
    frame = 0;
    const top = Math.max(0, list.scrollTop - OVERSCAN_PX);
    const bottom = list.scrollTop + list.clientHeight + OVERSCAN_PX;
    const drawn: HTMLElement[] = [];
    for (let index = rowAt(top); index < rows.length && (offsets[index] ?? 0) < bottom; index++)
      drawn.push(drawRow(index));
    spacer.replaceChildren(...drawn);
    list.toggleAttribute('data-oc-more', bottom - OVERSCAN_PX < (offsets.at(-1) ?? 0) - 1);
  }

  function scheduleDraw(): void {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function setActive(index: number, scroll = true): void {
    active = isActionable(index) ? index : -1;
    if (active === -1) search.removeAttribute('aria-activedescendant');
    else search.setAttribute('aria-activedescendant', `${id}-row-${active}`);
    if (scroll && active !== -1) {
      const rowTop = offsets[active] ?? 0;
      const rowBottom = offsets[active + 1] ?? rowTop;
      if (rowTop < list.scrollTop) list.scrollTop = rowTop;
      else if (rowBottom > list.scrollTop + list.clientHeight) list.scrollTop = rowBottom - list.clientHeight;
    }
    draw();
  }

  function read(keepActiveKey?: string): void {
    rows = options.rows(search.value);
    offsets = [0];
    for (const row of rows) offsets.push((offsets.at(-1) ?? 0) + row.height);
    spacer.style.height = `${offsets.at(-1) ?? 0}px`;
    empty.hidden = rows.length > 0;
    list.hidden = rows.length === 0;
    // Only a note: the rows are still to come, so the list already has the height it will have with them.
    list.toggleAttribute('data-oc-waiting', rows.length > 0 && rows.every((row) => row.kind === 'note'));
    const kept = keepActiveKey === undefined ? -1 : rows.findIndex((row) => row.key === keepActiveKey);
    const selected = rows.findIndex((row) => row.selected === true);
    const first = rows.findIndex((row) => row.kind === 'option');
    setActive(kept !== -1 ? kept : search.value || selected === -1 ? first : selected);
  }

  function step(delta: number): void {
    if (rows.length === 0) return;
    let index = active;
    let tries = rows.length;
    do index = (index + delta + rows.length) % rows.length;
    while (!isActionable(index) && --tries > 0);
    setActive(index);
  }

  function edge(last: boolean): void {
    const indexes = rows.map((_, index) => index).filter(isActionable);
    setActive((last ? indexes.at(-1) : indexes[0]) ?? -1);
  }

  function onOutsidePointer(event: PointerEvent): void {
    if (event.target instanceof Node && control.contains(event.target)) return;
    close(false);
  }

  /** A panel wider than the room right of its trigger moves left, at most to the bar's left edge. */
  function keepInsideBar(): void {
    const bar = control.closest('[data-oc-filter-bar], .oc-place-head')?.getBoundingClientRect();
    if (!bar) return;
    const box = panel.getBoundingClientRect();
    const shift = Math.max(bar.left - box.left, Math.min(0, bar.right - box.right));
    if (shift < 0) panel.style.left = `${shift}px`;
  }

  /** Puts the chosen row in the middle when it lies further down than the list shows, with its neighbours around it. */
  function centreActive(): void {
    const rowTop = offsets[active] ?? 0;
    const rowBottom = offsets[active + 1] ?? rowTop;
    if (rowBottom <= list.clientHeight) return;
    list.scrollTop = (rowTop + rowBottom - list.clientHeight) / 2;
    draw();
  }

  /** Presses the button of `value` and tells the owner of the rows, which reads them again itself. */
  function chooseFilter(value: string): void {
    if (!options.filters) return;
    for (const button of filterButtons) button.setAttribute('aria-pressed', String(button.value === value));
    options.filters.choose(value);
  }
  const allFilter = options.filters?.choices[0]?.value ?? '';

  function open(query = ''): void {
    if (!panel.hidden || trigger.disabled) return;
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    chooseFilter(allFilter);
    search.value = query;
    panel.style.removeProperty('left');
    // Focus and the size reads force style and layout: done while the list is empty, they cost no rows.
    search.focus({ preventScroll: true });
    keepInsideBar();
    list.scrollTop = 0;
    read();
    centreActive();
    document.addEventListener('pointerdown', onOutsidePointer, true);
  }

  function close(returnFocus: boolean): void {
    if (panel.hidden) return;
    panel.hidden = true;
    spacer.replaceChildren();
    trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onOutsidePointer, true);
    if (returnFocus) trigger.focus({ preventScroll: true });
  }

  function activate(index: number): void {
    const row = rows[index];
    if (!row || !isActionable(index)) return;
    if (typeof row.value === 'string') {
      close(true);
      options.choose(row.value);
    } else if (row.expanded !== undefined) {
      toggle(index);
    }
  }

  function toggle(index: number): void {
    const row = rows[index];
    if (row?.expanded === undefined || !options.toggle) return;
    options.toggle(row.key);
    read(row.key);
    if (row.expanded) return;
    // The rows a folded row opened can all lie below the edge of the list: bring up as many as fit under their row.
    const depth = row.depth ?? 0;
    let last = active;
    while ((rows[last + 1]?.depth ?? 0) > depth) last++;
    const hidden = (offsets[last + 1] ?? 0) - (list.scrollTop + list.clientHeight);
    if (hidden <= 0) return;
    list.scrollTop = Math.min(offsets[active] ?? 0, list.scrollTop + hidden);
    draw();
  }

  trigger.addEventListener('click', () => {
    if (panel.hidden) open();
    else close(true);
  });
  trigger.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open();
    } else if (event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      open(event.key);
    }
  });
  search.addEventListener('input', () => {
    // A search runs over every organization, so the row must not say that it stays in one part.
    if (search.value) chooseFilter(allFilter);
    list.scrollTop = 0;
    read();
  });
  search.addEventListener('keydown', (event) => {
    const row = rows[active];
    switch (event.key) {
      case 'ArrowDown':
        step(1);
        break;
      case 'ArrowUp':
        step(-1);
        break;
      case 'Home':
        edge(false);
        break;
      case 'End':
        edge(true);
        break;
      case 'ArrowRight':
      case 'ArrowLeft':
        if (row?.expanded === undefined || row.expanded === (event.key === 'ArrowRight')) return;
        toggle(active);
        break;
      case 'Enter':
        activate(active);
        break;
      case 'Escape':
        close(true);
        break;
      case 'Tab':
        if (!filterRow || event.shiftKey) close(false);
        return;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  });
  filterRow?.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (!button) return;
    chooseFilter(button.value);
    search.value = '';
    list.scrollTop = 0;
    read();
  });
  filterRow?.addEventListener('mousedown', (event) => {
    event.preventDefault();
  });
  filterRow?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close(true);
    else if (event.key === 'ArrowDown') search.focus({ preventScroll: true });
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  panel.addEventListener('focusout', ({ relatedTarget }) => {
    if (filterRow && relatedTarget instanceof Node && !control.contains(relatedTarget)) close(false);
  });
  list.addEventListener('scroll', scheduleDraw, { passive: true });
  list.addEventListener('pointermove', (event) => {
    const node = event.target instanceof Element ? event.target.closest<HTMLElement>('.oc-loc-row') : null;
    const index = Number(node?.dataset.index ?? -1);
    if (index !== active && isActionable(index)) setActive(index, false);
  });
  list.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const node = target?.closest<HTMLElement>('.oc-loc-row');
    if (!node) return;
    const index = Number(node.dataset.index);
    if (target?.closest('.oc-loc-expand')) toggle(index);
    else activate(index);
  });
  // A click on the list must not move the focus out of the search field, which owns the keyboard.
  list.addEventListener('mousedown', (event) => {
    event.preventDefault();
  });

  function refreshValue(): void {
    value.replaceChildren();
    control.toggleAttribute('data-oc-on', options.renderValue(value));
  }
  refreshValue();

  return {
    control,
    trigger,
    refresh: () => {
      refreshValue();
      if (!panel.hidden) read(rows[active]?.key);
    },
    isOpen: () => !panel.hidden,
    setDisabled: (disabled) => {
      trigger.disabled = disabled;
      control.toggleAttribute('data-oc-disabled', disabled);
    },
  };
}
