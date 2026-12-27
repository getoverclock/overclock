/**
 * Estimates ratings for problems Codeforces has not rated yet, from how many people solved each problem and its
 * place in the round. The fit uses the last 60 rated rounds of the same type; its backtested error is 70 to 125
 * points (220 for Div. 1).
 */
import type { ContestInfo, ContestInfoById, ProblemsetProblem } from '../api/queries';
import { contestType } from './skill-model';

/** Rounds of the same type the fit learns from. */
const TRAINING_ROUNDS = 60;
const MIN_TRAINING_ROUNDS = 10;
/** Positions after the 8th problem count as the 8th. */
const MAX_POSITION = 7;

/** Weights of `rating = w0 + w1 * logSolveShare + w2 * position`. */
export type RatingWeights = readonly [intercept: number, logSolveShare: number, position: number];

/** One problem of a round as the fit sees it. */
export interface RatingFeatures {
  /** `log((solvedCount + 1) / (most solves in the round + 1))`: 0 for the most solved problem, negative below. */
  readonly logSolveShare: number;
  /** Place in the round by index, from 0, capped at 7. */
  readonly position: number;
  readonly problem: ProblemsetProblem;
}

const byIndex = (a: ProblemsetProblem, b: ProblemsetProblem): number =>
  a.index.localeCompare(b.index, undefined, { numeric: true });

/** Features of every problem of one round, in index order. */
export function ratingFeatures(round: readonly ProblemsetProblem[]): RatingFeatures[] {
  const sorted = round.toSorted(byIndex);
  const top = Math.max(1, ...sorted.map((problem) => problem.solvedCount));
  return sorted.map((problem, i) => ({
    logSolveShare: Math.log((problem.solvedCount + 1) / (top + 1)),
    position: Math.min(i, MAX_POSITION),
    problem,
  }));
}

/** Solves the augmented system `[A | b]` by Gauss-Jordan elimination with partial pivoting. */
export function solveLinearSystem(augmented: readonly (readonly number[])[]): number[] {
  const rows = augmented.map((row) => [...row]);
  const n = rows.length;
  const cell = (row: number, column: number): number => rows[row]?.[column] ?? 0;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(cell(j, i)) > Math.abs(cell(pivot, i))) pivot = j;
    const pivotRow = rows[pivot] ?? [];
    rows[pivot] = rows[i] ?? [];
    rows[i] = pivotRow;
    for (let j = 0; j < n; j++) {
      const row = rows[j];
      if (j === i || !row) continue;
      const factor = cell(j, i) / cell(i, i);
      for (let l = i; l <= n; l++) row[l] = cell(j, l) - factor * cell(i, l);
    }
  }
  return rows.map((row, i) => (row[n] ?? 0) / (row[i] ?? 0));
}

/** Least-squares fit of rating against solve share and position over fully rated rounds. */
export function fitRatingWeights(rounds: readonly (readonly ProblemsetProblem[])[]): RatingWeights {
  const normal = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (const round of rounds) {
    for (const { logSolveShare, position, problem } of ratingFeatures(round)) {
      const v = [1, logSolveShare, position];
      for (let i = 0; i < 3; i++) {
        const row = normal[i] ?? [];
        const vi = v[i] ?? 0;
        for (let j = 0; j < 3; j++) row[j] = (row[j] ?? 0) + vi * (v[j] ?? 0);
        row[3] = (row[3] ?? 0) + vi * problem.rating;
      }
    }
  }
  const [intercept = 0, logSolveShare = 0, position = 0] = solveLinearSystem(normal);
  return [intercept, logSolveShare, position];
}

/** The rating the weights predict, rounded to 50 and kept within 800 to 3500. */
export function predictRating([intercept, logSolveShare, position]: RatingWeights, features: RatingFeatures): number {
  const raw = intercept + logSolveShare * features.logSolveShare + position * features.position;
  return Math.min(3500, Math.max(800, Math.round(raw / 50) * 50));
}

/**
 * Estimates the rating of every unrated problem in `round`, keyed by problem key. Returns an empty map when fewer
 * than 10 earlier rated rounds of the same type exist, or when nobody solved anything in the round yet.
 */
export function estimateUnratedRatings(
  round: readonly ProblemsetProblem[],
  problemset: readonly ProblemsetProblem[],
  contests: ContestInfoById,
  contest: ContestInfo,
): Map<string, number> {
  const estimates = new Map<string, number>();
  const type = contestType(contest[2]);
  const byContest = new Map<number, ProblemsetProblem[]>();
  for (const problem of problemset) {
    if (!contests[problem.contestId]) continue;
    const list = byContest.get(problem.contestId) ?? [];
    list.push(problem);
    byContest.set(problem.contestId, list);
  }
  const startOf = (id: number): number => contests[id]?.[1] ?? 0;
  const training = [...byContest]
    .filter(([id, list]) => {
      const info = contests[id];
      return (
        info !== undefined &&
        info[1] < contest[1] &&
        info[3] === 1 &&
        list.every((problem) => problem.rating) &&
        contestType(info[2]) === type
      );
    })
    .sort((a, b) => startOf(b[0]) - startOf(a[0]))
    .slice(0, TRAINING_ROUNDS);
  if (training.length < MIN_TRAINING_ROUNDS) return estimates;
  const weights = fitRatingWeights(training.map(([, list]) => list));
  if (round.every((problem) => !problem.solvedCount)) return estimates;
  for (const features of ratingFeatures(round)) {
    if (!features.problem.rating) estimates.set(features.problem.key, predictRating(weights, features));
  }
  return estimates;
}
