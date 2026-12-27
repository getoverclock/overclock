import { PROBLEM_RATINGS } from './ranks';

const LOWEST = PROBLEM_RATINGS[0] ?? 800;
const HIGHEST = PROBLEM_RATINGS.at(-1) ?? 3500;

/** The name every "near my level" rating range uses. */
export const PRACTICE_BAND_NAME = 'Near my level';

/**
 * The user's practice band, the one "near my level" range on every page: from 100 below to 200 above the rating
 * rounded to 100, within the ratings that problems have. Without a rating it centers on 1200.
 */
export function practiceBand(rating: number): readonly [low: number, high: number] {
  const base = rating ? Math.min(HIGHEST, Math.max(LOWEST, Math.round(rating / 100) * 100)) : 1200;
  return [Math.max(LOWEST, base - 100), Math.min(HIGHEST, base + 200)];
}
