import { whenDocumentReady } from '@/core/dom/document-ready';
import { parseContestName } from '@/platforms/codeforces/contest-name';
import { contestsLayout, onContestsLayoutChanged } from '@/platforms/codeforces/contests-layout';
import type { SolvedCount } from '@/platforms/codeforces/my-contests';
import { currentHandle } from '@/platforms/codeforces/session';
import { getSettings, onSettingsChanged } from '@/settings/settings';

import { type ContestGrid, drawContestGrid, type GridSource, siblingLabel } from './contest-grid';
import { type GridLoad, loadGridData } from './grid-data';
import type { GridContest } from './model';

export { followNextLine } from './next-line';

/** One past contest row of the page, as the contest-rows adapter leaves it. */
export interface PastRow {
  readonly row: HTMLElement;
  readonly nameLink: HTMLElement;
  readonly day: string;
  readonly clock: string;
  readonly iso: string;
}

let pastRows: PastRow[] = [];
let grid: ContestGrid | null = null;
let stopLoading: AbortController | null = null;
const pageCounts = new Map<number, SolvedCount>();
let isFollowing = false;

function sourceOf({ row, nameLink, day, clock, iso }: PastRow): GridSource {
  const id = Number(row.dataset.contestid);
  const href = (selector: string): string | null => row.querySelector(selector)?.getAttribute('href') ?? null;
  return {
    id,
    name: parseContestName(nameLink.textContent),
    start: `${day} ${clock}`,
    day: day.replace(/^\p{L}+, /u, ''),
    iso,
    href: `/contest/${String(id)}`,
    standingsHref: href('a[href*="/standings"]'),
    virtualHref: href('a[href$="/virtual"]'),
  };
}

/** The past contests of the page, for the letters that Lineup and Board show in their rows. */
export const pastContests = (): GridContest[] => pastRows.map(sourceOf);

function drawGrid(): void {
  if (grid || contestsLayout() !== 'grid') return;
  const list = pastRows[0]?.row.closest('.datatable');
  if (!list) return;
  const handle = currentHandle();
  const sources = pastRows.map(sourceOf);
  let load: GridLoad | null = null;
  const onScreen = new Set<number>();
  const drawn = drawContestGrid(sources, handle !== '', {
    onScreen: (contestIds, isOnScreen) => {
      // The first rows are on screen before the settings are read and the load starts.
      for (const id of contestIds) {
        if (isOnScreen) onScreen.add(id);
        else onScreen.delete(id);
      }
      load?.showContests(contestIds, isOnScreen);
    },
    onRetry: () => load?.retry(),
  });
  grid = drawn;
  // After the list, because the filter bar goes before it, at any time.
  list.after(drawn.root);
  document.documentElement.toggleAttribute('data-oc-contest-grid-drawn', true);
  document.documentElement.removeAttribute('data-oc-contest-grid-missing');
  // The page numbers and the filter form stand after the list, so they may not be parsed yet.
  void whenDocumentReady().then(drawn.showPage);
  for (const [contestId, solved] of pageCounts) drawn.showPageCount(contestId, solved);
  const loading = new AbortController();
  stopLoading = loading;
  void getSettings().then((settings) => {
    drawn.showSettings(settings);
    if (loading.signal.aborted) return;
    load = loadGridData(sources, handle, siblingLabel, { signal: loading.signal, onChange: drawn.showData });
    load.showContests([...onScreen], true);
  });
}

function removeGrid(): void {
  stopLoading?.abort();
  grid?.remove();
  document.documentElement.removeAttribute('data-oc-contest-grid-drawn');
  document.documentElement.removeAttribute('data-oc-contest-filters-open');
  [stopLoading, grid] = [null, null];
}

/**
 * Takes a past row of the page into the grid. The grid is drawn once, after the last row, and only when it is the
 * layout: a person who never picks it gets no element and no request from it.
 */
export function addPastRow(parts: PastRow, undo: (() => void)[]): void {
  pastRows.push(parts);
  undo.push(() => {
    pastRows = pastRows.filter((other) => other !== parts);
    removeGrid();
  });
  if (!isFollowing) {
    isFollowing = true;
    onContestsLayoutChanged(drawGrid);
    onSettingsChanged((settings) => grid?.showSettings(settings));
  }
  if (!parts.row.nextElementSibling) drawGrid();
}

/** Codeforces wrote its solved count into the row of a contest; the grid says the same number. */
export function showPageCount(contestId: number, solved: SolvedCount): void {
  pageCounts.set(contestId, solved);
  grid?.showPageCount(contestId, solved);
}
