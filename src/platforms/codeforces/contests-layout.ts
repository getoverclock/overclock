import { el } from '@/core/dom/create-element';
import { whenDocumentReady } from '@/core/dom/document-ready';
import { byUser } from '@/core/dom/user-gesture';
import { getSettings, onSettingsChanged, saveSettings, type Settings } from '@/settings/settings';

export type ContestsLayout = Settings['contestsLayout'];

/** The contest list itself; not a user's contests, a group's contests or the gym. */
const CONTEST_LIST_PATH = /^\/contests(?:\/page\/\d+|\/\d+(?:,\d+)*)?\/?$/;

/** The site's own `localStorage` keeps the last choice, so the first paint already has the right layout. */
const CACHE_KEY = 'oc-contests-layout';

export const CONTESTS_LAYOUTS: readonly (readonly [layout: ContestsLayout, label: string])[] = [
  ['lineup', 'Lineup'],
  ['board', 'Board'],
  ['grid', 'Grid'],
  ['table', 'Table'],
];

const listeners = new Set<() => void>();

export function isContestListPage(pathname: string): boolean {
  return CONTEST_LIST_PATH.test(pathname);
}

const known = (value: string | null | undefined): ContestsLayout | null =>
  CONTESTS_LAYOUTS.find(([layout]) => layout === value)?.[0] ?? null;

/** The layout this page draws, or `null` on a page that has no contest list. */
export function contestsLayout(): ContestsLayout | null {
  return known(document.documentElement.dataset.ocContestsLayout);
}

/** True while upcoming contests are drawn with emblems, writers and chips, as rows or as cards; in Grid once unfolded. */
export function drawsContestCards(): boolean {
  const layout = contestsLayout();
  return layout !== null && layout !== 'table';
}

/** After a round its row can count down to the end of the open hacking phase. Its link to enter is then not red. */
const isOver = (row: Element): boolean =>
  !row.querySelector('a.red-link[href^="/contest/"]') &&
  [...row.querySelectorAll('a[href]')].some((link) => /^\/contest\/\d+$/.test(link.getAttribute('href') ?? ''));

type ContestsHeld = 'upcoming' | 'past' | 'mixed';
/** Every row of a table asks, and the rows of a parsed page do not change. */
const heldBy = new WeakMap<Element, ContestsHeld>();

/**
 * What a contest table holds, once the page is parsed. Codeforces draws the page of chosen contests (`/contests/2299,2300`) with the table of the
 * past ones, so a contest that has not ended is known by its countdown, never by the table around it.
 */
export function contestsHeld(table: Element): ContestsHeld {
  const known = heldBy.get(table);
  if (known) return known;
  const rows = [...table.querySelectorAll('tr[data-contestid]')];
  const counting = rows.filter((row) => row.querySelector('.countdown'));
  const ahead = counting.filter((row) => !isOver(row)).length;
  const held =
    !table.closest('.contests-table') || (ahead > 0 && ahead === rows.length)
      ? 'upcoming'
      : counting.length === 0
        ? 'past'
        : 'mixed';
  heldBy.set(table, held);
  return held;
}

/**
 * True when `table` is the one contest list of the page: the page of chosen contests, and what Codeforces serves while
 * a round runs. The page of all contests has the upcoming list and the past one after it.
 */
export function isOnlyContestList(table: Element): boolean {
  const page = table.closest('.contestList');
  if (!page) return false;
  if (table.closest('.contests-table')) return !page.querySelector(':scope > .datatable');
  if (page.querySelector('.contests-table')) return false;
  // While the page still arrives, the past contests may come: a list with nothing ahead in it is the one of a round.
  return document.readyState !== 'loading' || contestsRunning(table) === 'all';
}

/** The most contests that the short page draws as large cards; a longer list keeps its rows. */
const MOST_LARGE_CARDS = 3;

/** True for the page of one to three contests, which Codeforces serves while a round runs and just after it. */
export function isShortContestList(table: Element): boolean {
  const { length } = table.querySelectorAll('tr[data-contestid]');
  return length > 0 && length <= MOST_LARGE_CARDS && isOnlyContestList(table);
}

/** Whether all, some or none of the contests of a table run now: only a running one has a red link to enter it. */
export function contestsRunning(table: Element): 'all' | 'some' | 'none' {
  const rows = [...table.querySelectorAll('tr[data-contestid]')];
  const running = rows.filter((row) =>
    row.querySelector('a.red-link[href^="/contest/"]:not([href$="/virtual"])'),
  ).length;
  return running === 0 ? 'none' : running === rows.length ? 'all' : 'some';
}

/** Calls `redraw` after every change of the layout, in any tab. */
export function onContestsLayoutChanged(redraw: () => void): void {
  listeners.add(redraw);
}

let chosen: ContestsLayout | null = null;
let offered: ReadonlySet<ContestsLayout> = new Set(CONTESTS_LAYOUTS.map(([layout]) => layout));

/** Board has cards for contests that have not ended and Grid has rows for past ones. A page without them offers neither. */
function layoutsFor(only: ContestsHeld | null): ReadonlySet<ContestsLayout> {
  return new Set(
    CONTESTS_LAYOUTS.map(([layout]) => layout).filter(
      (layout) =>
        only === null || (layout === 'board' ? only === 'upcoming' : layout === 'grid' ? only === 'past' : true),
    ),
  );
}

