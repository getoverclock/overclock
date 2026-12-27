import { el } from '@/core/dom/create-element';
import {
  columnsButton,
  putColumnsButtonInHead,
  removeColumnsButton,
} from '@/platforms/codeforces/components/columns-button/columns-button';
import { contestsLayout } from '@/platforms/codeforces/contests-layout';
import { COLUMN_ATTRIBUTE, COLUMN_KIND_ATTRIBUTE, nameTableColumns } from '@/platforms/codeforces/table-columns';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import type { SkinAdapter } from './adapter';

const ONE_LINE_ATTRIBUTE = 'data-oc-table-oneline';
const COLUMNS_ATTRIBUTE = 'data-oc-cols';
const CONTENT_WIDTH_ATTRIBUTE = 'data-oc-table-fit';
const TOOLS_PLACE_ATTRIBUTE = 'data-oc-table-tools';
const PAGE_CONTROLS_ATTRIBUTE = 'data-oc-table-page-controls';
/** The leaderboard, whose rows and columns the ratings adapters and the kit lay out. */
const RATINGS_LIST = '.ratingsDatatable';
const DENSE_COLUMNS = 5;
const SHORT_CELL_TEXT = 24;
const CAPTION_ATTRIBUTE = 'data-oc-table-caption';
const SAMPLE_ROWS = 40;
const NUMBER_CELL = /^[\d\s,.:()+\-\u2212%x/]+$/;
const GENERIC_CAPTIONS = new Set(['problems', 'general', 'contest status', 'standings']);

const SOLVED_COUNT_TITLE = 'Participants solved the problem';
const RAW_COUNT = /^\s*x(\d+)\s*$/;
const originalCounts = new WeakMap<Text, string>();

/** Codeforces prints a solved count as "x4837" after a person bitmap; it reads as a grouped number. */
function formatSolvedCounts(frame: Element): void {
  for (const link of frame.querySelectorAll(`a[title='${SOLVED_COUNT_TITLE}']`)) {
    const text = lastTextNode(link);
    const count = text ? RAW_COUNT.exec(text.data.replace(/\u00a0/g, ' ')) : null;
    if (!text || !count || originalCounts.has(text)) continue;
    originalCounts.set(text, text.data);
    text.data = Number(count[1]).toLocaleString('en-US');
  }
}

function restoreSolvedCounts(frame: Element): void {
  for (const link of frame.querySelectorAll(`a[title='${SOLVED_COUNT_TITLE}']`)) {
    const text = lastTextNode(link);
    const original = text ? originalCounts.get(text) : undefined;
    if (!text || original === undefined) continue;
    text.data = original;
    originalCounts.delete(text);
  }
}

const originalHeads = new WeakMap<Element, { text: Text; value: string; title: string | null }>();

/**
 * Words for Codeforces' raw head marks. Standings and rating pages give "#" its meaning there; elsewhere "#" stays,
 * because it heads an id column.
 */
function headWord(mark: string, context: 'standings' | 'ratings' | 'other', column: string | null): string | null {
  if (context === 'ratings')
    return { '#': 'Contests', '=': 'Rating', '': column === 'place' ? 'Rank' : null }[mark] ?? null;
  if (context === 'standings' && mark === '#') return 'Rank';
  return { '=': 'Score', '*': 'Hacks', 'virt.': 'Virtual', 'Fav.': '', Lang: 'Language' }[mark] ?? null;
}

function headContext(frame: Element): 'standings' | 'ratings' | 'other' {
  const path = location.pathname;
  if (path.startsWith('/ratings')) return 'ratings';
  if (frame.querySelector('table.standings') || path.includes('/standings')) return 'standings';
  return 'other';
}

function lastTextNode(cell: Element): Text | null {
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  let found: Text | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeValue?.trim()) found = node as Text;
  }
  return found;
}

