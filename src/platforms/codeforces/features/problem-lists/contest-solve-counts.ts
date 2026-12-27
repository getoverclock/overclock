import { el } from '@/core/dom/create-element';
import { getContestInfo, getOfficialTotals, type OfficialTotals } from '@/platforms/codeforces/api/queries';
import { isContestRunningOnPage } from '@/platforms/codeforces/contest-clock';
import type { ContestListRoute } from '@/platforms/codeforces/page-routes';
import { columnCell } from '@/platforms/codeforces/table-columns';
import { problemRowTools } from '@/platforms/codeforces/ui/problem-row-tools';
import type { Settings } from '@/settings/settings';

/** The text of each native solver count as Codeforces wrote it, so the Classic look can show it again. */
const nativeSolverText = new WeakMap<Text, string>();

/**
 * In a palette look writes each native solver count such as "x13276" as "13,276 solved" on one line, in the same
 * number format as the in-contest count Overclock adds under it. In the Classic look puts the native text back.
 */
export function syncSolverCountsWithLook(table: Element, paletteLook: boolean): void {
  for (const index of table.querySelectorAll('td.id')) {
    const cell = columnCell(index.parentElement, 'count');
    if (paletteLook) cell?.classList.add('oc-solvers-cell');
    else if (cell?.classList.contains('oc-solvers-cell')) cell.classList.remove('oc-solvers-cell');
  }
  for (const link of table.querySelectorAll('td a[title*="Participants"]')) {
    if (paletteLook) link.classList.add('oc-solvers');
    else if (link.classList.contains('oc-solvers')) link.classList.remove('oc-solvers');
    for (const node of link.childNodes) {
      if (!(node instanceof Text)) continue;
      const native = nativeSolverText.get(node) ?? node.data;
      nativeSolverText.set(node, native);
      node.data = paletteLook
        ? native.replace(/x\s*(\d+)/, (_, count: string) => `${Number(count).toLocaleString('en-US')} solved`)
        : native;
    }
  }
}

/**
 * Puts each in-contest count under the native solver count in a palette look, and after the problem's name in Classic,
 * where a second line would make the native cell wider and its row taller.
 */
export function placeSolveCountsForLook(table: Element, paletteLook: boolean): void {
  for (const count of table.querySelectorAll('.oc-incontest')) {
    const row = count.closest('tr');
    const nameCell = columnCell(row, 'name');
    const countCell = columnCell(row, 'count');
    if (!countCell || !nameCell) continue;
    const host = paletteLook ? countCell : problemRowTools(nameCell);
    if (count.parentElement !== host) host.append(count);
  }
}

/** The share of contestants who solved, in percent without the sign: "<1" when above zero but below 1%. */
export function solveShareText(accepted: number, contestants: number): string {
  return accepted && accepted * 100 < contestants ? '<1' : String(Math.round((100 * accepted) / contestants));
}

/**
 * The widest text the in-contest line of a row can get: Codeforces' own count beside it also counts the contest, so no
 * in-contest count is higher. Holding this much room from the start keeps a row that wraps from gaining a line.
 */
export function widestSolveCount(row: Element): string {
  const native = row.querySelector('a[title*="Participants"]')?.textContent.replace(/\D/g, '');
  return `${Number(native ?? 0).toLocaleString('en-US')} in contest \u00b7 100%`;
}

/**
 * Adds "123 in contest · 4%" under the solve count of each problem in the list of a finished contest. While a contest
 * runs nobody practises, so Codeforces' own count says it all, and a second one would only be older.
 */
export async function showContestSolveCounts(
  settings: Settings,
  table: Element,
  route: ContestListRoute,
): Promise<void> {
  if (!settings.contestSolveCounts || isContestRunningOnPage()) return;
  // The line has its height and width in each row from the start, so no row changes when the totals arrive.
  const placeholders = new Map<string, HTMLElement>();
  for (const row of table.querySelectorAll('tr')) {
    const index = row.querySelector('td.id a')?.textContent.trim();
    const cell = columnCell(row, 'count');
    if (!index || !cell || cell.querySelector('.oc-incontest')) continue;
    const placeholder = el(
      'div',
      { class: 'oc oc-incontest', 'aria-hidden': 'true', 'data-oc-room': widestSolveCount(row) },
      el('span', { class: 'oc-incontest-line' }, '\u00a0'),
    );
    cell.append(placeholder);
    placeholders.set(index, placeholder);
  }
  placeSolveCountsForLook(table, document.documentElement.hasAttribute('data-oc-ds'));
  const contest = (await getContestInfo().catch(() => null))?.value[route.contestId];
  const finished = contest?.[3] === 1;
  const totals: OfficialTotals | null =
    contest && !finished ? null : ((await getOfficialTotals(route, finished).catch(() => null))?.value ?? null);
  if (!totals) {
    for (const placeholder of placeholders.values()) placeholder.classList.add('oc-incontest--none');
    return;
  }
  const contestantCount = totals._n;
  const contestants = typeof contestantCount === 'number' ? contestantCount : 0;
  for (const [index, placeholder] of placeholders) {
    const counts = totals[index];
    if (!counts || typeof counts === 'number') {
      placeholder.classList.add('oc-incontest--none');
      continue;
    }
    const [accepted, tried] = counts;
    placeholder.removeAttribute('aria-hidden');
    placeholder.title = `${accepted.toLocaleString('en-US')} of ${contestants.toLocaleString('en-US')} official contestants solved it during the round (${tried.toLocaleString('en-US')} tried). The number above also counts practice and virtual solves.`;
    placeholder.firstElementChild?.replaceChildren(
      el('b', {}, accepted.toLocaleString('en-US')),
      el('span', {}, 'in contest'),
      ...(contestants
        ? [
            el('span', { class: 'oc-incontest-end' }, [
              el('span', {}, '\u00b7'),
              el('span', { class: 'oc-incontest-share' }, `${solveShareText(accepted, contestants)}%`),
            ]),
          ]
        : []),
    );
  }
}
