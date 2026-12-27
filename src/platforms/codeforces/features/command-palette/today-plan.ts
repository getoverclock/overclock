import { solveProbability, type StoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';

/** One stored plan row: `[problemKey, why]`. */
export type TodayPlanEntry = readonly [key: string, why: string];

/** A problem in the plan: from the problemset, or an upsolve entry missing from it. */
export type PlanProblem = ProblemsetProblem | ProblemProgress;

interface TodayPlanRow {
  readonly problem: PlanProblem;
  readonly why: string;
  readonly chance: number;
  /** Predicted minutes; 0 without a speed model. */
  readonly minutes: number;
}

export interface TodayPlan {
  readonly rows: TodayPlanRow[];
  readonly total: number;
  /** True when the plan was built now and should be saved; false when it came from `savedEntries`. */
  readonly isNew: boolean;
}

export interface TodayPlanInput {
  readonly ability: StoredAbility;
  readonly problems: readonly ProblemsetProblem[];
  /** The plan saved earlier today, if any. */
  readonly savedEntries: readonly TodayPlanEntry[] | null;
  readonly upsolve: readonly ProblemProgress[];
  readonly solved: ReadonlySet<string>;
  readonly tried: ReadonlySet<string>;
  readonly hideTags: boolean;
  /** The local day; it seeds the random picks so the plan is the same all day. */
  readonly date: Date;
  /** Unix seconds for the solve chances; the current time when omitted. */
  readonly now?: number;
}

/** Stops adding rows once two are in and the next would pass this many minutes. */
const BUDGET_MINUTES = 100;

/**
 * About 90 minutes of practice from the user's models: one upsolve, two problems at their level (in their slowest
 * topic when possible) and one stretch problem. A plan saved earlier the same day is reused.
 */
export function buildTodayPlan(input: TodayPlanInput): TodayPlan {
  const { ability, problems, upsolve, solved, tried, hideTags, date, now } = input;
  const chance = (rating: number): number => solveProbability(ability, rating, now);
  const speed = ability.speed;
  const minutes = (p: PlanProblem): number => {
    if (!speed) return 0;
    const offsets = p.tags.flatMap((tag) => {
      const offset = speed.tags[tag];
      return offset === undefined ? [] : [offset];
    });
    return Math.round(
      Math.exp(
        speed.a +
          (speed.b * (p.rating - ability.m)) / 100 +
          (offsets.length ? offsets.reduce((a, b) => a + b, 0) / offsets.length : 0),
      ),
    );
  };
  const finish = (picked: readonly { problem: PlanProblem; why: string }[], isNew: boolean): TodayPlan => {
    const rows = picked.map(({ problem, why }) => ({
      problem,
      why,
      chance: chance(problem.rating),
      minutes: minutes(problem),
    }));
    return { rows, total: rows.reduce((t, r) => t + (r.minutes || 0), 0), isNew };
  };

  if (input.savedEntries?.length) {
    const byKey = new Map(problems.map((p) => [p.key, p]));
    const saved = input.savedEntries.flatMap(([key, why]) => {
      const problem = byKey.get(key);
      return problem ? [{ problem, why }] : [];
    });
    if (saved.length) return finish(saved, false);
  }

  let seed = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
  const random = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const pickOne = <T>(list: readonly T[]): T | null =>
    list.length ? (list[Math.floor(random() * list.length)] ?? null) : null;
  const fresh = problems.filter((p) => p.rating && p.solvedCount >= 300 && !tried.has(p.key) && !solved.has(p.key));
  const inBand =
    (lo: number, hi: number) =>
    (p: PlanProblem): boolean => {
      const c = chance(p.rating);
      return c >= lo && c <= hi;
    };
  const upsolveNext = upsolve.filter((p) => p.rating && inBand(0.35, 0.7)(p)).sort((a, b) => b.lastAt - a.lastAt)[0];
  const slowest = speed
    ? Object.entries(speed.tags)
        .filter(([tag]) => fresh.filter((p) => p.tags.includes(tag)).length > 50)
        .sort((a, b) => b[1] - a[1])[0]?.[0]
    : undefined;
  const slowWhy = hideTags ? 'your slowest topic' : `${slowest ?? ''}, your slowest topic`;
  const preferSlowest = (list: ProblemsetProblem[]): [ProblemsetProblem[], boolean] => {
    const inTopic = slowest ? list.filter((p) => p.tags.includes(slowest)) : [];
    return inTopic.length ? [inTopic, true] : [list, false];
  };
  const [core1Pool, core1Slow] = preferSlowest(fresh.filter(inBand(0.55, 0.65)));
  const core1 = pickOne(core1Pool);
  const [core2Pool, core2Slow] = preferSlowest(
    fresh.filter((p) => inBand(0.45, 0.55)(p) && p.rating !== core1?.rating),
  );
  const core2 = pickOne(core2Pool);
  const stretch = pickOne(fresh.filter(inBand(0.25, 0.35)));
  const parts: { problem: PlanProblem; why: string; rank: number }[] = [];
  if (upsolveNext) {
    parts.push({
      problem: problems.find((x) => x.key === upsolveNext.key) ?? upsolveNext,
      why: 'upsolve, tried before',
      rank: 0,
    });
  }
  if (core1) parts.push({ problem: core1, why: core1Slow ? slowWhy : 'at your level', rank: 1 });
  if (core2) parts.push({ problem: core2, why: core2Slow ? slowWhy : 'at your level', rank: 3 });
  if (stretch) parts.push({ problem: stretch, why: 'stretch', rank: 2 });
  const chosen: typeof parts = [];
  let total = 0;
  for (const part of parts.toSorted((a, b) => a.rank - b.rank)) {
    const min = minutes(part.problem);
    if (chosen.length >= 2 && total + min > BUDGET_MINUTES) continue;
    chosen.push(part);
    total += min;
  }
  return finish(chosen, true);
}
