import { GRAPH_RANKS } from '@/platforms/codeforces/rating-graph/model';
import { TOURIST_RATING } from '@/platforms/codeforces/ui/rank-emblem';

/** The scene of a dark page, or the bright one of a light page. */
export type Tone = 'dark' | 'light';
export type Hue = 'gray' | 'green' | 'cyan' | 'blue' | 'violet' | 'orange' | 'red';

/** A rank as the moment shows it. `id` is also the name of its files in `public/ranks`. */
export interface MomentRank {
  readonly id: string;
  readonly title: string;
  readonly min: number;
  /** 0 for Newbie to 10 for Tourist: the scene and its sound grow with it. */
  readonly level: number;
  readonly hue: Hue;
}

const HUES: readonly Hue[] = [
  'gray',
  'green',
  'cyan',
  'blue',
  'violet',
  'orange',
  'orange',
  'red',
  'red',
  'red',
  'red',
];

const RANKS: readonly MomentRank[] = [...GRAPH_RANKS, { id: 'tourist', title: 'Tourist', min: TOURIST_RATING }].map(
  ({ id, title, min }, level) => ({ id, title, min: Math.max(0, min), level, hue: HUES[level] ?? 'red' }),
);

const UNRATED: MomentRank = { id: 'unrated', title: 'Unrated', min: 0, level: 0, hue: 'gray' };

/** The rank that starts at `floor`, as `rankFloor` gives it; null is a person without a rating. */
export const momentRank = (floor: number | null): MomentRank =>
  floor === null ? UNRATED : (RANKS.findLast((rank) => floor >= rank.min) ?? UNRATED);
