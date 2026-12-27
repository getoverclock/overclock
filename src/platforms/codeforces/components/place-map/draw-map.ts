import { svg } from '@/core/dom/create-element';

import { type MapDot, MARK_RADIUS } from './map-dots';
import type { MapLabel } from './map-labels';
import type { MapView, Spot } from './map-view';

const rounded = (value: number): string => String(Math.round(value * 10) / 10);

/** Many dots of one size as one path: lines of no length with round ends. */
const dotPath = (dots: readonly Spot[], width: number, name: string): SVGPathElement =>
  svg('path', {
    class: name,
    'stroke-width': rounded(width),
    d: dots.map(({ x, y }) => `M${rounded(x)} ${rounded(y)}h0`).join(''),
  });

/** The gap keeps two dots apart where they meet. */
const GAP = 1;

function dotGroups(dots: readonly MapDot[], name: string): SVGPathElement[] {
  const bySize = Map.groupBy(dots, ({ radius }) => radius);
  // The largest first, so a small city beside a large one stays in view.
  return [...bySize]
    .sort(([a], [b]) => b - a)
    .flatMap(([radius, group]) => [
      dotPath(group, (radius + GAP) * 2, 'oc-map-gap'),
      dotPath(group, radius * 2, `oc-map-dot ${name}`),
    ]);
}

export interface MapMarks {
  /** The city that has the ring. */
  readonly marked: string | null;
  /** The cities whose colleges are open in the list. */
  readonly lit: ReadonlySet<string>;
  /** Only the marked city counts, as on its own page. */
  readonly isQuiet: boolean;
}

export function drawDots(dots: readonly MapDot[], { marked, lit, isQuiet }: MapMarks): SVGElement[] {
  const chosen = dots.find(({ name }) => name === marked);
  const isLit = ({ name, covered }: MapDot): boolean => lit.has(name) || covered.some((other) => lit.has(other));
  const others = dots.filter((dot) => dot !== chosen);
  const isAnyLit = dots.some(isLit);
  return [
    ...dotGroups(
      others.filter((dot) => !isLit(dot)),
      isQuiet ? 'oc-map-dot--quiet' : isAnyLit ? 'oc-map-dot--dim' : '',
    ),
    ...dotGroups(others.filter(isLit), 'oc-map-dot--lit'),
    ...(chosen
      ? [
          dotPath([chosen], (MARK_RADIUS + 2) * 2, 'oc-map-gap'),
          svg('circle', { class: 'oc-map-mark', cx: rounded(chosen.x), cy: rounded(chosen.y), r: MARK_RADIUS }),
        ]
      : []),
  ];
}

/** `isOnLand` picks the halo of a label: the colour of the ground it stands on. */
export function drawLabels(
  labels: readonly MapLabel[],
  marked: string | null,
  isOnLand: (spot: Spot) => boolean,
): SVGElement[] {
  return labels.flatMap(({ text, x, y, anchor, box, line }) => {
    const middle = { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 };
    const names = ['oc-map-label', text === marked && 'oc-map-label--marked', isOnLand(middle) && 'oc-map-label--land'];
    const written = svg(
      'text',
      { class: names.filter(Boolean).join(' '), x: rounded(x), y: rounded(y), 'text-anchor': anchor },
      text,
    );
    if (!line) return [written];
    const steps = line.map((spot) => `${rounded(spot.x)} ${rounded(spot.y)}`);
    return [svg('path', { class: 'oc-map-line', d: `M${steps.join('L')}` }), written];
  });
}

export const drawLand = (land: string, { scale, x, y }: MapView): SVGPathElement =>
  svg('path', {
    class: 'oc-map-land',
    transform: `translate(${rounded(x)} ${rounded(y)}) scale(${scale.toFixed(4)})`,
    d: land,
  });
