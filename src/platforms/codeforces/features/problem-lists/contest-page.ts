import { el } from '@/core/dom/create-element';
import {
  abilityNow,
  readStoredAbility,
  solveProbability,
  type StoredAbility,
} from '@/platforms/codeforces/analytics/skill-model';
import { getProblemset, type ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import type { ContestListRoute } from '@/platforms/codeforces/page-routes';
import { rankColor } from '@/platforms/codeforces/ranks';
import { currentHandle } from '@/platforms/codeforces/session';
import {
  HAS_ABILITY_KEY,
  PROBLEM_COLUMN_ATTRIBUTE,
  PROBLEM_COLUMNS_EVENT,
  PROBLEM_COLUMNS_TABLE_ATTRIBUTE,
  syncRatingColumn,
  unratedContestHintKey,
} from '@/platforms/codeforces/skin/adapters/contest-problem-columns';
import { columnCell } from '@/platforms/codeforces/table-columns';
import { hiddenRatingMark } from '@/platforms/codeforces/ui/hidden-rating';
import { problemRowTools } from '@/platforms/codeforces/ui/problem-row-tools';
import { ratingDisplayOf, ratingLevelChip } from '@/platforms/codeforces/ui/rating-level';
import { solveChanceClass, VAGUE_ABILITY_SD } from '@/platforms/codeforces/ui/solve-chance';

import { showContestSolveCounts } from './contest-solve-counts';
import type { ProblemListsContext } from './context';

/** Keeps a hint for the first paint of the next visit. */
function writeHint(key: string, isTrue: boolean): void {
  try {
    if (isTrue) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
  } catch {
    // The site may block storage, or have filled it; the next visit then settles a moment later.
  }
}

/** A contest's problem list: in-contest solve counts, and a rating badge with the solve chance on each problem. */
export async function startContestPage(context: ProblemListsContext, route: ContestListRoute): Promise<void> {
  const table = document.querySelector<HTMLTableElement>('table.problems');
  if (!table) return;
  void showContestSolveCounts(context.settings, table, route);
  const byIndex = context.settings.contestRatings
    ? await ratedProblemsOf(route.contestId)
    : new Map<string, ProblemsetProblem>();
  const hintKey = unratedContestHintKey(route.contestId);
  if (!byIndex?.size) {
    // Problems that did not load say nothing about the contest.
    if (byIndex && route.kind === 'contest') writeHint(hintKey, true);
    table.setAttribute('data-oc-no-ratings', '');
    return;
  }
  writeHint(hintKey, false);
  // Codeforces publishes the ratings days after a round, and the last visit then found none.
  syncRatingColumn(table);
  const handle = currentHandle();
  const ability = handle ? await readStoredAbility(handle) : null;
  writeHint(HAS_ABILITY_KEY, ability !== null);
  const placed = new Map<HTMLTableRowElement, RatingParts>();
  for (const row of table.querySelectorAll('tr')) {
    const index = row.querySelector('td.id a')?.textContent.trim();
    const problem = index ? byIndex.get(index) : undefined;
    if (!problem?.rating || row.querySelector('.oc-crating')) continue;
    const parts = ratingParts(context, problem.rating, ability, row.classList.contains('accepted-problem'));
    placed.set(row, parts);
    placeRatingParts(row, parts);
  }
  table.addEventListener(PROBLEM_COLUMNS_EVENT, () => {
    for (const [row, parts] of placed) placeRatingParts(row, parts);
  });
  table.setAttribute('data-oc-refresh', '');
  table.addEventListener('oc-refresh', () => {
    syncRatingColumn(table);
    for (const [row, parts] of placed) {
      parts.draw();
      placeRatingParts(row, parts);
    }
  });
}

async function ratedProblemsOf(contestId: number): Promise<Map<string, ProblemsetProblem> | null> {
  try {
    const problems = (await getProblemset()).value;
    return new Map(
      problems
        .filter((problem) => problem.contestId === contestId && problem.rating)
        .map((problem) => [problem.index, problem]),
    );
  } catch {
    return null;
  }
}

interface RatingParts {
  box: HTMLElement;
  badge: HTMLElement;
  chance: HTMLElement;
  /** Draws the badge and the chance for the current settings. */
  draw: () => void;
}

/**
 * Puts the badge and the chance in their own columns when the skin built them, else after the problem name, where
 * Classic shows them. A column the skin left out (every rating hidden, chance switched off) takes neither.
 */
function placeRatingParts(row: HTMLTableRowElement, parts: RatingParts): void {
  const table = row.closest('table');
  if (table?.hasAttribute(PROBLEM_COLUMNS_TABLE_ATTRIBUTE)) {
    parts.box.remove();
    const ratingCell = row.querySelector(`td[${PROBLEM_COLUMN_ATTRIBUTE}='rating']`);
    const chanceCell = row.querySelector(`td[${PROBLEM_COLUMN_ATTRIBUTE}='chance']`);
    if (ratingCell && parts.badge.parentElement !== ratingCell) ratingCell.prepend(parts.badge);
    if (chanceCell && parts.chance.parentElement !== chanceCell) chanceCell.prepend(parts.chance);
    if (!ratingCell) parts.badge.remove();
    if (!chanceCell) parts.chance.remove();
    return;
  }
  const nameCell = columnCell(row, 'name');
  if (!nameCell) return;
  parts.box.replaceChildren(parts.badge, parts.chance);
  problemRowTools(nameCell).append(parts.box);
}

/**
 * The rating of one problem: its number while ratings are shown and on a solved problem when the user reveals ratings
 * after a solve, a chip in the color mode, the hidden mark while ratings are hidden. Nothing in the row holds a number
 * that is not on screen. The solve chance shows only when switched on, and only next to the number.
 */
export function ratingParts(
  context: ProblemListsContext,
  rating: number,
  ability: StoredAbility | null | undefined,
  solved: boolean,
): RatingParts {
  const chance = el('span', { class: 'oc-cchance' });
  const badge = el('span', { class: 'oc-badge oc-crating' });
  const draw = (): void => {
    const { settings } = context;
    const display = ratingDisplayOf(settings, solved);
    const shown = display === 'shown';
    const probability = shown && settings.solveChance && ability && !solved ? solveProbability(ability, rating) : null;
    const vague = (ability ? abilityNow(ability).sd : 0) > VAGUE_ABILITY_SD;
    chance.textContent = probability === null ? '' : `${Math.round(100 * probability)}%`;
    chance.className = 'oc-cchance' + (probability === null ? '' : solveChanceClass(probability, vague));
    chance.title =
      probability === null
        ? ''
        : `Your chance to solve a ${rating} problem in a contest${vague ? ', low confidence after a long break' : ''}`;
    badge.classList.toggle('oc-crating--hidden', display === 'hidden');
    badge.classList.toggle('oc-crating--level', display === 'color');
    badge.title = shown ? 'Problem rating' : '';
    badge.style.removeProperty('--rank');
    if (shown) badge.style.setProperty('--rank', rankColor(rating));
    badge.replaceChildren(shown ? String(rating) : display === 'color' ? ratingLevelChip(rating) : hiddenRatingMark());
  };
  draw();
  return { box: el('div', { class: 'oc oc-crow' }), badge, chance, draw };
}
