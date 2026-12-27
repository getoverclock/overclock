import { el } from '@/core/dom/create-element';
import { PROBLEM_RATINGS, RANK_FILL_INK, rankOf } from '@/platforms/codeforces/ranks';
import { GRAPH_RANKS, rankAt } from '@/platforms/codeforces/rating-graph/model';
import type { RatingDisplay, Settings } from '@/settings/settings';

const LOWEST_RATING = PROBLEM_RATINGS[0] ?? 800;
const HIGHEST_RATING = PROBLEM_RATINGS.at(-1) ?? 3500;

/** How a problem's rating shows: as the user chose, or in full on a solved problem with "reveal after solve" on. */
export function ratingDisplayOf(
  settings: Pick<Settings, 'ratingDisplay' | 'revealAfterSolve'>,
  solved: boolean,
): RatingDisplay {
  return solved && settings.revealAfterSolve ? 'shown' : settings.ratingDisplay;
}

/** A level: the problem ratings of one rank color. */
interface RatingLevel {
  readonly title: string;
  readonly low: number;
  readonly high: number;
}

/**
 * The levels, lowest first. Ranks that share a color are one level under the name of the lowest one: only the rating
 * 2300 is an International Master, so that name would give the number away.
 */
const RATING_LEVELS: readonly RatingLevel[] = GRAPH_RANKS.filter(
  (rank, i) => rank.color !== GRAPH_RANKS[i - 1]?.color,
).map(({ title, min }, i, starts) => ({
  title,
  low: Math.max(LOWEST_RATING, min),
  high: (starts[i + 1]?.min ?? HIGHEST_RATING + 100) - 100,
}));

function levelOf(rating: number): number {
  return Math.max(
    0,
    RATING_LEVELS.findLastIndex((level) => rating >= level.low),
  );
}

/** The place of a rating's level among the levels, from 0; -1 without a rating. */
export function ratingLevelIndex(rating: number): number {
  return rating ? levelOf(rating) : -1;
}

/** The word of a level, such as "Expert". */
export function ratingLevelWord(rating: number): string {
  return RATING_LEVELS[levelOf(rating)]?.title ?? '';
}

/** The level of a problem in words, such as "Expert level". */
export function ratingLevelName(rating: number): string {
  return `${ratingLevelWord(rating)} level`;
}

/**
 * The rating range a filter, a link or a label may use: as asked while numbers show, else widened to whole levels. A
 * range that cuts through a level pins the number: a green problem in "1300 to 1600" can only be 1300.
 */
export function ratingRangeFor(
  settings: Pick<Settings, 'ratingDisplay'>,
  low: number,
  high: number,
): readonly [low: number, high: number] {
  if (settings.ratingDisplay === 'shown') return [low, high];
  return [RATING_LEVELS[levelOf(low)]?.low ?? low, RATING_LEVELS[levelOf(high)]?.high ?? high];
}

export interface RatingLevelOptions {
  /** Overclock estimated the rating, because Codeforces has not rated the problem. */
  readonly estimated?: boolean;
}

/**
 * Stands in for a rating in the color mode: a chip filled with the rank color, its level in words for tooltip and
 * screen reader. The lowest level writes its word on the chip, because an empty grey box reads as a loading
 * placeholder.
 */
export function ratingLevelChip(rating: number, { estimated = false }: RatingLevelOptions = {}): HTMLElement {
  const name = `${ratingLevelName(rating)}${estimated ? ', estimated' : ''}`;
  return el(
    'span',
    {
      class: 'oc-badge oc-rating-level',
      role: 'img',
      title: name,
      'aria-label': name,
      style: {
        '--rank': `var(${rankAt(rating).color})`,
        '--oc-rank-official': rankOf(rating).color,
        '--oc-rank-ink': RANK_FILL_INK,
      },
    },
    levelOf(rating) === 0 ? ratingLevelWord(rating) : null,
  );
}
