import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import type { ProblemIdParts } from '@/platforms/codeforces/problem-id';

/**
 * What the shape of a tile says: a full fill, a ring, a soft fill or a dashed ring, so no state rests on hue alone.
 * `unsent` is a problem left open with no submission yet, which only My practice knows.
 */
export type ProblemTileState = 'solved' | 'tried' | 'untried' | 'unsent';

/**
 * A problem ID with its letter in a tile. The number comes first in the page, so its text, a copy and find in page
 * give "2294A"; the stylesheet draws the tile first.
 */
export function problemTileParts({ number, index }: ProblemIdParts, state: ProblemTileState): HTMLElement[] {
  return [
    ...(number ? [keepUntranslated(el('span', { class: 'oc-problem-tile__number' }, number))] : []),
    keepUntranslated(el('span', { class: 'oc-problem-tile', 'data-state': state }, index)),
  ];
}