function renameHeads(frame: Element, head: Element): void {
  const context = headContext(frame);
  const countColumn = frame.querySelector(`tr > td > a[title='${SOLVED_COUNT_TITLE}']`) !== null;
  [...head.children].forEach((cell) => {
    const column = cell.getAttribute(COLUMN_ATTRIBUTE);
    const sortLink = cell.querySelector<HTMLElement>('a.non-decorated[title]');
    if (sortLink) {
      renameSortLink(sortLink);
      return;
    }
    const mark = cell.textContent.replace(/\u00a0/g, ' ').trim();
    const lastBlank = mark === '' && countColumn && column === 'count';
    const word = lastBlank ? 'Solved' : headWord(mark, context, column);
    if (word === null || originalHeads.has(cell)) return;
    if (word === '') {
      cell.setAttribute('data-oc-head-icon', 'star');
      cell.setAttribute('title', mark);
      return;
    }
    let text = lastTextNode(cell);
    if (!text) {
      text = document.createTextNode('');
      cell.append(text);
    }
    originalHeads.set(cell, { text, value: text.nodeValue ?? '', title: cell.getAttribute('title') });
    text.nodeValue = word;
    if (mark) cell.setAttribute('title', mark);
  });
}

const SORT_LINK_WORDS: Record<string, string> = { Difficulty: 'Rating' };
const originalSortTitles = new WeakMap<HTMLElement, string>();

/** A sort link already shows its title as the head's label, so its cell gets no second word; only the title changes. */
function renameSortLink(link: HTMLElement): void {
  const title = link.getAttribute('title') ?? '';
  const word = SORT_LINK_WORDS[title];
  if (!word || originalSortTitles.has(link)) return;
  originalSortTitles.set(link, title);
  link.setAttribute('title', word);
}

function restoreHeads(frame: Element): void {
  for (const link of frame.querySelectorAll<HTMLElement>('th a.non-decorated[title]')) {
    const title = originalSortTitles.get(link);
    if (title === undefined) continue;
    link.setAttribute('title', title);
    originalSortTitles.delete(link);
  }
  for (const cell of frame.querySelectorAll('th')) {
    cell.removeAttribute('data-oc-head-icon');
    const original = originalHeads.get(cell);
    if (!original) continue;
    original.text.nodeValue = original.value;
    if (original.title === null) cell.removeAttribute('title');
    else cell.setAttribute('title', original.title);
    originalHeads.delete(cell);
  }
}

type ColumnKind = 'number' | 'short' | 'name';

/**
 * The kind of each column by its sampled cells: numbers, counts and times; short text such as handles and dates; the
 * rest, which has none. The text column with the longest cells is the flexible one, the name.
 */
function columnKinds(table: Element, columns: number): (ColumnKind | undefined)[] {
  const rows = [...table.querySelectorAll('tr')].filter((row) => row.querySelector('td')).slice(0, SAMPLE_ROWS);
  const kinds: (ColumnKind | undefined)[] = Array.from({ length: columns });
  const texts: { column: number; longest: number; total: number }[] = [];
  for (let index = 0; index < columns; index++) {
    const cells = rows.map((row) => visibleText(row.children[index]));
    const filled = cells.filter(Boolean);
    if (filled.length > 0 && filled.every((text) => NUMBER_CELL.test(text))) kinds[index] = 'number';
    else
      texts.push({
        column: index,
        longest: Math.max(0, ...filled.map((text) => text.length)),
        total: filled.reduce((sum, text) => sum + text.length, 0),
      });
  }
  const flexible = texts.reduce<(typeof texts)[number] | null>(
    (best, text) => (best === null || text.total > best.total ? text : best),
    null,
  );
  for (const text of texts) if (text !== flexible && text.longest <= SHORT_CELL_TEXT) kinds[text.column] = 'short';
  if (flexible) kinds[flexible.column] = 'name';
  return kinds;
}

function markColumnKinds(table: HTMLTableElement, columns: number): void {
  const kinds = columnKinds(table, columns);
  for (const row of table.rows) {
    if (row.children.length !== columns) continue;
    [...row.children].forEach((cell, index) => {
      const kind = kinds[index];
      if (kind) cell.setAttribute(COLUMN_KIND_ATTRIBUTE, kind);
    });
  }
}

