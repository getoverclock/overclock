import type { RatingHistoryPoint } from '@/platforms/codeforces/analytics/skill-model';

import { edgeSentence, estimateRoundTypeEdges, provenEdges, type RoundTypeEdge } from './round-type-edge';
import { voice } from './voice';

const contest = (name: string, residual: number): RatingHistoryPoint => ({
  t: 0,
  cid: 1,
  old: 1500,
  new: 1500 + residual / 4,
  shown: 1500,
  perf: 1500 + residual,
  name,
  rank: 1,
});

describe('estimateRoundTypeEdges', () => {
  const contests = [
    ...[120, 80, 100, 140, 60, 100].map((r) => contest('Educational Codeforces Round 1', r)),
    ...[-100, -60, -140, -80, -120, -100].map((r) => contest('Codeforces Round 1 (Div. 2)', r)),
    ...[0, 50, -50].map((r) => contest('Codeforces Round 1 (Div. 3)', r)),
  ];

  it('ranks round types with 5+ contests, best first', () => {
    const edges = estimateRoundTypeEdges(contests);
    expect(edges.map((edge) => [edge.ty, edge.n, edge.raw])).toEqual([
      ['Educational', 6, 100],
      ['Div. 2', 6, -100],
    ]);
  });

  it('pulls each estimate toward the overall mean', () => {
    const [best, worst] = estimateRoundTypeEdges(contests);
    expect(best?.est).toBeLessThan(100);
    expect(best?.est).toBeGreaterThan(0);
    expect(worst?.est).toBeGreaterThan(-100);
    expect(worst?.sd).toBeGreaterThan(0);
  });
});

describe('the sentence under the chart', () => {
  const edge = (ty: string, latest: string, est: number, sd = 20): RoundTypeEdge => ({
    ty,
    latest,
    n: 8,
    raw: est,
    est,
    sd,
  });
  const DIV_4 = edge('Div. 4', 'Codeforces Round 1 (Div. 4)', 90);
  const DIV_3 = edge('Div. 3', 'Codeforces Round 2 (Div. 3)', 63);
  const EDUCATIONAL = edge('Educational', 'Educational Codeforces Round 3 (Rated for Div. 2)', 15);
  const DIV_2 = edge('Div. 2', 'Codeforces Round 4 (Div. 2)', -78);
  const edges = [DIV_4, DIV_3, EDUCATIONAL, DIV_2];
  const text = (list: RoundTypeEdge[], rating: number, viewingSelf = true): string =>
    edgeSentence(list, rating, voice({ handle: 'someone', viewingSelf }))
      .map((part) => (typeof part === 'string' ? part : part.textContent))
      .join('');

  it('names no round type that is not rated at this rating', () => {
    expect(provenEdges(edges, 1200)).toMatchObject({ best: DIV_4, worst: DIV_2, notRated: [] });
    expect(provenEdges(edges, 1500)).toMatchObject({ best: DIV_3, worst: DIV_2, notRated: [DIV_4] });
    expect(provenEdges(edges, 1900)).toMatchObject({ best: undefined, worst: DIV_2, notRated: [DIV_4, DIV_3] });
    expect(provenEdges(edges, 2400)).toMatchObject({ best: undefined, worst: undefined });
    expect(text(edges, 1500)).toBe(
      'You do better than your rating in Div. 3 rounds (+63), and worse in Div. 2 rounds (-78). Div. 4 rounds are not rated at your level.',
    );
    expect(text(edges, 1900, false)).toBe(
      "someone does worse than someone's rating in Div. 2 rounds (-78). Div. 4 and Div. 3 rounds are not rated at someone's level.",
    );
  });

  it('claims nothing inside the noise', () => {
    expect(text([EDUCATIONAL, edge('Div. 2', 'Codeforces Round 4 (Div. 2)', -12)], 1500)).toBe(
      'No round type is clearly better or worse. The differences are within noise.',
    );
  });

  it('does not call a clear Other noise, and does not recommend it', () => {
    expect(text([edge('Other', 'Some Cup', 69), edge('Div. 1', 'Codeforces Round 5 (Div. 1)', 9)], 3400)).toBe(
      'Only Other stands out, and it mixes many kinds of contests. The other differences are within noise.',
    );
  });

  it('takes a type without a known rule as unknown', () => {
    expect(provenEdges([edge('Other', 'Some Cup', 200), DIV_2], 1500)).toMatchObject({ best: undefined, notRated: [] });
  });
});
