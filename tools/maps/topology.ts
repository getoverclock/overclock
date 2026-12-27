import type { Frame, Spot } from '../../src/platforms/codeforces/components/place-map/map-view';

/** The part of a TopoJSON file that the maps read. */
export interface Topology {
  readonly arcs: readonly (readonly (readonly [number, number])[])[];
  readonly transform: { readonly scale: readonly [number, number]; readonly translate: readonly [number, number] };
}
export interface Geometry {
  readonly id?: string;
  readonly type: string;
  readonly arcs?: unknown;
}
export type Ring = readonly Spot[];

export const frameOf = (points: readonly Spot[]): Frame =>
  points.reduce<Frame>(
    ([left, top, right, bottom], { x, y }) => [
      Math.min(left, x),
      Math.min(top, y),
      Math.max(right, x),
      Math.max(bottom, y),
    ],
    [Infinity, Infinity, -Infinity, -Infinity],
  );

export const areaOf = (ring: Ring): number =>
  Math.abs(
    ring.reduce((sum, { x, y }, at) => {
      const next = ring[(at + 1) % ring.length] ?? { x, y };
      return sum + x * next.y - next.x * y;
    }, 0) / 2,
  );

/** A ring that crosses the date line goes on past 180 degrees, in place of a jump around the world. */
function withoutJump(ring: Ring): Spot[] {
  let turn = 0;
  return ring.map(({ x, y }, at) => {
    const before = ring[at - 1];
    if (before) turn -= Math.round((x - before.x) / 360) * 360;
    return { x: x + turn, y };
  });
}

/**
 * Reads the polygons of a geometry in degrees, longitude as `x`. Each arc is a list of steps in whole numbers, and `~i`
 * means arc `i` from its end to its start.
 */
export function polygonReader({ arcs, transform }: Topology): (geometry: Geometry) => Ring[][] {
  const { scale, translate } = transform;
  const lines = arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([right, down]): Spot => {
      x += right;
      y += down;
      return { x: x * scale[0] + translate[0], y: y * scale[1] + translate[1] };
    });
  });
  const line = (at: number): Spot[] => (at < 0 ? [...(lines[~at] ?? [])].reverse() : (lines[at] ?? []));
  const ring = (list: readonly number[]): Spot[] =>
    withoutJump(list.flatMap((at, index) => (index === 0 ? line(at) : line(at).slice(1))));
  return ({ type, arcs: lists }) => {
    const polygons = (type === 'Polygon' ? [lists] : type === 'MultiPolygon' ? lists : []) as number[][][];
    return polygons.map((polygon) => polygon.map(ring));
  };
}

/** Cuts a ring at the edges of a window (Sutherland and Hodgman). */
export function clip(ring: Ring, [left, top, right, bottom]: Frame): Ring {
  const [x0, y0, x1, y1] = frameOf(ring);
  if (x1 < left || x0 > right || y1 < top || y0 > bottom) return [];
  const atX =
    (x: number) =>
    (a: Spot, b: Spot): Spot => ({ x, y: a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) });
  const atY =
    (y: number) =>
    (a: Spot, b: Spot): Spot => ({ x: a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y), y });
  const edges = [
    { isInside: ({ x }: Spot) => x >= left, cut: atX(left) },
    { isInside: ({ x }: Spot) => x <= right, cut: atX(right) },
    { isInside: ({ y }: Spot) => y >= top, cut: atY(top) },
    { isInside: ({ y }: Spot) => y <= bottom, cut: atY(bottom) },
  ];
  let kept = ring;
  for (const { isInside, cut } of edges) {
    let before = kept.at(-1);
    const next: Spot[] = [];
    for (const point of kept) {
      if (before && isInside(point) !== isInside(before)) next.push(cut(before, point));
      if (isInside(point)) next.push(point);
      before = point;
    }
    kept = next;
  }
  return kept;
}

/** Leaves out every point closer than `tolerance` to the line between the points that stay (Douglas and Peucker). */
export function simplify(ring: Ring, tolerance: number): Ring {
  const start = ring[0];
  if (!start || ring.length < 5) return ring;
  const distances = ring.map(({ x, y }) => Math.hypot(x - start.x, y - start.y));
  const farthest = distances.indexOf(Math.max(...distances));
  const last = ring.length - 1;
  const kept = new Set([0, farthest, last]);
  const parts: [number, number][] = [
    [0, farthest],
    [farthest, last],
  ];
  for (let part = parts.pop(); part; part = parts.pop()) {
    const [from, to] = part;
    const a = ring[from];
    const b = ring[to];
    if (!a || !b) continue;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    let worst = tolerance;
    let at = -1;
    for (let index = from + 1; index < to; index++) {
      const { x, y } = ring[index] ?? a;
      const away =
        length < 1e-6
          ? Math.hypot(x - a.x, y - a.y)
          : Math.abs((b.x - a.x) * (a.y - y) - (a.x - x) * (b.y - a.y)) / length;
      if (away <= worst) continue;
      worst = away;
      at = index;
    }
    if (at < 0) continue;
    kept.add(at);
    parts.push([from, at], [at, to]);
  }
  return ring.filter((_, at) => kept.has(at));
}

/** Closed outlines in whole numbers, each with one start and relative steps. */
export function pathOf(rings: readonly Ring[]): string {
  return rings
    .map((ring) => {
      const points = ring.map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }));
      const steps = points.flatMap((point, at) => {
        const before = points[at - 1];
        if (!before || (before.x === point.x && before.y === point.y)) return [];
        return [`${point.x - before.x} ${point.y - before.y}`];
      });
      const [start] = points;
      return start && steps.length > 1 ? `M${start.x} ${start.y}l${steps.join(' ')}z` : '';
    })
    .join('')
    .replaceAll(' -', '-');
}