/** A cell's text without the scripts Codeforces puts in some cells (favourite stars), which are not shown. */
function visibleText(cell: Element | undefined): string {
  if (!cell) return '';
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (!node.parentElement?.closest('script, style')) text += node.nodeValue ?? '';
  return text.replace(/\s+/g, ' ').trim();
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/\bfav\./g, 'favourite')
    .replace(/[^\p{L}\p{N}_' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Names the page already shows in its head row: the current tabs and the document title's first part. */
function pageNames(): string[] {
  const names = [
    ...document.querySelectorAll('.second-level-menu-list .current, .menu-list .current, .oc-head__title'),
  ].map((element) => normalize(element.textContent));
  names.push(normalize(document.title.split(' - ')[0] ?? ''));
  return names.filter(Boolean);
}

/** The submissions of a person without a row: only the caption "<handle> submissions" says whose page it is. */
function namesUnseenOwner(): boolean {
  const owner = /^\/submissions\/([^/]+)/.exec(location.pathname)?.[1]?.toLowerCase();
  if (!owner || document.readyState === 'loading') return false;
  const people = document.querySelectorAll('#pageContent .datatable a[href^="/profile/"]');
  return ![...people].some((person) => person.textContent.trim().toLowerCase() === owner);
}

/** A caption repeats the page when it is a generic name or names what the head row names. */
function captionRepeatsPage(caption: string, alone: boolean): boolean {
  const text = normalize(caption);
  if (location.pathname.startsWith('/ratings') && text.startsWith('rating')) return true;
  // The page of chosen contests has no menu that names it, and Overclock's title comes after the table.
  if (location.pathname.startsWith('/contests/') && text === 'contests') return true;
  // The page of Talks has one table, "<handle>'s talks".
  if (/^\/usertalk\/?$/.test(location.pathname) && text.endsWith('talks')) return true;
  if (GENERIC_CAPTIONS.has(text)) return true;
  const names = pageNames();
  if (names.includes(text)) return true;
  if (namesUnseenOwner()) return false;
  const words = text.split(' ');
  return alone && words.length <= 2 && names.some((name) => name.split(' ').at(-1) === words.at(-1));
}

/** One caption per table: while the page parses, the box around a table is not marked yet and looks like a caption. */
const captionedTables = (): number =>
  [...document.querySelectorAll('#pageContent .datatable')].filter(tableTitle).length;

const captionText = (title: Element): Node | undefined =>
  [...title.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.nodeValue?.trim());

/** Marks the caption as a section label or as a repeat of the page, which is not shown. */
function markCaption(frame: Element): void {
  const title = frame.querySelector(':scope > div:not([class], [data-oc-table-holder])');
  if (!title) return;
  const marked = title.querySelector(`[${CAPTION_ATTRIBUTE}]`);
  if (marked) {
    // Read while the page was parsed, before a second table made this one a section or the head row had its title.
    const isRepeat = captionRepeatsPage(marked.textContent, captionedTables() <= 1);
    marked.setAttribute(CAPTION_ATTRIBUTE, isRepeat ? 'repeat' : 'label');
    return;
  }
  const text = captionText(title);
  if (!text) {
    clearInlinePlacement(title);
    clearInlinePlacement(title.querySelector(':scope > div'));
    return;
  }
  const repeats = captionRepeatsPage(text.nodeValue ?? '', captionedTables() <= 1);
  const span = document.createElement('span');
  span.setAttribute(CAPTION_ATTRIBUTE, repeats ? 'repeat' : 'label');
  title.insertBefore(span, text);
  span.append(text);
  clearInlinePlacement(title);
  clearInlinePlacement(title.querySelector(':scope > div'));
}

function unmarkCaption(frame: Element): void {
  restoreInlinePlacement(frame);
  for (const span of frame.querySelectorAll(`span[${CAPTION_ATTRIBUTE}]`)) span.replaceWith(...span.childNodes);
}

const movedPageControls = new WeakMap<Element, { holder: Element; parent: Node; next: Node | null }[]>();
const placedStyles = new WeakMap<HTMLElement, string>();

/** Codeforces places the caption row, its tools and the page controls with inline offsets; the tool row lays them out. */
function clearInlinePlacement(element: Element | null | undefined): void {
  if (!(element instanceof HTMLElement) || placedStyles.has(element)) return;
  placedStyles.set(element, element.getAttribute('style') ?? '');
  for (const property of ['position', 'top', 'right', 'bottom', 'float']) element.style.removeProperty(property);
}

function restoreInlinePlacement(frame: Element): void {
  for (const element of frame.querySelectorAll<HTMLElement>(':scope > div, :scope > div > div')) {
    const style = placedStyles.get(element);
    if (style === undefined) continue;
    element.setAttribute('style', style);
    placedStyles.delete(element);
  }
}

/**
 * Codeforces floats a table's page controls ("my only", "friends only", "Only rated") above the table on their own
 * row. They move into the table's tool row, so the table has one row of controls.
 */
function movePageControls(frame: Element): void {
  const content = frame.closest('#pageContent');
  if (content?.querySelector('.datatable') !== frame) return;
  const title = frame.querySelector(':scope > div:not([class], [data-oc-table-holder])');
  const holders = [...content.children].filter(
    (child) =>
      child.matches("div[style*='float:right'], div[style*='float: right']") &&
      child.querySelectorAll(':scope > form :is(input[type=checkbox], select)').length === 1 &&
      !child.querySelector('table'),
  );
  if (!title || holders.length === 0 || movedPageControls.has(frame)) return;
  const tools = title.querySelector(':scope > div:not([data-oc-table-page-controls])');
  movedPageControls.set(
    frame,
    holders.map((holder) => ({ holder, parent: holder.parentNode as Node, next: holder.nextSibling })),
  );
  for (const holder of holders) {
    holder.setAttribute(PAGE_CONTROLS_ATTRIBUTE, '');
    title.insertBefore(holder, tools);
    clearInlinePlacement(holder);
  }
}

function restorePageControls(frame: Element): void {
  const moved = movedPageControls.get(frame);
  if (!moved) return;
  restoreInlinePlacement(frame);
  for (const { holder, parent, next } of [...moved].reverse()) {
    holder.removeAttribute(PAGE_CONTROLS_ATTRIBUTE);
    parent.insertBefore(holder, next?.parentNode === parent ? next : null);
  }
  movedPageControls.delete(frame);
}

const TOOLS_WIDTH_PROPERTY = '--oc-table-tools-width';
const toolsInFilterBar = new WeakMap<
  Element,
  { title: Element; nodes: Element[]; controls: HTMLElement[]; clear: () => void }
>();
const toolsWidthObservers = new WeakMap<Element, ResizeObserver>();

/**
 * Native table tools that Codeforces binds at page load with selectors under `.datatable` and that find their table
 * by walking up from themselves. An adapter never moves them; the filter bar holds controls that forward to them.
 */
export const SITE_BOUND_TABLE_TOOLS = [
  '.datatable .filter',
  '.datatable .filter *',
  '.datatable .closed',
  '.datatable .rowCount',
  '.userListMarker',
] as const;

const SEARCH_ICON = ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'm20 20-4-4'];
const CLOSE_ICON = ['M6 6l12 12', 'M18 6 6 18'];
const LIST_ICON = ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'];

function iconButton(label: string, icon: readonly string[], className: string): HTMLButtonElement {
  return el(
    'button',
    {
      type: 'button',
      class: `oc-button oc-button--ghost oc-button--icon oc-button--sm ${className}`,
      'aria-label': label,
      title: label,
    },
    [lineIcon(icon, 16)],
  );
}

/** Codeforces' row filter runs on `keyup` of its own input, so the forwarded value reaches it through that event. */
function filterRows(native: HTMLInputElement, value: string): void {
  native.value = value;
  native.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
}

function searchControl(native: HTMLInputElement): { control: HTMLElement; clear: () => void } {
  const toggle = iconButton('Search the table', SEARCH_ICON, 'oc-table-search__toggle');
  const close = iconButton('Clear and close the search', CLOSE_ICON, 'oc-table-search__close');
  const field = el('input', {
    type: 'text',
    class: 'oc-input oc-table-search__field',
    placeholder: 'Filter rows',
    'aria-label': 'Filter rows',
  });
  const control = el('span', { class: 'oc-table-search', 'data-oc-works-alone': 'table-search' }, [
    toggle,
    field,
    close,
  ]);
  toggle.setAttribute('aria-expanded', 'false');
  const clear = (): void => {
    if (native.value) filterRows(native, '');
  };
  const shut = (): void => {
    field.value = '';
    clear();
    control.removeAttribute('data-oc-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus();
  };
  toggle.addEventListener('click', () => {
    control.setAttribute('data-oc-open', '');
    toggle.setAttribute('aria-expanded', 'true');
    field.focus();
  });
  field.addEventListener('input', () => {
    filterRows(native, field.value);
  });
  field.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    shut();
  });
  close.addEventListener('click', shut);
  return { control, clear };
}

