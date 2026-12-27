import { emitPageEvent } from './page-events';
import { COLUMN_ATTRIBUTE, headCells, nameTableColumns } from './table-columns';

/** On the frame of a table whose columns are not all shown in the order of the server. */
const CHANGED_ATTRIBUTE = 'data-oc-cols-changed';
/** On the frame: the names of the columns that are hidden. */
const HIDDEN_ATTRIBUTE = 'data-oc-hidden-cols';
/** "start" or "end" on the cells at the two edges of such a table: the first or last child can be hidden. */
const EDGE_ATTRIBUTE = 'data-oc-col-edge';
const DRAGGED_ATTRIBUTE = 'data-oc-col-dragged';
const LANDING_ATTRIBUTE = 'data-oc-col-landing';

const TRACKS_PROPERTY = '--oc-table-tracks';
const placeProperty = (name: string): string => `--oc-at-${name}`;
const trackProperty = (name: string): string => `--oc-track-${name}`;
/** The name of a contest takes two tracks: its emblem and its words. */
const TRACKS_OF_COLUMN: Readonly<Record<string, number>> = { name: 2 };
const TWO_TRACK_NAMES = '.contestList, .contests-table';

const DATA_TABLE = '.datatable table';
const startOfTable = new WeakMap<Element, readonly HTMLElement[]>();
/** The places that `settleGrid` wrote on a table. */
const writtenPlaces = new WeakMap<HTMLElement, readonly string[]>();
let widthObserver: ResizeObserver | undefined;

const nameOf = (head: Element): string => head.getAttribute(COLUMN_ATTRIBUTE) ?? '';
const isShown = (cell: Element): boolean => getComputedStyle(cell).display !== 'none';

function setOrRemove(element: Element, attribute: string, value: string): void {
  if ((element.getAttribute(attribute) ?? '') === value) return;
  if (value) element.setAttribute(attribute, value);
  else element.removeAttribute(attribute);
}

/** Marks the cells at the two edges of the table. A stylesheet knows the first child, but not the first one shown. */
function markEdges(table: HTMLTableElement, heads: readonly HTMLElement[], shown: readonly HTMLElement[]): void {
  const start = heads.findIndex((head) => head === shown[0]);
  const end = heads.findIndex((head) => head === shown[shown.length - 1]);
  const edgeOf = (index: number): string =>
    [index === start ? 'start' : '', index === end ? 'end' : ''].filter(Boolean).join(' ');
  for (const row of table.rows) {
    if (row.children.length !== heads.length) continue;
    [...row.children].forEach((cell, index) => {
      setOrRemove(cell, EDGE_ATTRIBUTE, edgeOf(index));
    });
  }
}

/**
 * A table whose rows are grids has a track for each column. The kit names the tracks by column (`--oc-track-<name>`);
 * here they are put in the order the columns have now, and each column learns its track.
 */
function settleGrid(table: HTMLTableElement, shown: readonly HTMLElement[], isChanged: boolean): void {
  const places: string[] = [];
  const head = table.rows[0];
  if (isChanged && head && getComputedStyle(head).display === 'grid') {
    const isWide = table.closest(TWO_TRACK_NAMES) !== null;
    const tracks: string[] = [];
    let place = 1;
    for (const cell of shown) {
      const name = nameOf(cell);
      tracks.push(`var(${trackProperty(name)})`);
      places.push(placeProperty(name));
      table.style.setProperty(placeProperty(name), String(place));
      place += isWide ? (TRACKS_OF_COLUMN[name] ?? 1) : 1;
    }
    table.style.setProperty(TRACKS_PROPERTY, tracks.join(' '));
  } else if (writtenPlaces.has(table)) table.style.removeProperty(TRACKS_PROPERTY);
  for (const property of writtenPlaces.get(table) ?? [])
    if (!places.includes(property)) table.style.removeProperty(property);
  if (places.length) writtenPlaces.set(table, places);
  else writtenPlaces.delete(table);
}

/** Brings what depends on the order of the columns in line with the table as it stands. */
export function settleColumns(table: HTMLTableElement): void {
  const frame = table.closest('.datatable');
  const heads = headCells(table);
  const start = startOfTable.get(table)?.filter((head) => heads.includes(head));
  if (!frame || !start) return;
  const hidden = heads.filter((head) => head.style.display === 'none');
  const order = heads.filter((head) => start.includes(head));
  const isChanged = hidden.length > 0 || order.some((head, index) => head !== start[index]);
  if (!isChanged && !frame.hasAttribute(CHANGED_ATTRIBUTE)) return;
  frame.toggleAttribute(CHANGED_ATTRIBUTE, isChanged);
  setOrRemove(frame, HIDDEN_ATTRIBUTE, hidden.map(nameOf).join(' '));
  const shown = heads.filter(isShown);
  markEdges(table, heads, isChanged ? shown : []);
  settleGrid(table, shown, isChanged);
  // Which columns the kit has room for depends on the width, and with them the edges and the tracks.
  widthObserver ??= new ResizeObserver((entries) => {
    for (const { target } of entries) if (target.isConnected) settleColumns(target as HTMLTableElement);
  });
  if (isChanged) widthObserver.observe(table);
  else widthObserver.unobserve(table);
}

