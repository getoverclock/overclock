/**
 * The columns of a Codeforces data table, by role. Codeforces lets a person drag the columns of every `.datatable` to
 * another place and hide them, so the place of a cell in its row says nothing. Each head and cell gets the name of its
 * column once, from the order the server sent, and carries it wherever it is moved.
 */
export const COLUMN_ATTRIBUTE = 'data-oc-col';

/** The kind of a column by what its cells hold, which the adapter of the table shape measures and the kit sizes. */
export const COLUMN_KIND_ATTRIBUTE = 'data-oc-col-kind';

/** On a problem table: how many columns the server sent, for a rule that depends on which columns a list has. */
const COLUMN_COUNT_ATTRIBUTE = 'data-oc-col-count';

interface TableColumns {
  /** The heads in the order the server sent, and the name of each. */
  readonly heads: readonly HTMLElement[];
  readonly names: readonly string[];
  /** False until a body row follows the head: the parser may still add heads. */
  readonly isComplete: boolean;
}

const columnsOfTable = new WeakMap<Element, TableColumns>();
/** How many cells of a row are named. A row is named once: the cells that come later are Overclock's own. */
const namedCells = new WeakMap<Element, number>();

const CONTEST_COLUMNS = ['name', 'writers', 'start', 'length', 'state', 'action'];
const GYM_COLUMNS = ['name', 'start', 'length', 'state', 'action'];

/** The tables whose columns always come in one order. */
const FIXED_COLUMNS: readonly (readonly [table: string, names: readonly string[]])[] = [
  ['.status-frame-datatable', ['id', 'when', 'who', 'problem', 'lang', 'verdict', 'time', 'memory']],
  ['.ratingsDatatable table', ['place', 'who', 'contests', 'rating']],
  ['.user-contests-table', ['id', 'name', 'start', 'rank', 'solved', 'change', 'rating', 'title']],
  ['.usertalks table', ['author', 'recipient', 'message', 'meta']],
  ['.problem-questions-table', ['time', 'question', 'answer']],
  ['._EduCoursesViewPage_courses', ['id', 'name', 'created', 'students']],
];

function problemColumn(head: Element, index: number, count: number): string {
  if (index === 0) return 'id';
  if (index === 1) return 'name';
  if (index === count - 1) return 'count';
  return head.querySelector('img[src*="lightning"], a[href*="order=BY_RATING"]') ? 'rating' : 'act';
}

function standingsColumn(head: Element, index: number): string {
  if (head.querySelector('a[href*="/problem/"]')) return 'problem';
  // Our looks write "Hacks" for the star of Codeforces.
  return ['rank', 'who', 'total'][index] ?? (/^(?:\*|hacks)$/i.test(head.textContent.trim()) ? 'hacks' : 'extra');
}

/** The name of each column, from heads in the order of the server. A table of no known kind has numbers from 1. */
function columnNames(table: Element, heads: readonly Element[]): string[] {
  if (table.matches('.problems')) return heads.map((head, index) => problemColumn(head, index, heads.length));
  if (table.matches('.standings')) return heads.map(standingsColumn);
  const fixed = table.closest('.contestList, .contests-table')
    ? heads.length === GYM_COLUMNS.length
      ? GYM_COLUMNS
      : CONTEST_COLUMNS
    : FIXED_COLUMNS.find(([selector]) => table.matches(selector))?.[1];
  return heads.map((_, index) => fixed?.[index] ?? String(index + 1));
}

const rowsOf = (table: Element): HTMLTableRowElement[] => [...(table as HTMLTableElement).rows];

/** The row of the heads as it stands now. */
export const headCells = (table: Element): HTMLElement[] =>
  [...((table as HTMLTableElement).rows[0]?.children ?? [])] as HTMLElement[];

function nameHead(table: Element, isComplete: boolean): TableColumns {
  const heads = headCells(table);
  const names = columnNames(table, heads);
  heads.forEach((head, index) => {
    head.setAttribute(COLUMN_ATTRIBUTE, names[index] ?? '');
  });
  if (table.matches('.problems')) table.setAttribute(COLUMN_COUNT_ATTRIBUTE, String(heads.length));
  const columns = { heads, names, isComplete };
  columnsOfTable.set(table, columns);
  return columns;
}