function listsButton(marker: HTMLElement): HTMLElement {
  const button = iconButton('Your lists', LIST_ICON, 'oc-table-lists');
  button.setAttribute('data-oc-works-alone', 'lists-of-table');
  button.addEventListener('click', () => {
    marker.click();
  });
  return button;
}

function tableTitle(frame: Element): Element | null {
  return frame.querySelector(':scope > div:not([class], [data-oc-table-holder])');
}

function filterBarToolsSlot(frame: Element): Element | null {
  return frame.parentElement?.querySelector(':scope > [data-oc-filter-bar] > [data-oc-filter-bar-tools]') ?? null;
}

function stopMeasuringTools(frame: HTMLElement): void {
  toolsWidthObservers.get(frame)?.disconnect();
  toolsWidthObservers.delete(frame);
  frame.style.removeProperty(TOOLS_WIDTH_PROPERTY);
}

/**
 * Puts a table's tools (page controls, search, list marker) in one place, in this order of preference: the end slot of
 * the filter bar above the table, the right end of the table's section label row, or the right end of the head row.
 * In the head row the last column reserves the tools' measured width, so its head and values stay aligned under them.
 * The contest list always takes its label row: its columns have fixed widths and nothing to reserve, and its count
 * stands with the tools (D200).
 * In the filter bar, the page controls move and the native search and list marker stay in the table, hidden, behind
 * Overclock controls that forward to them.
 */
