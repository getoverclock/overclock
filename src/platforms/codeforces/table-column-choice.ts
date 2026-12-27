import { DEFAULT_SETTINGS, getSettings, onSettingsChanged, saveSettings, type Settings } from '@/settings/settings';

import { emitPageEvent, onPageEvent } from './page-events';
import { headsInNormalOrder, settleColumns } from './table-column-moves';
import { arrangeColumns, COLUMN_ATTRIBUTE, headCells, nameTableColumns, restoreColumns } from './table-columns';

/** Tables of one kind share the order and the hidden columns that the person chose. */
export type TableKind = keyof Settings['tableColumns'];
export type ColumnChoice = Settings['tableColumns'][TableKind];

/** The site's own `localStorage` keeps the last choice, so the first paint already has it. */
const CACHE_KEY = 'oc-table-columns';
/** Set while that copy is newer than the saved settings. A page that is left at once cannot finish its save. */
const UNSAVED_KEY = 'oc-table-columns-unsaved';
/** Chrome takes about 120 saves a minute, and a held arrow key moves a column 30 times a second. */
const SAVE_AFTER_MS = 500;
const CHOICE_KINDS = Object.keys(DEFAULT_SETTINGS.tableColumns) as TableKind[];

interface KindOfTable {
  /** The words for the columns, by role. A column without a word here is not in the list and keeps its place. */
  readonly names: Readonly<Record<string, string>>;
  /** The head says better what its column holds here: it differs between contests. */
  readonly isNamedByHead?: boolean;
  /** The column that says what a row is about, which is always shown. */
  readonly fixed: string;
}

const PROBLEM_NAMES = {
  id: 'Number',
  name: 'Name',
  rating: 'Rating',
  chance: 'Chance',
  result: 'Result',
  limits: 'Limits',
  act: 'Submit and favourite',
  count: 'Solved',
};

export const TABLE_KINDS: Readonly<Record<TableKind, KindOfTable>> = {
  problemset: { names: PROBLEM_NAMES, fixed: 'name' },
  contest: { names: PROBLEM_NAMES, fixed: 'name' },
  status: {
    names: {
      id: 'Number',
      when: 'When',
      who: 'Who',
      problem: 'Problem',
      lang: 'Language',
      verdict: 'Verdict',
      time: 'Time',
      memory: 'Memory',
    },
    fixed: 'problem',
  },
  standings: {
    names: { rank: 'Rank', who: 'Who', total: 'Score', penalty: 'Penalty', hacks: 'Hacks' },
    isNamedByHead: true,
    fixed: 'who',
  },
  ratings: {
    names: {
      place: 'Rank',
      who: 'Who',
      name: 'Name',
      organization: 'Organization',
      since: 'Since',
      contests: 'Contests',
      peak: 'Peak',
      rating: 'Rating',
    },
    fixed: 'who',
  },
  contests: {
    names: {
      name: 'Contest',
      start: 'Start',
      length: 'Length',
      // Our looks show the writers under the name, and this column has the count of people.
      writers: 'Took part',
      state: 'You',
      action: 'Actions',
    },
    fixed: 'name',
  },
  gyms: {
    names: { name: 'Name', start: 'Start', length: 'Length', state: 'Difficulty', action: 'Actions' },
    fixed: 'name',
  },
  userContests: {
    names: {
      id: 'Number',
      name: 'Contest',
      start: 'Start time',
      rank: 'Rank',
      solved: 'Solved',
      change: 'Rating change',
      rating: 'New rating',
      title: 'Title',
    },
    fixed: 'name',
  },
};

const KIND_OF_TABLE: readonly (readonly [selector: string, kind: TableKind])[] = [
  ['.status-frame-datatable', 'status'],
  ['.standings', 'standings'],
  ['.ratingsDatatable table', 'ratings'],
  ['.user-contests-table', 'userContests'],
  ['.contests-table table', 'contests'],
];
const CONTEST_PROBLEMS_PATH = /^\/(?:contest|gym|group\/[^/]+\/contest)\/\d+/;

export function kindOfTable(table: Element): TableKind | null {
  if (table.matches('.problems')) return CONTEST_PROBLEMS_PATH.test(location.pathname) ? 'contest' : 'problemset';
  if (location.pathname.startsWith('/gyms')) return table.matches('.contests-table table') ? 'gyms' : null;
  return KIND_OF_TABLE.find(([selector]) => table.matches(selector))?.[1] ?? null;
}

/** The words of a head, without those of the Columns button that can stand in it. */
const wordsOf = (head: Element): string =>
  [...head.childNodes]
    .filter((node) => !(node instanceof HTMLButtonElement))
    .map((node) => node.textContent ?? '')
    .join('')
    .trim();