/** Draws the person's choice, or Lineup on a page that does not offer it. The choice itself stays. */
function apply(choice: ContestsLayout): void {
  chosen = choice;
  const layout = offered.has(choice) ? choice : 'lineup';
  const root = document.documentElement;
  for (const button of document.querySelectorAll<HTMLElement>('.oc-contests-layout > button')) paint(button, layout);
  if (root.dataset.ocContestsLayout === layout) return;
  root.dataset.ocContestsLayout = layout;
  root.toggleAttribute('data-oc-contest-cards', layout !== 'table');
  for (const redraw of listeners) redraw();
  if (layout === 'grid') showListWhenGridStaysAway();
}

/** The grid is drawn while the page is parsed or in the same moment as the choice, so a second is long. */
const GRID_DRAWN_WITHIN_MS = 1000;

/**
 * Grid hides Codeforces' list before it is drawn. When Codeforces changes its rows and no grid can come from them, the
 * list shows again, so the page never stands without contests.
 */
function showListWhenGridStaysAway(): void {
  void whenDocumentReady().then(() =>
    setTimeout(() => {
      const root = document.documentElement;
      if (contestsLayout() !== 'grid' || root.hasAttribute('data-oc-contest-grid-drawn')) return;
      root.toggleAttribute('data-oc-contest-grid-missing', true);
    }, GRID_DRAWN_WITHIN_MS),
  );
}

function paint(button: HTMLElement, layout: ContestsLayout): void {
  const on = button.dataset.value === layout;
  button.setAttribute('aria-checked', String(on));
  button.tabIndex = on ? 0 : -1;
  button.hidden = !offered.has(known(button.dataset.value) ?? layout);
}

/** Development builds only: `#oc-contests=board` pins the layout for the tab, so the lab can load each one. */
function readDevPin(): ContestsLayout | null {
  if (!import.meta.env.DEV) return null;
  try {
    const pinned = new URLSearchParams(location.hash.slice(1)).get('oc-contests');
    if (pinned) sessionStorage.setItem('oc-dev-contests', pinned);
    return known(sessionStorage.getItem('oc-dev-contests'));
  } catch {
    return null;
  }
}

/**
 * Reads what the list holds: which layouts the page offers, and that the side column may show its boxes. The page with
 * one list calls this once the parser has gone past the list, every page once it is parsed.
 */
export function readContestList(): void {
  const past = document.querySelector('.contests-table tr[data-contestid]')?.closest('table');
  document.documentElement.dataset.ocContestsRead =
    past && contestsHeld(past) === 'past' && !isShortContestList(past) ? '' : 'no-past';
  const first = document.querySelector('.contestList tr[data-contestid]')?.closest('table');
  // The large cards of a short page show a contest in every state, so Board can draw it and Grid never can.
  const held =
    first && (isShortContestList(first) ? 'upcoming' : isOnlyContestList(first) ? contestsHeld(first) : null);
  offered = layoutsFor(held ?? null);
  if (chosen) apply(chosen);
}

/** On the contest list, applies the saved layout before the first paint and follows changes from every tab. */
export function startContestsLayoutController(pathname = location.pathname): void {
  if (!isContestListPage(pathname)) return;
  const pin = readDevPin();
  offered = layoutsFor(null);
  let cached: ContestsLayout | null = null;
  try {
    cached = known(localStorage.getItem(CACHE_KEY));
  } catch {
    // The site may block storage; the layout then applies a moment later from extension storage.
  }
  apply(pin ?? cached ?? 'lineup');
  const remember = (settings: Settings): void => {
    try {
      localStorage.setItem(CACHE_KEY, settings.contestsLayout);
    } catch {
      // As above.
    }
    if (!pin) apply(settings.contestsLayout);
  };
  // Until the list is read, the page leaves out the box that may repeat it, so the side column does not move later. A
  // filter can leave no past contest, and the page of chosen contests can hold one that has not ended: Grid cannot draw
  // them and shows Codeforces' own list instead.
  void whenDocumentReady().then(readContestList);
  void getSettings().then(remember);
  onSettingsChanged(remember);
}

/** Saves `layout` and shows it at once; other tabs follow through the storage event. */
export function switchContestsLayout(layout: ContestsLayout): void {
  apply(layout);
  void saveSettings({ contestsLayout: layout });
}

const ARROW_STEP: Readonly<Record<string, number | undefined>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** The Lineup, Board, Grid and Table choice in the page head of the contest list. */
export function contestsLayoutSwitch(): HTMLElement {
  const group = el(
    'div',
    {
      class: 'oc-segmented oc-segmented--sm oc-contests-layout',
      role: 'radiogroup',
      'aria-label': 'Layout',
      onkeydown: byUser((event: KeyboardEvent) => {
        const step = ARROW_STEP[event.key];
        if (step === undefined) return;
        event.preventDefault();
        const choices = [...offered];
        const at = choices.findIndex((layout) => layout === contestsLayout());
        const next = choices.at((at + step) % choices.length);
        if (!next) return;
        switchContestsLayout(next);
        group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
      }),
    },
    CONTESTS_LAYOUTS.map(([layout, label]) =>
      el(
        'button',
        {
          type: 'button',
          role: 'radio',
          'data-value': layout,
          onclick: byUser(() => {
            switchContestsLayout(layout);
          }),
        },
        label,
      ),
    ),
  );
  const now = contestsLayout() ?? 'lineup';
  for (const button of group.querySelectorAll('button')) paint(button, now);
  return group;
}
