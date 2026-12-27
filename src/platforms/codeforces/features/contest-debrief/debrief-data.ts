import type { CacheResult } from '@/core/storage/cache';
import { estimateUnratedRatings } from '@/platforms/codeforces/analytics/rating-estimate';
import { readStoredAbility, solveProbability, type StoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import type { ContestInfoById, ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import type { RatingChange } from '@/platforms/codeforces/api/types';
import type { SubmissionSummary } from '@/platforms/codeforces/submission-summary';

import type { AbilityBefore, ContestRun, DebriefOptions, DebriefRow } from './debrief-card';

type Answer<T> = Promise<CacheResult<T> | null>;

/** Where the debrief's data comes from: what is stored, or the API with its cache. */
export interface DebriefSources {
  readonly summary: Answer<SubmissionSummary>;
  readonly contests: Answer<ContestInfoById>;
  readonly problemset: Answer<readonly ProblemsetProblem[]>;
  /** Asked only after an official run, the only kind that changes the rating. */
  readonly ratings: () => Answer<readonly RatingChange[]>;
}

export type DebriefFacts = Omit<DebriefOptions, 'settings'>;

export type DebriefAnswer =
  | {
      readonly facts: DebriefFacts;
      /** Changes when any source was loaded again. */
      readonly version: string;
    }
  | {
      readonly facts: null;
      /** False when the user has no finished run here, or that cannot be known. */
      readonly tookPart: boolean;
      /** Why there is no debrief, in one sentence. */
      readonly reason: string;
    };

const none = (reason: string, tookPart = false): DebriefAnswer => ({ facts: null, tookPart, reason });

/** Ability as it was just before the contest: the last trajectory point at least a minute before the start. */
function abilityBefore(ability: StoredAbility, start: number): AbilityBefore {
  const point = (ability.traj ?? []).filter(([t]) => t < start - 60).pop();
  if (point) return { m: point[1], v: point[2] * point[2], tl: point[0], speed: ability.speed };
  return { m: ability.m, v: ability.v, tl: ability.tl, speed: ability.speed };
}

/** The user's latest run of a contest, official, virtual or out of competition; practice and team runs do not count. */
export function latestRun(log: SubmissionSummary['log'], contestId: number): ContestRun | undefined {
  const runs = new Map<string, ContestRun>();
  for (const [contest, idx, verdict, t, rel, pt, , , team] of log) {
    if (contest !== contestId || !'CVO'.includes(pt) || team || rel >= 1e9) continue;
    const key = `${pt}:${Math.round((t - rel) / 600)}`;
    let run = runs.get(key);
    if (!run) {
      run = { pt, start: t - rel, subs: [] };
      runs.set(key, run);
    }
    run.subs.push({ idx, verdict, t, rel, pt });
  }
  return [...runs.values()].sort((a, b) => b.start - a.start)[0];
}

/** Each problem of the user's latest finished run against what the models expected, or why there is no debrief. */
export async function readDebrief(contestId: number, handle: string, sources: DebriefSources): Promise<DebriefAnswer> {
  const [summary, contests] = await Promise.all([sources.summary, sources.contests]);
  const meta = contests?.value[contestId];
  if (!summary || !contests || !meta) {
    return none('Codeforces did not send your submissions, so there is no debrief now. Reload the page to try again.');
  }
  const { log } = summary.value;
  const duration = meta[0];
  const run = latestRun(log, contestId);
  if (!run) return none('Codeforces lists no contest submission of yours here, so there is no debrief.');
  if (Date.now() / 1000 < run.start + duration) return none('The debrief shows once your contest ends.');
  const [problemset, ratings] = await Promise.all([sources.problemset, run.pt === 'C' ? sources.ratings() : null]);
  if (!problemset) {
    return none(
      'Codeforces did not send the problem list, so there is no debrief now. Reload the page to try again.',
      true,
    );
  }
  const problems = problemset.value
    .filter((p) => p.contestId === contestId)
    .sort((a, b) => a.index.localeCompare(b.index, undefined, { numeric: true }));
  if (!problems.length) {
    return none('Codeforces has not added these problems to the problemset yet; the debrief shows once it does.', true);
  }
  const estimates = problems.some((p) => !p.rating)
    ? estimateUnratedRatings(problems, problemset.value, contests.value, meta)
    : new Map<string, number>();

  const ability = await readStoredAbility(handle);
  const before = ability ? abilityBefore(ability, run.start) : null;
  const upsolvedAt = new Map<string, number>();
  for (const [c, idx, verdict, t] of log) {
    if (c === contestId && verdict === 'OK' && t > run.start + duration && !upsolvedAt.has(idx)) upsolvedAt.set(idx, t);
  }

  const rows = problems.map((problem): DebriefRow => {
    const mine = run.subs.filter((s) => s.idx === problem.index && s.rel <= duration).sort((a, b) => a.rel - b.rel);
    const accepted = mine.find((s) => s.verdict === 'OK');
    const fails = (accepted ? mine.filter((s) => s.rel < accepted.rel) : mine).filter(
      (s) => s.verdict !== 'COMPILATION_ERROR' && s.verdict !== 'SKIPPED',
    ).length;
    const estimate = estimates.get(problem.key);
    const rating = (problem.rating || estimate) ?? 0;
    const chance = before && rating ? solveProbability(before, rating, run.start) : null;
    return {
      problem,
      estimate,
      accepted,
      tried: mine.length > 0,
      fails,
      chance,
      upsolvedAt: upsolvedAt.get(problem.index) ?? null,
      took: 0,
      expect: null,
    };
  });
  const solvedInOrder = rows
    .flatMap((row) => (row.accepted ? [{ row, rel: row.accepted.rel }] : []))
    .sort((a, b) => a.rel - b.rel);
  let previous = 0;
  for (const { row, rel } of solvedInOrder) {
    row.took = Math.round((rel - previous) / 60);
    previous = rel;
    const rating = row.problem.rating || row.estimate;
    row.expect =
      before?.speed && rating
        ? Math.round(Math.exp(before.speed.a + (before.speed.b * (rating - before.m)) / 100))
        : null;
  }
  const change = run.pt === 'C' ? ratings?.value.find((c) => c.contestId === contestId) : undefined;
  return {
    facts: {
      contestId,
      run,
      rows,
      before,
      duration,
      ratingMove: change ? { from: change.oldRating, to: change.newRating } : null,
    },
    version: [summary, contests, problemset, ratings].map((source) => source?.at ?? 0).join(),
  };
}
