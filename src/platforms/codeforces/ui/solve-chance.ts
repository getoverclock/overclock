import { abilityNow, solveProbability, type StoredAbility } from '@/platforms/codeforces/analytics/skill-model';

/** Above this ability spread, in rating points, a solve chance is too vague to color as high or low. */
export const VAGUE_ABILITY_SD = 250;

/** The modifier class of a solve chance badge: ` is-vague`, ` is-high` (70% or more), ` is-mid` (30% or more) or ` is-low`. */
export function solveChanceClass(probability: number, vague: boolean): string {
  if (vague) return ' is-vague';
  if (probability >= 0.7) return ' is-high';
  return probability >= 0.3 ? ' is-mid' : ' is-low';
}

/** The z score that bounds the middle half of a normal distribution. */
const MIDDLE_HALF_Z = 0.674;

/** Below this solve chance the expected solve time is too uncertain to show. */
const MIN_CHANCE_FOR_TIME = 0.15;

/** The user's expected contest solve time for one problem, in minutes. */
export interface SolveTimeForecast {
  readonly middle: number;
  /** Bounds of the middle half. */
  readonly low: number;
  readonly high: number;
  /** Contest accepts the speed fit is based on. */
  readonly samples: number;
  /** True when the visible tags changed the estimate. */
  readonly tagAdjusted: boolean;
}

/** The personal estimates for one problem: solve chance and, when the chance is not tiny, the expected time. */
export interface SolveForecast {
  readonly probability: number;
  readonly percent: number;
  /** The ability spread is too wide to color the chance as high or low. */
  readonly vague: boolean;
  readonly abilityMean: number;
  readonly abilitySd: number;
  readonly time: SolveTimeForecast | null;
}

/**
 * Solve chance and expected solve time for a problem of `rating`. Pass only the tags the user may see, so hidden
 * tags never shape the estimate.
 */
export function solveForecast(ability: StoredAbility, rating: number, visibleTags: readonly string[]): SolveForecast {
  const now = abilityNow(ability);
  const probability = solveProbability(ability, rating);
  const speed = ability.speed;
  let time: SolveTimeForecast | null = null;
  if (speed && probability >= MIN_CHANCE_FOR_TIME) {
    const offsets = visibleTags.map((tag) => speed.tags[tag]).filter((offset) => offset !== undefined);
    const logMinutes =
      speed.a +
      (speed.b * (rating - now.m)) / 100 +
      (offsets.length ? offsets.reduce((x, y) => x + y, 0) / offsets.length : 0);
    time = {
      middle: Math.round(Math.exp(logMinutes)),
      low: Math.round(Math.exp(logMinutes - MIDDLE_HALF_Z * speed.sigma)),
      high: Math.round(Math.exp(logMinutes + MIDDLE_HALF_Z * speed.sigma)),
      samples: speed.n,
      tagAdjusted: offsets.length > 0,
    };
  }
  return {
    probability,
    percent: Math.round(100 * probability),
    vague: now.sd > VAGUE_ABILITY_SD,
    abilityMean: now.m,
    abilitySd: now.sd,
    time,
  };
}