/** The role of a head, as the saved choices name it. */
function roleOf(head: Element): string {
  const role = head.getAttribute(COLUMN_ATTRIBUTE) ?? '';
  return role === 'extra' ? 'penalty' : role;
}
const isHidden = (head: HTMLElement): boolean => head.style.display === 'none';

/** `first`, with every name that only `second` has put in after the one it follows there. */
export function mergeOrders(first: readonly string[], second: readonly string[]): string[] {
  const merged = [...first];
  second.forEach((name, index) => {
    if (merged.includes(name)) return;
    const before = second[index - 1];
    merged.splice(before === undefined ? 0 : merged.indexOf(before) + 1, 0, name);
  });
  return merged;
}

export interface ListedColumn {
  readonly role: string;
  readonly name: string;
  readonly isShown: boolean;
  readonly isFixed: boolean;
  /** False for the hacks of the standings, which stand under the score wherever that is. */
  readonly isMovable: boolean;
}

/** The columns of `table` that a person can choose, in the order they have now. */
export function listedColumns(table: HTMLTableElement): ListedColumn[] {
  const kind = kindOfTable(table);
  if (!kind) return [];
  nameTableColumns(table);
  const { names, fixed, isNamedByHead } = TABLE_KINDS[kind];
  return headCells(table).flatMap((head) => {
    const role = roleOf(head);
    const known = names[role];
    if (known === undefined) return [];
    const words = isNamedByHead ? wordsOf(head) : '';
    return [
      {
        role,
        name: words === '' ? known : words,
        isShown: !isHidden(head),
        isFixed: role === fixed,
        isMovable: role !== 'hacks',
      },
    ];
  });
}

let choices: Settings['tableColumns'] = DEFAULT_SETTINGS.tableColumns;
/** The tables that show a choice, or did: only those have something to put back. */
const chosenTables = new WeakSet<Element>();
const listeners = new Set<() => void>();

const isEmpty = ({ order, hidden }: ColumnChoice): boolean => order.length === 0 && hidden.length === 0;

export const isColumnChoiceEmpty = (kind: TableKind): boolean => isEmpty(choices[kind]);

/** Calls `redraw` after the columns of a table changed, by the list, the heads, Codeforces' shortcut or another tab. */
export function onColumnChoiceChanged(redraw: () => void): void {
  listeners.add(redraw);
}

/** Shows the columns of `table` in the order the person chose for tables of its kind, without the hidden ones. */
export function applyColumnChoice(table: HTMLTableElement): void {
  const kind = kindOfTable(table);
  if (!kind || !document.documentElement.hasAttribute('data-oc-ds')) return;
  const choice = choices[kind];
  if (isEmpty(choice) && !chosenTables.has(table)) return;
  chosenTables.add(table);
  const { names, fixed } = TABLE_KINDS[kind];
  const normal = headsInNormalOrder(table);
  const listed = normal.filter((head) => names[roleOf(head)] !== undefined);
  const roles = listed.map(roleOf);
  const order = mergeOrders(
    choice.order.filter((role) => roles.includes(role)),
    roles,
  );
  const chosen = [...listed].sort((a, b) => order.indexOf(roleOf(a)) - order.indexOf(roleOf(b)));
  // Heads outside the list, such as the problems of the standings, keep the places they have, also after a drag.
  const next = (isEmpty(choice) ? normal : headCells(table)).map((head) =>
    listed.includes(head) ? (chosen.shift() ?? head) : head,
  );
  const isChanged = arrangeColumns(table, next, (head) =>
    listed.includes(head) ? roleOf(head) !== fixed && choice.hidden.includes(roleOf(head)) : isHidden(head),
  );
  if (!isChanged) return;
  settleColumns(table);
  if (document.readyState !== 'loading') emitPageEvent('oc-columns-changed', { table });
}

/** Puts the columns back as Codeforces sent them, for Classic. */
export function takeBackColumnChoice(table: HTMLTableElement): void {
  if (!chosenTables.has(table)) return;
  restoreColumns(table);
  settleColumns(table);
  chosenTables.delete(table);
}

function applyToEveryTable(except?: HTMLTableElement): void {
  for (const table of document.querySelectorAll<HTMLTableElement>('.datatable table'))
    if (table !== except) applyColumnChoice(table);
  for (const redraw of listeners) redraw();
}

function keep(next: Settings['tableColumns']): void {
  choices = next;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(next));
  } catch {
    // The site may block storage; the choice then applies a moment later from extension storage.
  }
}

let saveTimer = 0;

function markUnsaved(isUnsaved: boolean): void {
  try {
    if (isUnsaved) localStorage.setItem(UNSAVED_KEY, '1');
    else localStorage.removeItem(UNSAVED_KEY);
  } catch {
    // The site may block storage; the save itself still runs.
  }
}

