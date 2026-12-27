import { el } from '@/core/dom/create-element';
import { GRAPH_RANKS, type GraphRank } from '@/platforms/codeforces/rating-graph/model';

import type { HeroRating } from './hero-values';

const TOP_RANK_SPAN = 1000;
/** Two pins closer than this share of the current rank's segment would read as one. */
const NEAREST_PINS = 6;

/** The next rank above `rating` and the points still missing, or null at the top rank. */
export function nextRank(rating: number): { readonly rank: GraphRank; readonly points: number } | null {
  const rank = GRAPH_RANKS.find((candidate) => candidate.min > rating);
  return rank ? { rank, points: rank.min - rating } : null;
}

/** The rank colour name the card colours by (`blue` for `--rank-blue`); the legendary rank draws in red. */
export function rankColorName(rank: GraphRank): string {
  return rank.color.startsWith('--rank-') ? rank.color.slice('--rank-'.length) : 'red';
}

/** How far a rating is inside its rank, in percent of the way to the next one. */
export function rankProgress({ value, rank }: Pick<HeroRating, 'value' | 'rank'>): number {
  const top = GRAPH_RANKS[GRAPH_RANKS.indexOf(rank) + 1]?.min ?? rank.min + TOP_RANK_SPAN;
  return Math.min(100, Math.max(0, ((value - rank.min) / (top - rank.min)) * 100));
}

/** Where a pin sits in its segment: at the very end, or far enough in that the rest is no sliver. */
export function pinPosition(percent: number): number {
  if (percent < 10) return 6;
  if (percent < 14) return 14;
  if (percent > 90) return 94;
  return Math.min(percent, 86);
}

const pin = (kind: 'now' | 'peak', position: number): HTMLElement =>
  el('b', {
    class: `oc-rank-ladder-pin oc-rank-ladder-${kind}`,
    style: { left: `${String(Math.round(position * 10) / 10)}%` },
  });

/** All ten ranks as one bar in their band colours, the current one wide, with pins at the rating and at the peak. */
export function rankLadder(rating: HeroRating | null, peak: HeroRating | null): HTMLElement {
  const next = rating && nextRank(rating.value);
  const label = !rating
    ? 'No rating yet'
    : next
      ? `${String(rating.value)}, ${String(next.points)} points to ${next.rank.title}`
      : String(rating.value);
  const now = rating ? pinPosition(rankProgress(rating)) : 0;
  const best = peak ? pinPosition(rankProgress(peak)) : 0;
  const showsPeak =
    rating &&
    peak &&
    peak.value !== rating.value &&
    !(peak.rank === rating.rank && Math.abs(best - now) < NEAREST_PINS);
  return el(
    'div',
    { class: `oc-rank-ladder${rating ? '' : ' oc-rank-ladder-empty'}`, role: 'img', 'aria-label': label },
    GRAPH_RANKS.map((rank) =>
      el(
        'i',
        {
          class: `oc-rank-ladder-band${rank === rating?.rank ? ' oc-rank-ladder-current' : ''}`,
          'data-oc-band': rank.id,
        },
        [showsPeak && rank === peak.rank ? pin('peak', best) : null, rank === rating?.rank ? pin('now', now) : null],
      ),
    ),
  );
}
