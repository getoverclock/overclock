import type { MomentRank, Tone } from '@/platforms/codeforces/promotion/moment-ranks';

import type { PhotoCrop } from './posters/drawing/photo';

/** The size of a card in its own pixels; a file has twice as many. */
export const SHAPES = {
  post: [1080, 1350],
  square: [1080, 1080],
  story: [1080, 1920],
  wide: [1600, 900],
  tall: [1080, 1440],
} as const satisfies Readonly<Record<string, readonly [width: number, height: number]>>;
export type Shape = keyof typeof SHAPES;

/** What the person can take off a card. */
export type CardPart = 'photo' | 'name' | 'handle' | 'line' | 'rating' | 'contest' | 'place' | 'mark';

/**
 * Everything a card can say. Null is unknown or taken off by the person; a poster composes itself without it and
 * leaves no gap. At least one of `name` and `handle` is always there.
 */
export interface CardFacts {
  readonly rank: MomentRank;
  /** The rank before; null for a first rank. */
  readonly before: MomentRank | null;
  readonly name: string | null;
  readonly handle: string | null;
  /** What is special about the rank, such as "First time". */
  readonly line: string | null;
  readonly ratingBefore: number | null;
  readonly rating: number | null;
  /** The rating of today, also long after the promotion; null when Codeforces did not answer. */
  readonly ratingToday: number | null;
  /** The number of rated contests, only while it is six or less: those carry gift points, so the gain says little. */
  readonly earlyContests: number | null;
  readonly contest: string | null;
  readonly date: string | null;
  readonly place: number | null;
  /**
   * How many people were rated in the contest, for the parked poster Result. Always null in the window: Codeforces
   * gives it only as the whole result list, a few megabytes for a large round.
   */
  readonly fieldSize: number | null;
  /** The number of rated contests until the rank was reached for the first time; 0 when it is not known. */
  readonly contestsToRank: number;
  /** The ratings after each contest, the oldest first. */
  readonly ratings: readonly number[];
  readonly hasMark: boolean;
  readonly crop: PhotoCrop;
}

/** The pictures of a card, all of them readable by a canvas. */
export interface CardArt {
  readonly symbol: HTMLCanvasElement;
  readonly symbolBefore: HTMLCanvasElement | null;
  readonly photo: HTMLCanvasElement | null;
  readonly mark: CanvasImageSource;
}

export interface CardRequest {
  readonly facts: CardFacts;
  readonly art: CardArt;
  readonly shape: Shape;
  readonly tone: Tone;
}

/** One kind of card. A new one is a file in `posters/` and a line in `posters/index.ts`; the window needs no change. */
export interface Poster {
  readonly id: string;
  readonly name: string;
  /** The parts that change something in it. The window has a switch for these only. */
  readonly parts: readonly CardPart[];
  /** Whether the facts are enough for it. */
  readonly fits: (facts: CardFacts) => boolean;
  /** For one that needs the rating history: whether it can fit once that is there. */
  readonly canFitWithHistory?: (facts: CardFacts) => boolean;
  /** It keeps its own colours, so the window offers no dark and light form, and no grain goes over it. */
  readonly isPainting?: true;
  /** Draws in the pixels of {@link SHAPES}; the scale is set. One with files of its own loads them here. */
  readonly draw: (g: CanvasRenderingContext2D, request: CardRequest) => void | Promise<void>;
}