export function placeTableTools(frame: HTMLElement, barAllowed = true): void {
  const title = tableTitle(frame);
  if (!title || toolsInFilterBar.has(frame)) return;
  const slot = barAllowed ? filterBarToolsSlot(frame) : null;
  if (slot) {
    const nodes = [...title.querySelectorAll(`:scope > [${PAGE_CONTROLS_ATTRIBUTE}]`)];
    const columns = columnsButton(frame, 'bar');
    const controls: HTMLElement[] = [];
    let clear = (): void => undefined;
    const marker = title.querySelector<HTMLElement>(':scope > i.userListMarker');
    if (marker) controls.push(listsButton(marker));
    const native = title.querySelector<HTMLInputElement>(':scope > div > span.filter > input');
    // The bar of the ratings has a search of its own, which knows the titles of the ranks between the rows.
    if (native && !frame.matches(RATINGS_LIST)) {
      const search = searchControl(native);
      controls.push(search.control);
      clear = search.clear;
    }
    toolsInFilterBar.set(frame, { title, nodes, controls: columns ? [columns, ...controls] : controls, clear });
    // Before a search field that the bar has already, so the field stays where it is.
    if (columns) slot.prepend(columns);
    slot.append(...nodes, ...controls);
    stopMeasuringTools(frame);
    frame.setAttribute(TOOLS_PLACE_ATTRIBUTE, 'bar');
    return;
  }
  // Page controls are too wide to reserve in the last column; they stay on the label row until a filter bar takes them.
  if (
    (contestsLayout() !== null && frame.closest('.contestList, .contests-table')) ||
    title.querySelector(
      `:scope > span[${CAPTION_ATTRIBUTE}='label'], :scope > [${PAGE_CONTROLS_ATTRIBUTE}] :is(input, select)`,
    )
  ) {
    stopMeasuringTools(frame);
    frame.setAttribute(TOOLS_PLACE_ATTRIBUTE, 'label');
    const columns = columnsButton(frame, 'label');
    if (columns) title.insertBefore(columns, title.querySelector(`:scope > div:not([${PAGE_CONTROLS_ATTRIBUTE}])`));
    return;
  }
  frame.setAttribute(TOOLS_PLACE_ATTRIBUTE, 'head');
  putColumnsButtonInHead(frame);
  if (toolsWidthObservers.has(frame)) return;
  const observer = new ResizeObserver(() => {
    // A page that is not drawn yet measures 0, which would take the room that the stylesheet keeps for the first paint.
    if (frame.getBoundingClientRect().width === 0) return;
    observer.unobserve(frame);
    frame.style.setProperty(TOOLS_WIDTH_PROPERTY, `${Math.ceil(title.getBoundingClientRect().width)}px`);
  });
  observer.observe(title);
  observer.observe(frame);
  toolsWidthObservers.set(frame, observer);
}

/** Takes the page controls back from the filter bar, removes the forwarding controls and places the tools again. */
export function takeTableToolsFromBar(frame: HTMLElement, placeAgain: boolean): void {
  const moved = toolsInFilterBar.get(frame);
  if (moved) {
    const tools = moved.title.querySelector(`:scope > div:not([${PAGE_CONTROLS_ATTRIBUTE}])`);
    for (const node of moved.nodes) moved.title.insertBefore(node, tools);
    moved.clear();
    for (const control of moved.controls) control.remove();
    toolsInFilterBar.delete(frame);
  }
  if (placeAgain) placeTableTools(frame, false);
}