/** Puts a row that came in the order of the server in the order the table has now, with the same columns hidden. */
function takeOrderOfHead(table: Element, row: Element, { heads }: TableColumns): void {
  const now = headCells(table).filter((head) => heads.includes(head));
  const isHidden = (head: HTMLElement): boolean => head.style.display === 'none';
  if (!now.some((head, index) => head !== heads[index] || isHidden(head))) return;
  const cells = [...row.children] as HTMLElement[];
  for (const head of now) {
    const cell = cells[heads.indexOf(head)];
    if (!cell) continue;
    if (isHidden(head)) cell.style.display = 'none';
    row.append(cell);
  }
}

/** Names the cells of a row that the parser or a script has just added. */
export function nameRowColumns(row: Element): void {
  const table = row.closest('table');
  if (!table) return;
  const isHead = row === table.rows[0];
  let columns = columnsOfTable.get(table);
  if (!columns?.isComplete) columns = nameHead(table, !isHead || document.readyState !== 'loading');
  const { names } = columns;
  const done = namedCells.get(row) ?? 0;
  if (isHead || done >= names.length) return;
  const { children } = row;
  const isStandings = table.matches('.standings');
  for (let index = done; index < children.length; index++) {
    const cell = children[index];
    // A cell over several columns belongs to none of them, and the cells after it are not where their index says.
    if (!cell || cell.hasAttribute('colspan')) {
      namedCells.set(row, names.length);
      return;
    }
    const name = names[index];
    // Codeforces marks the score cells of the problems itself, and a large table has thousands of them.
    if (name !== undefined && !(isStandings && name === 'problem')) cell.setAttribute(COLUMN_ATTRIBUTE, name);
  }
  namedCells.set(row, children.length);
  if (children.length === names.length) takeOrderOfHead(table, row, columns);
}

/** Names every column of a table at once: one of a fetched page, or one about to change that has no rows yet. */
export function nameTableColumns(table: Element): void {
  if (columnsOfTable.get(table)?.isComplete) return;
  for (const row of rowsOf(table)) nameRowColumns(row);
}

/** The cell of the column `name` in `row`, wherever the person has moved it. */
export function columnCell(row: Element | null | undefined, name: string): HTMLElement | null {
  const table = row?.closest('table');
  if (!row || !table) return null;
  nameTableColumns(table);
  if (!namedCells.has(row)) nameRowColumns(row);
  return ([...row.children] as HTMLElement[]).find((cell) => cell.getAttribute(COLUMN_ATTRIBUTE) === name) ?? null;
}

/**
 * Puts the columns of every whole row in the order of `heads` and hides those `isHidden` names. Returns whether that
 * changed anything.
 */
export function arrangeColumns(
  table: Element,
  heads: readonly HTMLElement[],
  isHidden: (head: HTMLElement) => boolean,
): boolean {
  const now = headCells(table);
  const order = heads.map((head) => now.indexOf(head));
  const isMoved = order.some((from, to) => from !== to);
  const turned = now.flatMap((head, index) => {
    const hides = isHidden(head);
    return hides === (head.style.display === 'none') ? [] : [{ index, hides }];
  });
  if (!isMoved && !turned.length) return false;
  const rows = rowsOf(table);
  // Each cell gets its name while it stands where the server put it.
  for (const row of rows) nameRowColumns(row);
  for (const row of rows) {
    const cells = [...row.children] as HTMLElement[];
    if (cells.length !== now.length) continue;
    for (const { index, hides } of turned) {
      if (hides) cells[index]?.style.setProperty('display', 'none');
      else cells[index]?.style.removeProperty('display');
    }
    if (isMoved) row.append(...order.flatMap((from) => cells[from] ?? []));
  }
  return true;
}

/** Puts the columns back in the order of the server and shows them all. */
export function restoreColumns(table: Element): void {
  const heads = columnsOfTable.get(table)?.heads;
  if (!heads) return;
  const own = headCells(table).filter((head) => !heads.includes(head));
  arrangeColumns(table, [...heads, ...own], () => false);
}
