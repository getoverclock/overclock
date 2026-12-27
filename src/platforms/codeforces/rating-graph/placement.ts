/** A place in the graph, in pixels of its SVG. */
export interface Dot {
  readonly x: number;
  readonly y: number;
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** What a label must keep clear of: the plot's edge, the rating line and the labels that already have their place. */
export interface Room {
  readonly area: Box;
  readonly line: readonly Dot[];
  readonly taken: readonly Box[];
}

const grown = ({ left, top, width, height }: Box, by: number): Box => ({
  left: left - by,
  top: top - by,
  width: width + 2 * by,
  height: height + 2 * by,
});

export const boxesMeet = (a: Box, b: Box): boolean =>
  a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

const isInside = (box: Box, area: Box): boolean =>
  box.left >= area.left &&
  box.top >= area.top &&
  box.left + box.width <= area.left + area.width &&
  box.top + box.height <= area.top + area.height;

/** Whether the segment from `a` to `b` touches the box: it is clipped at each of the four edges in turn. */
export function segmentMeetsBox(a: Dot, b: Dot, box: Box): boolean {
  let enter = 0;
  let leave = 1;
  const clip = (from: number, to: number, low: number, high: number): boolean => {
    const run = to - from;
    if (run === 0) return from >= low && from <= high;
    const first = (low - from) / run;
    const second = (high - from) / run;
    enter = Math.max(enter, Math.min(first, second));
    leave = Math.min(leave, Math.max(first, second));
    return enter <= leave;
  };
  return clip(a.x, b.x, box.left, box.left + box.width) && clip(a.y, b.y, box.top, box.top + box.height);
}

export function boxMeetsCircle(box: Box, centre: Dot, radius: number): boolean {
  const x = Math.min(Math.max(centre.x, box.left), box.left + box.width);
  const y = Math.min(Math.max(centre.y, box.top), box.top + box.height);
  return Math.hypot(centre.x - x, centre.y - y) < radius;
}

const LINE_GAP = 2;

/** Whether the part of the line that ends at `line[i]` runs through the box. */
function crossesAt(box: Box, line: readonly Dot[], i: number): boolean {
  const dot = line[i];
  if (!dot) return false;
  const from = line[i - 1] ?? dot;
  // The line runs from left to right, so most of its parts are beside the box.
  return dot.x >= box.left && from.x <= box.left + box.width && segmentMeetsBox(from, dot, box);
}

/** How many parts of the rating line run through the box. */
export function lineCrossings(box: Box, line: readonly Dot[]): number {
  const around = grown(box, LINE_GAP);
  return line.reduce((sum, _, i) => sum + (crossesAt(around, line, i) ? 1 : 0), 0);
}

const isClearOfLine = (box: Box, line: readonly Dot[]): boolean => {
  const around = grown(box, LINE_GAP);
  return !line.some((_, i) => crossesAt(around, line, i));
};

export function isFree(box: Box, room: Room): boolean {
  return (
    isInside(box, room.area) &&
    !room.taken.some((other) => boxesMeet(grown(other, 3), box)) &&
    isClearOfLine(box, room.line)
  );
}

const firstFree = (spots: readonly Box[], room: Room): Box | null => spots.find((spot) => isFree(spot, room)) ?? null;

/** Distances from the point at which a pill is tried; the far ones serve a peak inside a dense stretch of the line. */
const REACHES = [0, 8, 18, 30, 44, 60, 80, 105, 135, 170];

/**
 * The place of the highest rating's pill: above the point, else beside it, else below it, else the same places farther
 * out. Without a free place it takes the one the line crosses least. It never covers the point.
 */
export function placePeakPill(peak: Dot, radius: number, width: number, height: number, room: Room): Box {
  const { area } = room;
  const clampedLeft = (left: number): number =>
    Math.min(Math.max(left, area.left + 2), area.left + area.width - width - 2);
  const centred = clampedLeft(peak.x - width / 2);
  const spots = REACHES.flatMap((reach): Box[] => {
    const gap = radius + 5 + reach;
    const above = peak.y - gap - height;
    const below = peak.y + gap;
    const right = peak.x + gap;
    const left = peak.x - gap - width;
    const middle = peak.y - height / 2;
    return [
      [centred, above],
      [right, middle],
      [left, middle],
      [right, above],
      [left, above],
      [centred, below],
      [right, below],
      [left, below],
    ].map(([x = 0, y = 0]) => ({ left: x, top: y, width, height }));
  });
  const free = firstFree(spots, room);
  if (free) return free;
  const inside = spots.filter((spot) => isInside(spot, area) && !boxMeetsCircle(spot, peak, radius + 2));
  const crossings = inside.map((spot) => lineCrossings(spot, room.line));
  return inside[crossings.indexOf(Math.min(...crossings))] ?? { left: centred, top: area.top, width, height };
}

export type Side = 'right' | 'left' | 'below' | 'above';

export interface CardRoom {
  /** The plot, and the whole graph with its axes for the rare point whose card has no place in the plot. */
  readonly area: Box;
  readonly graph: Box;
  readonly line: readonly Dot[];
  /** The part of the line around the point, which the card must cover neither the points nor the line of. */
  readonly near: readonly Dot[];
  readonly marks: readonly Box[];
}

/**
 * The place of the small card on a phone: over or under its point, on the side with more room, always inside the plot.
 * It may cover the contests around the point, because no place beside them is left at this width.
 */
export function placeSmallCard(
  point: Dot,
  { width, height }: { width: number; height: number },
  area: Box,
): { box: Box; side: Side } {
  const over = point.y - area.top;
  const under = area.top + area.height - point.y;
  const side = over > under ? 'above' : 'below';
  const gap = Math.max(over, under) - height >= 16 ? 16 : 8;
  const left = Math.min(Math.max(point.x - width / 2, area.left), area.left + area.width - width);
  const top = side === 'above' ? point.y - gap - height : point.y + gap;
  return { box: { left, top, width, height }, side };
}

const CARD_GAPS = [16, 40, 72, 110, 176];
const CARD_SLIDES = [0, -0.25, 0.25, -0.5, 0.5, -0.8, 0.8];
/** Radius of a hovered point with its edge. */
const POINT_ROOM = 8;
/** One covered neighbour is worse than any length of hidden line. */
const COVERED = 10_000;

/**
 * The place of the hover card beside its point: the first of the four sides, nearest first, where it covers no part of
 * the line. Where the line is everywhere, the place that hides least of it. `last` keeps the card on its side while
 * the pointer moves along the line.
 */
export function placeCard(
  point: Dot,
  { width, height }: { width: number; height: number },
  { area, graph, line, near, marks }: CardRoom,
  last: Side | null,
): { box: Box; side: Side } {
  const sides: Side[] =
    point.x < area.left + area.width / 2 ? ['right', 'left', 'below', 'above'] : ['left', 'right', 'below', 'above'];
  const within = (value: number, start: number, room: number, size: number): number =>
    Math.min(Math.max(value, start), start + room - size);
  const least: { box: Box; side: Side; cost: number } = {
    box: { left: area.left, top: area.top, width, height },
    side: 'below',
    cost: Infinity,
  };
  const tries = [
    ...(last ? [{ frame: area, gaps: CARD_GAPS.slice(0, 3), order: [last] }] : []),
    { frame: area, gaps: CARD_GAPS, order: sides },
    { frame: graph, gaps: CARD_GAPS, order: sides },
  ];
  for (const { frame, gaps, order } of tries) {
    if (frame === graph && least.cost < COVERED) break;
    for (const gap of gaps) {
      for (const slide of CARD_SLIDES) {
        for (const at of order) {
          const beside = at === 'right' || at === 'left';
          const left = beside
            ? at === 'right'
              ? point.x + gap
              : point.x - gap - width
            : within(point.x - width / 2 + slide * width, frame.left, frame.width, width);
          const top = beside
            ? within(point.y - height / 2 + slide * height, frame.top, frame.height, height)
            : at === 'below'
              ? point.y + gap
              : point.y - gap - height;
          const box: Box = { left, top, width, height };
          if (!isInside(box, frame)) continue;
          const covered =
            near.filter((dot) => boxMeetsCircle(box, dot, POINT_ROOM)).length +
            lineCrossings(box, near) +
            marks.filter((mark) => boxesMeet(grown(mark, 4), box)).length;
          if (covered * COVERED >= least.cost) continue;
          const cost = covered * COVERED + lineCrossings(box, line);
          if (cost === 0) return { box, side: at };
          if (cost < least.cost) Object.assign(least, { box, side: at, cost });
        }
      }
    }
  }
  return least;
}

const GRID = 16;
const CARD_GAP = 16;
/** Leaving the plot covers bars or the axis, so a place inside may lie this much farther away. */
const OUTSIDE = 60;
/** The label of a peak that is older than the plot is no contest, so the card covers it before it goes this far away. */
const OVER_LABEL = 150;
/** Changing sides makes the card jump, so the side it has may lie this much farther away. */
const SAME_SIDE = 40;

/**
 * The place of the hover card in the last contests, whose line crosses the whole plot: the nearest one that covers no
 * part of the line and no mark, over the bars too. Where the line leaves none, the one whose covered contests are the
 * farthest from the hovered one.
 */
export function placeCardClearOfLine(
  index: number,
  { width, height }: { width: number; height: number },
  { area, graph, line, marks, label }: Omit<CardRoom, 'near'> & { readonly label: Box | null },
  last: Side | null,
): { box: Box; side: Side } {
  const point = line[index] ?? { x: 0, y: 0 };
  const least: { box: Box; side: Side; cost: number } = {
    box: { left: area.left, top: area.top, width, height },
    side: 'below',
    cost: Infinity,
  };
  const start = area.left + ((((point.x + CARD_GAP - area.left) % GRID) + GRID) % GRID);
  for (let left = start; left + width <= graph.left + graph.width; left += GRID) {
    for (let top = area.top; top + height <= graph.top + graph.height; top += GRID) {
      const box: Box = { left, top, width, height };
      const across = Math.max(left - point.x, point.x - left - width, 0);
      const along = Math.max(top - point.y, point.y - top - height, 0);
      const distance = Math.hypot(across, along);
      if (distance < CARD_GAP - 2 || marks.some((mark) => boxesMeet(grown(mark, 4), box))) continue;
      const side = across > 0 ? (left > point.x ? 'right' : 'left') : top > point.y ? 'below' : 'above';
      const middle = Math.hypot(left + width / 2 - point.x, top + height / 2 - point.y);
      let cost =
        distance +
        middle / 10 +
        (isInside(box, area) ? 0 : OUTSIDE) +
        (label && boxesMeet(grown(label, 4), box) ? OVER_LABEL : 0) +
        (last && last !== side ? SAME_SIDE : 0);
      if (cost >= least.cost) continue;
      const around = grown(box, 6);
      line.forEach((_, i) => {
        if (crossesAt(around, line, i)) cost += COVERED / Math.max(1, i > index ? i - 1 - index : index - i);
      });
      if (cost < least.cost) Object.assign(least, { box, side, cost });
    }
  }
  return least;
}