/** The target of a drag is the text under the pointer, not its head, where the head holds only text. */
function headOfEvent({ target }: Event): HTMLElement | null {
  const element = target instanceof Text ? target.parentElement : target;
  return element instanceof Element ? element.closest<HTMLElement>('th') : null;
}

const tableOf = (head: Element | null): HTMLTableElement | null => head?.closest<HTMLTableElement>(DATA_TABLE) ?? null;

function settleAfterCodeforces(table: HTMLTableElement): void {
  // Codeforces' own handler stops the event, so it is met on its way down, and the table is read in the next frame.
  requestAnimationFrame(() => {
    settleColumns(table);
    emitPageEvent('oc-columns-changed', { table });
  });
}

let dragged: HTMLElement | null = null;
let landing: HTMLElement | null = null;

function showLanding(head: HTMLElement | null, side: 'before' | 'after' | null): void {
  if (landing && landing !== head) landing.removeAttribute(LANDING_ATTRIBUTE);
  landing = side ? head : null;
  if (side) head?.setAttribute(LANDING_ATTRIBUTE, side);
}

function endDrag(): void {
  dragged?.removeAttribute(DRAGGED_ATTRIBUTE);
  dragged = null;
  showLanding(null, null);
}

function startDrag(event: DragEvent): void {
  const head = headOfEvent(event);
  if (!tableOf(head)) return;
  dragged = head;
  // The browser takes its picture of the head after this event, so the mark comes one frame later.
  requestAnimationFrame(() => dragged?.setAttribute(DRAGGED_ATTRIBUTE, ''));
}

/** Codeforces puts the dragged column in the place of the head under the pointer. */
function dragOver(event: DragEvent): void {
  if (!dragged) return;
  const head = headOfEvent(event);
  const table = tableOf(head);
  if (!head || !table || head === dragged || table !== tableOf(dragged)) {
    showLanding(null, null);
    return;
  }
  const heads = headCells(table);
  showLanding(head, heads.indexOf(dragged) < heads.indexOf(head) ? 'after' : 'before');
}

/** Our looks show the people of a contest after its length (skin/adapters/contest-rows.ts); Codeforces, before its start. */
function inOrderOfLook(heads: readonly HTMLElement[]): readonly HTMLElement[] {
  const writers = heads.find((head) => nameOf(head) === 'writers');
  if (!writers || !document.documentElement.hasAttribute('data-oc-ds')) return heads;
  return heads.flatMap((head) => {
    if (head === writers) return [];
    return nameOf(head) === 'length' ? [head, writers] : [head];
  });
}

/** Keeps the order before the first change. A head that Overclock adds later stands after the one it is put behind. */
function rememberStart(table: HTMLTableElement): void {
  const heads = headCells(table);
  const start = [...(startOfTable.get(table) ?? inOrderOfLook(heads))];
  heads.forEach((head, index) => {
    if (start.includes(head)) return;
    const before = heads[index - 1];
    start.splice(before ? start.indexOf(before) + 1 : 0, 0, head);
  });
  startOfTable.set(table, start);
}

/** The heads in the order they have while nothing is moved. */
export function headsInNormalOrder(table: HTMLTableElement): readonly HTMLElement[] {
  nameTableColumns(table);
  rememberStart(table);
  const heads = headCells(table);
  return (startOfTable.get(table) ?? heads).filter((head) => heads.includes(head));
}

let isFollowing = false;

/** Follows the drags and the Ctrl+Alt+clicks with which Codeforces lets a person move and hide columns. */
export function followColumnMoves(): void {
  if (isFollowing) return;
  isFollowing = true;
  const beforeChange = (event: Event): HTMLTableElement | null => {
    const table = tableOf(headOfEvent(event));
    if (!table) return null;
    nameTableColumns(table);
    rememberStart(table);
    return table;
  };
  document.addEventListener('dragstart', startDrag, true);
  document.addEventListener('dragenter', dragOver, true);
  document.addEventListener('dragover', dragOver, true);
  document.addEventListener('dragend', endDrag, true);
  document.addEventListener(
    'drop',
    (event) => {
      endDrag();
      const table = beforeChange(event);
      if (table) settleAfterCodeforces(table);
    },
    true,
  );
  document.addEventListener(
    'click',
    (event) => {
      if (!event.ctrlKey || !event.altKey) return;
      const table = beforeChange(event);
      if (table) settleAfterCodeforces(table);
    },
    true,
  );
}
