import { el, svg } from '@/core/dom/create-element';
import { mean, standardDeviation } from '@/core/math/statistics';
import { contestType, prepareModel, type RatingHistoryPoint } from '@/platforms/codeforces/analytics/skill-model';
import { isRatedFor } from '@/platforms/codeforces/contest-name';

import { axisTicks, emptyState, insight, linearScale, needData, note } from './chart-kit';
import type { LabModel } from './lab-model';
import { type Voice, voice } from './voice';

/** Prior spread of the true edge of a round type, in rating points. */
const EDGE_PRIOR_SD = 80;

/** Performance minus rating for one round type: raw mean and the estimate shrunk toward the overall mean. */
export interface RoundTypeEdge {
  readonly ty: string;
  /** Full name of the latest contest of the type, which tells who such a round is rated for. */
  readonly latest: string;
  readonly n: number;
  readonly raw: number;
  readonly est: number;
  readonly sd: number;
}

/** Empirical Bayes edge of each round type with 5+ contests, best first. */
export function estimateRoundTypeEdges(contests: readonly RatingHistoryPoint[]): RoundTypeEdge[] {
  const results = contests.map((x) => ({ ty: contestType(x.name), res: x.perf - x.old }));
  const overall = mean(results.map((x) => x.res));
  const spread = standardDeviation(results.map((x) => x.res));
  const byType = new Map<string, number[]>();
  for (const result of results) {
    const list = byType.get(result.ty);
    if (list) list.push(result.res);
    else byType.set(result.ty, [result.res]);
  }
  const edges: RoundTypeEdge[] = [];
  for (const [ty, values] of byType) {
    const n = values.length;
    if (n < 5) continue;
    const raw = mean(values);
    const weight = n / (n + (spread * spread) / (EDGE_PRIOR_SD * EDGE_PRIOR_SD));
    edges.push({
      ty,
      latest: contests.findLast((x) => contestType(x.name) === ty)?.name ?? '',
      n,
      raw,
      est: overall + weight * (raw - overall),
      sd: 1 / Math.sqrt(n / (spread * spread) + 1 / (EDGE_PRIOR_SD * EDGE_PRIOR_SD)),
    });
  }
  return edges.sort((a, b) => b.est - a.est);
}

/** True when the edge is larger than its error; the chart draws the others grey, as noise. */
const isClear = ({ est, sd }: RoundTypeEdge): boolean => Math.abs(est) > sd;

/**
 * What the chart proves for somebody with `rating`: the best and the worst round type that are rated for them, and the
 * clear types that are not. A type that no rule is known for ("Other") is in none of them.
 */
export function provenEdges(
  edges: readonly RoundTypeEdge[],
  rating: number,
): { best?: RoundTypeEdge; worst?: RoundTypeEdge; notRated: RoundTypeEdge[] } {
  const clear = edges.filter((edge) => isClear(edge) && edge.ty !== 'Other');
  const rated = clear.filter((edge) => isRatedFor(edge.latest, rating));
  return {
    best: rated.find((edge) => edge.est > 0),
    worst: rated.findLast((edge) => edge.est < 0),
    notRated: clear.filter((edge) => !rated.includes(edge)),
  };
}

const signed = (value: number): string => `${value >= 0 ? '+' : ''}${Math.round(value)}`;

