import type { MapDot } from './map-dots';
import type { Frame, MapSize, Spot } from './map-view';

export interface MapLabel {
  readonly dot: MapDot;
  readonly text: string;
  readonly x: number;
  /** The base line of the text. */
  readonly y: number;
  readonly anchor: 'start' | 'middle' | 'end';
  readonly box: Frame;
  /** A thin line from the dot, when the label had to move away from it. */
  readonly line: readonly [Spot, Spot] | null;
}

export const OWN_GAP = 6;
export const OTHER_GAP = 2;
const EDGE_GAP = 7;
/** The ring around the marked city. */
export const RING_RADIUS = 9;
/** A label with a line stands at most this far from its dot. */
const FARTHEST = 220;
const NEAR_LINE = 48;
/** So many of the largest cities always have a name: a reader looks for them first. */
const ALWAYS_NAMED = 2;
/** The next ones move away too, but only a little. */
const NAMED_NEARBY = 4;
const ABOVE_BASE = 9;
const BELOW_BASE = 3;

/**
 * About the width of a text at 11 px: the page has the text only after it is drawn, and measuring it would cost a
 * layout. It is rather too wide, so that a label in another font of the user keeps its room.
 */
export function labelWidth(text: string): number {
  let width = 0;
  for (const letter of text.normalize('NFD').replace(/\p{M}/gu, '')) {
    if (/[ijl.,' ]/u.test(letter)) width += 3.1;
    else if (/[frt-]/u.test(letter)) width += 4.4;
    else if (/[mwMW]/u.test(letter)) width += 9.8;
    else if (/[A-Z]/u.test(letter)) width += 7.8;
    else width += 6.6;
  }
  return width;
}

/** The space from a point to a box; 0 inside it. */
export const spaceTo = ([left, top, right, bottom]: Frame, { x, y }: Spot): number =>
  Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));

const isClose = (a: Frame, b: Frame): boolean =>
  a[0] - 3 < b[2] && a[2] + 3 > b[0] && a[1] - 2 < b[3] && a[3] + 2 > b[1];

/** The twelve sides of a dot at which a label may stand, the best first. */
function sidesOf({ x, y }: Spot, reach: number): Pick<MapLabel, 'x' | 'y' | 'anchor'>[] {
  const slant = reach * 0.71;
  const above = y - reach - BELOW_BASE;
  const below = y + reach + ABOVE_BASE;
  return [
    { x: x + reach, y: y + 3.5, anchor: 'start' },
    { x: x - reach, y: y + 3.5, anchor: 'end' },
    { x, y: above, anchor: 'middle' },
    { x, y: below, anchor: 'middle' },
    { x: x + slant, y: y - slant - BELOW_BASE, anchor: 'start' },
    { x: x + slant, y: y + slant + ABOVE_BASE, anchor: 'start' },
    { x: x - slant, y: y - slant - BELOW_BASE, anchor: 'end' },
    { x: x - slant, y: y + slant + ABOVE_BASE, anchor: 'end' },
    { x: x - 3, y: above, anchor: 'start' },
    { x: x - 3, y: below, anchor: 'start' },
    { x: x + 3, y: above, anchor: 'end' },
    { x: x + 3, y: below, anchor: 'end' },
  ];
}

/** The line from the edge of a dot to the nearest side of its label. */
function lineTo(dot: Spot, edge: number, [left, top, right, bottom]: Frame): readonly [Spot, Spot] {
  const isOver = dot.x >= left && dot.x <= right;
  const end = {
    x: Math.max(left - 4, Math.min(dot.x, right + 4)),
    y: isOver ? (dot.y < top ? top - 2 : bottom + 2) : Math.max(top - 2, Math.min((top + bottom) / 2, bottom + 2)),
  };
  const start = Math.min(1, edge / Math.hypot(end.x - dot.x, end.y - dot.y));
  return [{ x: dot.x + (end.x - dot.x) * start, y: dot.y + (end.y - dot.y) * start }, end];
}

const spotsOn = ([from, to]: readonly [Spot, Spot]): Spot[] =>
  Array.from({ length: 21 }, (_, at) => ({
    x: from.x + ((to.x - from.x) * at) / 20,
    y: from.y + ((to.y - from.y) * at) / 20,
  }));