function unplaceTableTools(frame: HTMLElement): void {
  takeTableToolsFromBar(frame, false);
  removeColumnsButton(frame);
  stopMeasuringTools(frame);
  frame.removeAttribute(TOOLS_PLACE_ATTRIBUTE);
}

const MAIN_TABLE_MIN_ROWS = 20;

/**
 * A table that is the page's main content, such as the ratings leaderboard or a contest's problem list, fills the main
 * column; a secondary table of few columns keeps its content width. Main: the first table frame placed directly in the
 * page content when it holds a problem list, whatever its length; otherwise the only one, with at least 20 rows.
 */
export function isPageMainTable(frame: Element): boolean {
  const content = frame.parentElement;
  if (content?.id !== 'pageContent') return false;
  if (frame.querySelector('table.problems') && content.querySelector(':scope > .datatable') === frame) return true;
  if (content.querySelectorAll(':scope > .datatable').length !== 1) return false;
  return (frame.querySelector('table')?.rows.length ?? 0) > MAIN_TABLE_MIN_ROWS;
}

/**
 * Marks facts about a data table that a stylesheet cannot read cheaply: the cells of the columns that hold numbers (sized to their
 * content and right aligned, so the text columns take the spare width), a submission table whose rows must stay on
 * one line, and whether the caption repeats the page's head row. It also gives Codeforces' raw head marks words.
 */
export const tableShape: SkinAdapter = {
  name: 'table-shape',
  selector: '#pageContent .datatable',
  reason:
    'A stylesheet cannot read cell text to find number columns, compare a caption with the page title, or change head text; finding a verdict inside a row takes a :has() that every row change of a 6,000 cell standings table invalidates.',
  looks: 'skinned',
  when: 'parsed',
  adapt(element) {
    const table = element.querySelector('table');
    const head = table?.querySelector('tr');
    if (table && head) {
      nameTableColumns(table);
      const listOfContests = element.closest('.contestList, .contests-table') !== null;
      const hasColumnsOfItsOwn = listOfContests || element.matches(RATINGS_LIST);
      if (
        head.children.length < DENSE_COLUMNS &&
        !hasColumnsOfItsOwn &&
        !table.matches('.standings, .problems, .status-frame-datatable') &&
        !isPageMainTable(element)
      )
        element.setAttribute(CONTENT_WIDTH_ATTRIBUTE, '');
      if (!table.matches('.standings, .problems, .status-frame-datatable') && !hasColumnsOfItsOwn) {
        markColumnKinds(table, head.children.length);
        element.setAttribute(COLUMNS_ATTRIBUTE, '');
      }
      renameHeads(element, head);
    }
    markCaption(element);
    movePageControls(element);
    placeTableTools(element);
    formatSolvedCounts(element);
    if (element.querySelector('td > [class^="verdict-"]')) element.setAttribute(ONE_LINE_ATTRIBUTE, '');
  },
  revert(element) {
    for (const cell of element.querySelectorAll(`[${COLUMN_KIND_ATTRIBUTE}]`))
      cell.removeAttribute(COLUMN_KIND_ATTRIBUTE);
    element.removeAttribute(COLUMNS_ATTRIBUTE);
    element.removeAttribute(CONTENT_WIDTH_ATTRIBUTE);
    unplaceTableTools(element);
    restorePageControls(element);
    restoreSolvedCounts(element);
    element.removeAttribute(ONE_LINE_ATTRIBUTE);
    restoreHeads(element);
    unmarkCaption(element);
  },
};

/**
 * Gives the heads their words while the page is parsed, on the first row under them, which is when all heads are there.
 * "Language" is wider than "Lang", so the words of a long table that is painted before its end would move its columns.
 */
export const tableHeadWords: SkinAdapter = {
  name: 'table-head-words',
  selector: '#pageContent .datatable table > * > tr:nth-child(-n + 2)',
  reason: 'A stylesheet cannot change the text of a head.',
  looks: 'skinned',
  adapt(row) {
    const frame = row.closest('.datatable');
    const table = row.closest('table');
    const head = table?.rows[0];
    if (frame && head && table.rows[1] === row && frame.querySelector('table') === table) renameHeads(frame, head);
  },
  revert(row) {
    const frame = row.closest('.datatable');
    if (frame) restoreHeads(frame);
  },
};