async function saveNow(): Promise<void> {
  clearTimeout(saveTimer);
  saveTimer = 0;
  await saveSettings({ tableColumns: choices });
  if (!saveTimer) markUnsaved(false);
}

/** `source` is the table that shows the choice already, because the person changed it on its heads. */
function choose(kind: TableKind, choice: ColumnChoice, source?: HTMLTableElement): void {
  keep({ ...choices, [kind]: choice });
  applyToEveryTable(source);
  markUnsaved(true);
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void saveNow(), SAVE_AFTER_MS);
}

/** Saves the columns that `table` shows and hides as the choice for its kind. */
function chooseColumns(
  table: HTMLTableElement,
  order: readonly string[],
  hidden: readonly string[],
  source?: HTMLTableElement,
): void {
  const kind = kindOfTable(table);
  if (!kind) return;
  const { names, fixed } = TABLE_KINDS[kind];
  const normal = headsInNormalOrder(table)
    .map(roleOf)
    .filter((role) => names[role] !== undefined);
  const old = choices[kind];
  // A column that this page does not have keeps what was chosen for it on another page.
  const isNormal = order.join() === normal.join();
  const choice = {
    order: isNormal ? [] : mergeOrders(order, old.order),
    hidden: [...hidden.filter((role) => role !== fixed), ...old.hidden.filter((role) => !normal.includes(role))],
  };
  // The shortcut of Codeforces also hides the column that is always shown, and that one has to come back.
  choose(kind, choice, hidden.includes(fixed) ? undefined : source);
}

export function moveListedColumn(table: HTMLTableElement, role: string, to: number): void {
  const columns = listedColumns(table);
  const order = columns.map((column) => column.role).filter((other) => other !== role);
  order.splice(to, 0, role);
  chooseColumns(
    table,
    order,
    columns.filter(({ isShown }) => !isShown).map((column) => column.role),
  );
}

export function showListedColumn(table: HTMLTableElement, role: string, isShown: boolean): void {
  const columns = listedColumns(table);
  const hidden = columns.filter((column) => (column.role === role ? !isShown : !column.isShown));
  chooseColumns(
    table,
    columns.map((column) => column.role),
    hidden.map((column) => column.role),
  );
}

export function resetColumns(table: HTMLTableElement): void {
  const kind = kindOfTable(table);
  if (!kind) return;
  chosenTables.add(table);
  choose(kind, { order: [], hidden: [] });
}

/** A drag on the heads or Codeforces' shortcut has changed the table: that is the choice now. */
function followTable(table: HTMLTableElement): void {
  const kind = kindOfTable(table);
  if (!kind || !document.documentElement.hasAttribute('data-oc-ds')) return;
  const columns = listedColumns(table);
  const { order, hidden } = choices[kind];
  const roles = columns.map(({ role }) => role);
  const now = columns.filter(({ isShown }) => !isShown).map(({ role }) => role);
  const normal = headsInNormalOrder(table)
    .map(roleOf)
    .filter((role) => roles.includes(role));
  const shown = mergeOrders(
    order.filter((role) => roles.includes(role)),
    normal,
  );
  const isSame =
    shown.join() === roles.join() &&
    now.length === hidden.filter((role) => roles.includes(role)).length &&
    now.every((role) => hidden.includes(role));
  if (isSame) return;
  chosenTables.add(table);
  chooseColumns(table, roles, now, table);
}

/** Whether the copy holds a choice that the page before this one could not save. */
function readCache(): boolean {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Partial<Settings['tableColumns']>;
    choices = Object.fromEntries(
      CHOICE_KINDS.map((kind) => {
        const { order = [], hidden = [] } = cached[kind] ?? {};
        return [kind, { order: [...order], hidden: [...hidden] }];
      }),
    ) as unknown as Settings['tableColumns'];
    return localStorage.getItem(UNSAVED_KEY) !== null;
  } catch {
    // Blocked storage or a broken value: the saved choice applies a moment later from extension storage.
    return false;
  }
}

/** Reads the saved columns before the first table is parsed and follows changes from every tab. */
export function startColumnChoiceController(): void {
  // Before the settings are read, so that they answer with this choice and not with the one before it.
  if (readCache()) void saveNow();
  const follow = ({ tableColumns }: Settings): void => {
    // The choice of this page is newer than what is saved until it is saved too.
    if (saveTimer) return;
    if (JSON.stringify(tableColumns) === JSON.stringify(choices)) return;
    keep(tableColumns);
    applyToEveryTable();
  };
  void getSettings().then(follow);
  onSettingsChanged(follow);
  window.addEventListener('pagehide', () => {
    if (saveTimer) void saveNow();
  });
  onPageEvent('oc-columns-changed', ({ table }) => {
    followTable(table);
    for (const redraw of listeners) redraw();
  });
}