/** The sentence under the chart. It names a type only when the chart draws it in colour and it is rated for them. */
export function edgeSentence(edges: readonly RoundTypeEdge[], rating: number, v: Voice): (string | HTMLElement)[] {
  const { best, worst, notRated } = provenEdges(edges, rating);
  const names = notRated.map(({ ty }) => ty).join(' and ');
  const rest = names ? ` ${names} rounds are not rated at ${v.your} level.` : '';
  if (!best && !worst) {
    if (!names && edges.some(isClear)) {
      return ['Only Other stands out, and it mixes many kinds of contests. The other differences are within noise.'];
    }
    return names
      ? [`No round type that is rated at ${v.your} level is clearly better or worse.${rest}`]
      : ['No round type is clearly better or worse. The differences are within noise.'];
  }
  const worse = worst ? `worse in ${worst.ty} rounds (${signed(worst.est)})` : '';
  const strong = best
    ? `${v.You} ${v.do} better than ${v.your} rating in ${best.ty} rounds (${signed(best.est)})`
    : `${v.You} ${v.do} worse than ${v.your} rating in ${worst?.ty ?? ''} rounds (${signed(worst?.est ?? 0)})`;
  return [el('strong', {}, strong), `${best && worse ? `, and ${worse}` : ''}.${rest}`];
}

export const roundTypeEdgeModel: LabModel = {
  title: 'Performance by round type',
  loadedHeight: 280,
  render(context) {
    const W = context.chartWidth;
    const model = prepareModel(context);
    if (!model) return [needData()];
    const counted = model.hist.slice(6);
    if (counted.length < 15) return [emptyState('Needs at least 15 rated contests.')];
    const edges = estimateRoundTypeEdges(counted);
    if (edges.length < 2) return [emptyState('Needs at least 5 contests in two round types.')];
    const lo = Math.min(-150, ...edges.map((o) => Math.min(o.raw, o.est - o.sd))) - 20;
    const hi = Math.max(150, ...edges.map((o) => Math.max(o.raw, o.est + o.sd))) + 20;
    // On a phone the side columns only take what their text needs, so the axis labels keep apart.
    const [L, R] = W < 460 ? [112, 46] : [150, 70];
    // Up to five types get full rows; more share the same height, so the section never grows with them.
    const RH = Math.min(34, 170 / edges.length),
      H = edges.length * RH + 30;
    const x = linearScale(lo, hi, L, W - R);
    const chart = svg(
      'svg',
      {
        viewBox: `0 0 ${W} ${H}`,
        class: 'oc-chart',
        role: 'img',
        'aria-label': 'Performance minus rating by round type',
      },
      [
        svg('line', { x1: x(0), x2: x(0), y1: 4, y2: H - 22, class: 'oc-zero-line' }),
        ...axisTicks(lo, hi, 6).map((t) =>
          svg('text', { x: x(t), y: H - 6, 'text-anchor': 'middle' }, t ? `${t > 0 ? '+' : ''}${t}` : 'rating'),
        ),
        ...edges.map((o, i) => {
          const cy = 1 + (i + 0.5) * RH;
          const color = !isClear(o) ? 'var(--site-text-3)' : o.est >= 0 ? 'var(--site-ok)' : 'var(--site-bad)';
          return svg('g', {}, [
            svg('text', { x: L - 12, y: cy + 4, class: 'oc-forest-label', 'text-anchor': 'end' }, `${o.ty} · ${o.n}`),
            svg('line', {
              x1: x(o.est - o.sd),
              x2: x(o.est + o.sd),
              y1: cy,
              y2: cy,
              stroke: color,
              'stroke-width': 4,
              'stroke-linecap': 'round',
              opacity: 0.3,
            }),
            svg('circle', { cx: x(o.raw), cy, r: 4, fill: 'none', stroke: color, 'stroke-width': 1.5 }),
            svg('circle', { cx: x(o.est), cy, r: 5.5, fill: color }),
            svg('text', { x: W - R + 10, y: cy + 4, class: 'oc-forest-v', fill: color }, signed(o.est)),
          ]);
        }),
      ],
    );
    return [
      chart,
      insight(...edgeSentence(edges, model.hist.at(-1)?.shown ?? 0, voice(context))),
      note(
        'Solid dot: estimate pulled toward your overall average in proportion to the evidence. Hollow dot: raw mean. Bar: ± 1 sd. Gray means within noise. The first 6 contests are skipped because new accounts get display offsets.',
      ),
    ];
  },
};
