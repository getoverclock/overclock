import type { LogSubmission, PreparedModel } from '@/platforms/codeforces/analytics/skill-model';
import { PROBLEM_RATINGS } from '@/platforms/codeforces/ranks';

const SECONDS_PER_DAY = 86_400;
/** Fewer problems than this make a share too rough to act on. */
const MIN_PRACTICE_PROBLEMS = 20;
const MIN_UPSOLVED = 10;
/** From this rating gap on, a problem is far above the user's rating. */
const FAR_ABOVE = 400;
/** Problem ratings come in steps of 100, so a smaller gap is only rounding. */
const FAR_BELOW = 100;
/** No problem has a higher rating, so nobody practises below their level only because their own rating is higher. */
const HIGHEST_RATING = PROBLEM_RATINGS.at(-1) ?? 3500;

/**
 * The share of practice that is far above or below the rating the user had that day, as one sentence, or null when
 * neither stands out. Practice before the first rated contest does not count, because no rating is known for it.
 */
export function practiceSpread({
  hist,
  log,
  ratingAt,
}: Pick<PreparedModel, 'hist' | 'log' | 'ratingAt'>): string | null {
  const ratedSince = hist[0]?.t;
  if (ratedSince === undefined) return null;
  const firstTry = new Map<string, LogSubmission>();
  for (const s of log) if (!firstTry.has(s.key)) firstTry.set(s.key, s);
  const gaps = [...firstTry.values()]
    .filter((s) => s.pt === 'P' && s.rating && s.t >= ratedSince)
    .map((s) => s.rating - Math.min(HIGHEST_RATING, ratingAt(s.t)));
  if (gaps.length < MIN_PRACTICE_PROBLEMS) return null;
  const share = (fits: (gap: number) => boolean): number => gaps.filter(fits).length / gaps.length;
  const above = share((gap) => gap >= FAR_ABOVE);
  const below = share((gap) => gap <= -FAR_BELOW);
  if (above > 0.3) return `${Math.round(100 * above)}% of your practice was ${FAR_ABOVE} or more above your rating.`;
  return below > 0.5
    ? `${Math.round(100 * below)}% of your practice was ${FAR_BELOW} or more below your rating.`
    : null;
}

/** The days within which 9 of 10 upsolved problems of rated contests were done; null with too few of them. */
export function daysToUpsolve({ log, parts }: Pick<PreparedModel, 'log' | 'parts'>): number | null {
  const acceptedAt = new Map<string, number>();
  for (const s of log) if (s.verdict === 'OK' && !acceptedAt.has(s.key)) acceptedAt.set(s.key, s.t);
  const days = parts
    .filter((part) => part.rated)
    .flatMap(({ rows, start, dur }) =>
      rows.flatMap((row) => {
        const at = row.y ? undefined : acceptedAt.get(row.key);
        return at !== undefined && at > start + dur ? [(at - start - dur) / SECONDS_PER_DAY] : [];
      }),
    )
    .toSorted((a, b) => a - b);
  if (days.length < MIN_UPSOLVED) return null;
  return Math.ceil(days[Math.ceil(0.9 * days.length) - 1] ?? 0);
}