/**
 * A caption that repeats the page is not shown, and with it goes its whole row: the tools stand in the filter bar or in
 * the head of the table. This is settled when the table enters the page, right after its caption, so the row never
 * shows and then goes, and tools that need a row of their own in a narrow filter bar have it from the first paint. A
 * caption that repeats the page only while its table is the only one waits for the end of the page: on /lists a second
 * table follows.
 */
export const tableCaptionRow: SkinAdapter = {
  name: 'table-caption-row',
  selector: '#pageContent .datatable table',
  reason: 'A stylesheet cannot compare a caption with the page title.',
  looks: 'skinned',
  adapt(table) {
    const frame = table.closest<HTMLElement>('.datatable');
    const title = frame && tableTitle(frame);
    if (!title || title.contains(table)) return;
    const caption = captionText(title)?.nodeValue ?? '';
    if (!filterBarToolsSlot(frame) && captionRepeatsPage(caption, true) && !captionRepeatsPage(caption, false)) return;
    markCaption(frame);
    movePageControls(frame);
    placeTableTools(frame);
  },
};

/**
 * The filter bar above a table can arrive after the table was adapted: its end slot then takes the table's tools, and
 * gives them back when the bar goes away.
 */
export const tableToolsInFilterBar: SkinAdapter = {
  name: 'table-tools-in-filter-bar',
  selector: '#pageContent [data-oc-filter-bar] > [data-oc-filter-bar-tools]',
  reason: 'The filter bar is built by a script after the table, and a stylesheet cannot move the table tools into it.',
  looks: 'skinned',
  adapt(slot) {
    const frame = slot.parentElement?.parentElement?.querySelector<HTMLElement>(
      ':scope > .datatable[data-oc-table-tools]',
    );
    if (frame && frame.getAttribute(TOOLS_PLACE_ATTRIBUTE) !== 'bar') placeTableTools(frame);
  },
  revert(slot) {
    const frame = slot.parentElement?.parentElement?.querySelector<HTMLElement>(
      ":scope > .datatable[data-oc-table-tools='bar']",
    );
    if (frame) takeTableToolsFromBar(frame, true);
  },
};

const movedTableNotes = new WeakMap<Element, { parent: Node; next: Node | null }>();
const NOTE_ABOVE_ATTRIBUTE = 'data-oc-table-note-above';
const TABLE_NOTE = "#pageContent > div > div.notice.small[style*='margin-left:auto']";

/** Hides the note above the table until {@link tableNoteUnderTable} puts it under the table, which the note pushed down. */
export const tableNoteLeavesTop: SkinAdapter = {
  name: 'table-note-leaves-top',
  selector: TABLE_NOTE,
  reason: 'The note is known only by its inline style, which a kit rule must not test on an ancestor of what it hides.',
  looks: 'skinned',
  adapt(note) {
    if (document.readyState === 'loading') note.parentElement?.setAttribute(NOTE_ABOVE_ATTRIBUTE, '');
  },
};

/**
 * Codeforces floats a table's note ("Users which have submissions in last two weeks are marked with green") to the
 * right above the table; it reads as a caption under the table, on the table's left edge.
 */
export const tableNoteUnderTable: SkinAdapter = {
  name: 'table-note-under-table',
  selector: TABLE_NOTE,
  reason: 'The note sits before the table in the markup; only a script can put it after the table.',
  looks: 'skinned',
  when: 'parsed',
  adapt(note) {
    const holder = note.parentElement;
    holder?.removeAttribute(NOTE_ABOVE_ATTRIBUTE);
    const next = holder?.nextElementSibling;
    const table = next?.matches('[data-oc-filter-bar]') ? next.nextElementSibling : next;
    if (!holder || !table?.matches('.datatable') || movedTableNotes.has(holder)) return;
    movedTableNotes.set(holder, { parent: holder.parentNode as Node, next: holder.nextSibling });
    holder.setAttribute('data-oc-table-note', '');
    table.after(holder);
  },
  revert(note) {
    const holder = note.parentElement;
    const place = holder ? movedTableNotes.get(holder) : undefined;
    if (!holder || !place) return;
    holder.removeAttribute('data-oc-table-note');
    place.parent.insertBefore(holder, place.next?.parentNode === place.parent ? place.next : null);
    movedTableNotes.delete(holder);
  },
};