/**
 * The labels of a map, the largest cities first and at most `most` of them, so a smaller city gives way. A label keeps
 * 6 px from its own dot and 2 px from every other dot, touches no other label and stays inside the map. One without a
 * free side is left out: the city keeps its dot and its row in the list. The city `marked` and the two largest always
 * have one: it moves away, and a thin line leads to it.
 */
export function placeLabels(
  dots: readonly MapDot[],
  { width, height }: MapSize,
  most: number,
  marked: string | null = null,
): MapLabel[] {
  const labels: MapLabel[] = [];
  const onLines: Spot[] = [];
  const first = marked === null ? undefined : dots.find(({ name }) => name === marked);
  const edgeOf = (dot: MapDot): number => (dot === first ? RING_RADIUS : dot.radius);

  const isLineFree = (dot: MapDot, spots: readonly Spot[], mayCross: boolean): boolean =>
    spots.every(
      (spot) =>
        labels.every(({ box }) => spaceTo(box, spot) >= 3) &&
        (mayCross ||
          (onLines.every((other) => Math.hypot(other.x - spot.x, other.y - spot.y) >= 4) &&
            dots.every((other) => other === dot || Math.hypot(other.x - spot.x, other.y - spot.y) > edgeOf(other)))),
    );

  const labelAt = (dot: MapDot, reach: number, line: 'none' | 'clear' | 'any'): MapLabel | null => {
    const wide = labelWidth(dot.name) * (dot === first ? 1.06 : 1);
    for (const side of sidesOf(dot, reach)) {
      const left = side.x - { start: 0, middle: wide / 2, end: wide }[side.anchor];
      const box: Frame = [left, side.y - ABOVE_BASE, left + wide, side.y + BELOW_BASE];
      if (box[0] < EDGE_GAP || box[2] > width - EDGE_GAP || box[1] < EDGE_GAP || box[3] > height - EDGE_GAP) continue;
      if (labels.some((label) => isClose(box, label.box)) || onLines.some((spot) => spaceTo(box, spot) < 3)) continue;
      const own = spaceTo(box, dot) - dot.radius;
      const isTaken = dots.some((other) => {
        if (other === dot) return false;
        // A label nearer to another dot of about its size would read as the name of that one.
        const isRival = other.radius >= dot.radius * 0.8 && dot !== first && line === 'none';
        return spaceTo(box, other) < edgeOf(other) + (isRival ? Math.max(OTHER_GAP, own + 2) : OTHER_GAP) + 0.3;
      });
      if (isTaken) continue;
      const label = { dot, text: dot.name, ...side, box };
      if (line === 'none') return { ...label, line: null };
      const drawn = lineTo(dot, edgeOf(dot) + 1, box);
      if (isLineFree(dot, spotsOn(drawn), line === 'any')) return { ...label, line: drawn };
    }
    return null;
  };

  /** Beside the dot, or farther away with a line, which crosses a dot or a line only when nothing else is free. */
  const place = (dot: MapDot, gap: number, farthest: number): void => {
    let label = labelAt(dot, edgeOf(dot) + gap, 'none');
    for (const line of farthest === FARTHEST ? (['clear', 'any'] as const) : (['clear'] as const))
      for (let reach = edgeOf(dot) + gap + 5; !label && reach < farthest; reach += 3) label = labelAt(dot, reach, line);
    if (!label) return;
    labels.push(label);
    if (label.line) onLines.push(...spotsOn(label.line));
  };

  if (first) place(first, 4, FARTHEST);
  // Only the largest cities are tried: a label of a small one in an empty corner would say that it matters more.
  for (const [rank, dot] of dots
    .filter((other) => other !== first)
    .slice(0, most + 4)
    .entries()) {
    if (labels.length >= most) break;
    if (labels.some(({ text }) => text === dot.name)) continue;
    place(dot, OWN_GAP, rank < ALWAYS_NAMED ? FARTHEST : rank < NAMED_NEARBY ? NEAR_LINE : 0);
  }
  return labels;
}
