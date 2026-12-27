import { PRACTICE_BAND_NAME, practiceBand } from '@/platforms/codeforces/practice-band';
import { ratingRangeFor } from '@/platforms/codeforces/ui/rating-level';
import type { Settings } from '@/settings/settings';

/** The `tags` parameter of a problemset address, split into a rating range and the other tags. */
export interface ProblemsetFilter {
  /** The rating range tag as written, for example `1300-1600`, or `1900-` and `-1500` with one open end. */
  readonly ratingTag: string | undefined;
  /** Lowest rating of the range, or 0 for none. */
  readonly low: number;
  /** Highest rating of the range, or 0 for none. */
  readonly high: number;
  readonly otherTags: readonly string[];
}

/** A rating range chip: label, lowest and highest rating. */
export type RatingRange = readonly [label: string, low: number, high: number];

/** Codeforces' en dash, kept in the range labels the user sees. */
const RANGE_DASH = '\u2013';

const PRESET_RANGES: readonly RatingRange[] = [
  [`800${RANGE_DASH}1200`, 800, 1200],
  [`1300${RANGE_DASH}1600`, 1300, 1600],
  [`1700${RANGE_DASH}2000`, 1700, 2000],
  ['2100+', 2100, 3500],
];

/** The presets while numbers do not show: whole levels, so a range and a color never pin a number together. */
const LEVEL_RANGES: readonly RatingRange[] = [
  [`800${RANGE_DASH}1100`, 800, 1100],
  [`1200${RANGE_DASH}1500`, 1200, 1500],
  [`1600${RANGE_DASH}1800`, 1600, 1800],
  [`1900${RANGE_DASH}2300`, 1900, 2300],
  ['2400+', 2400, 3500],
];

/** Parses the `tags` parameter, for example `dp,1300-1600`. */
export function parseProblemsetFilter(tagsParam: string | null): ProblemsetFilter {
  const tags = (tagsParam ?? '')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
  const isRange = (tag: string): boolean => /^(?:\d+-\d*|-\d+)$/.test(tag);
  const ratingTag = tags.find(isRange);
  const [low = 0, high = 0] = ratingTag ? ratingTag.split('-').map(Number) : [];
  return { ratingTag, low, high, otherTags: tags.filter((tag) => !isRange(tag)) };
}

/** The rating chips: the user's practice band first, then the presets that differ from it. */
export function ratingRanges(rating: number, settings: Pick<Settings, 'ratingDisplay'>): RatingRange[] {
  const [bandLow, bandHigh] = ratingRangeFor(settings, ...practiceBand(rating));
  const presets = settings.ratingDisplay === 'shown' ? PRESET_RANGES : LEVEL_RANGES;
  return [
    [`${PRACTICE_BAND_NAME} ${bandLow}${RANGE_DASH}${bandHigh}`, bandLow, bandHigh],
    ...presets.filter(([, low, high]) => !(low === bandLow && high === bandHigh)),
  ];
}

/** The problemset address that keeps `search` and the other tags and sets the rating range; 0 clears it. */
export function problemsetFilterHref(search: string, otherTags: readonly string[], low: number, high: number): string {
  const params = new URLSearchParams(search);
  const tags = [...otherTags, ...(low ? [`${low}-${high}`] : [])];
  if (tags.length) params.set('tags', tags.join(','));
  else params.delete('tags');
  return `/problemset?${params.toString()}`;
}
