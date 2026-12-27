import type { ContestInfo, ProblemsetProblem } from '../api/queries';
import {
  estimateUnratedRatings,
  fitRatingWeights,
  predictRating,
  ratingFeatures,
  type RatingWeights,
  solveLinearSystem,
} from './rating-estimate';

const TRUE_WEIGHTS: RatingWeights = [1000, -400, 150];
const INDICES = ['A', 'B', 'C', 'D', 'E', 'F'];

function problem(contestId: number, index: string, solvedCount: number, rating: number): ProblemsetProblem {
  return { key: `${contestId}${index}`, contestId, index, name: `${contestId}${index}`, rating, tags: [], solvedCount };
}

/** A round whose ratings follow TRUE_WEIGHTS exactly. Solve counts vary per round so the features are not collinear. */
function syntheticRound(contestId: number): ProblemsetProblem[] {
  const top = 10_000 + 500 * (contestId % 7);
  const counts = INDICES.map((_, i) => (i === 0 ? top : Math.round(top / (2 + i * (1 + (contestId % 3))))));
  return INDICES.map((index, i) => {
    const solvedCount = counts[i] ?? 0;
    const x = Math.log((solvedCount + 1) / (top + 1));
    return problem(contestId, index, solvedCount, TRUE_WEIGHTS[0] + TRUE_WEIGHTS[1] * x + TRUE_WEIGHTS[2] * i);
  });
}

describe('rating estimate', () => {
  it('solves a linear system with pivoting', () => {
    const solution = solveLinearSystem([
      [0, 2, 1, 7],
      [1, 1, 1, 6],
      [2, 1, 3, 13],
    ]);
    expect(solution[0]).toBeCloseTo(1, 10);
    expect(solution[1]).toBeCloseTo(2, 10);
    expect(solution[2]).toBeCloseTo(3, 10);
  });

  it('orders features by index with numeric sub-indices and caps the position at 7', () => {
    const round = ['B', 'A', 'C1', 'C2', 'D', 'E', 'F', 'G', 'H', 'I'].map((index, i) => problem(1, index, 100 - i, 0));
    const features = ratingFeatures(round);
    expect(features.map((f) => f.problem.index)).toEqual(['A', 'B', 'C1', 'C2', 'D', 'E', 'F', 'G', 'H', 'I']);
    expect(features.map((f) => f.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 7, 7]);
    expect(features[1]?.logSolveShare).toBe(0);
  });

  it('recovers known weights from rounds rated by them', () => {
    const rounds = Array.from({ length: 12 }, (_, i) => syntheticRound(1000 + i));
    const [intercept, logSolveShare, position] = fitRatingWeights(rounds);
    expect(intercept).toBeCloseTo(TRUE_WEIGHTS[0], 6);
    expect(logSolveShare).toBeCloseTo(TRUE_WEIGHTS[1], 6);
    expect(position).toBeCloseTo(TRUE_WEIGHTS[2], 6);
  });

  it('rounds predictions to 50 and clamps them to 800 to 3500', () => {
    const features = (logSolveShare: number, position: number) => ({
      logSolveShare,
      position,
      problem: problem(1, 'A', 0, 0),
    });
    expect(predictRating(TRUE_WEIGHTS, features(0, 1))).toBe(1150);
    expect(predictRating(TRUE_WEIGHTS, features(-0.06, 1))).toBe(1150);
    expect(predictRating(TRUE_WEIGHTS, features(-0.07, 1))).toBe(1200);
    expect(predictRating(TRUE_WEIGHTS, features(1, 0))).toBe(800);
    expect(predictRating(TRUE_WEIGHTS, features(-10, 7))).toBe(3500);
  });

  describe('estimateUnratedRatings', () => {
    const NAME = 'Codeforces Round (Div. 2)';
    const NEW_ROUND = 2000;

    function setup(trainingRounds: number) {
      const contests: Record<number, ContestInfo> = {};
      const problemset: ProblemsetProblem[] = [];
      for (let i = 0; i < trainingRounds; i++) {
        const id = 1000 + i;
        contests[id] = [7200, 1_000_000 + i * 1000, NAME, 1];
        problemset.push(...syntheticRound(id));
      }
      contests[1500] = [7200, 1_500_000, 'Educational Codeforces Round', 1];
      problemset.push(...syntheticRound(1500).map((p) => ({ ...p, rating: 3500 })));
      const meta: ContestInfo = [7200, 2_000_000, NAME, 1];
      contests[NEW_ROUND] = meta;
      const round = syntheticRound(NEW_ROUND).map((p, i) => (i >= 4 ? { ...p, rating: 0 } : p));
      problemset.push(...round);
      return { contests, problemset, meta, round };
    }

    it('estimates only the unrated problems from same-type rounds', () => {
      const { contests, problemset, meta, round } = setup(12);
      const estimates = estimateUnratedRatings(round, problemset, contests, meta);
      const expected = syntheticRound(NEW_ROUND)
        .slice(4)
        .map((p) => [p.key, Math.round(p.rating / 50) * 50]);
      expect([...estimates]).toEqual(expected);
    });

    it('needs at least 10 earlier rounds of the same type', () => {
      const { contests, problemset, meta, round } = setup(9);
      expect(estimateUnratedRatings(round, problemset, contests, meta).size).toBe(0);
    });

    it('waits until someone solved a problem of the round', () => {
      const { contests, problemset, meta, round } = setup(12);
      const unsolved = round.map((p) => ({ ...p, solvedCount: 0 }));
      expect(estimateUnratedRatings(unsolved, problemset, contests, meta).size).toBe(0);
    });
  });
});
