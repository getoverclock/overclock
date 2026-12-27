import { type CardFacts, type CardRequest, type Poster, type Shape, SHAPES } from '../card-model';
import { type RankPalette, rankPalette, WHITE } from './drawing/color';
import { sizeToFit, widthOf, write } from './drawing/lettering';
import { blendPhoto } from './drawing/photo';
import { gradient, type Size } from './drawing/surface';
import { drawSymbol } from './drawing/symbol';
import { drawMark, drawName, drawTitle, markWidth, newsOf, planTitle, room, softInk } from './pieces';

type Context = CanvasRenderingContext2D;
type Point = readonly [x: number, y: number];
type Rect = readonly [x: number, y: number, width: number, height: number];

/** More contests than this make dots too small for a chat. */
const SHOWN_CONTESTS = 6;
/** The graph is never closer than this many rating points: a small gain must not look like a large one. */
const LEAST_RANGE = 160;
const LAST_DOT = 30;
const MARGIN = 72;

interface Layout {
  readonly photo: Rect;
  /** The symbol beside a photo, and alone: its middle and the room it has. */
  readonly beside: Rect;
  readonly alone: Rect;
  readonly titleY: number;
  readonly titleSize: number;
  readonly words: number;
  /** The highest and the lowest dot of the graph. */
  readonly graph: readonly [top: number, foot: number];
  readonly numberSize: number;
  readonly foot: number;
}

const LAYOUTS: Readonly<Record<Shape, Layout>> = {
  post: {
    photo: [370, 0, 710, 650],
    beside: [250, 270, 390, 430],
    alone: [540, 272, 900, 500],
    titleY: 692,
    titleSize: 220,
    words: 936,
    graph: [990, 1188],
    numberSize: 128,
    foot: 1294,
  },
  tall: {
    photo: [350, 0, 730, 720],
    beside: [255, 300, 400, 480],
    alone: [540, 310, 920, 570],
    titleY: 762,
    titleSize: 220,
    words: 936,
    graph: [1068, 1274],
    numberSize: 130,
    foot: 1384,
  },
  square: {
    photo: [470, 0, 610, 480],
    beside: [230, 190, 330, 310],
    alone: [540, 185, 760, 310],
    titleY: 480,
    titleSize: 170,
    words: 936,
    graph: [748, 906],
    numberSize: 108,
    foot: 1024,
  },
  story: {
    photo: [260, 130, 820, 930],
    beside: [262, 610, 400, 560],
    alone: [540, 530, 940, 720],
    titleY: 1045,
    titleSize: 236,
    words: 936,
    graph: [1375, 1518],
    numberSize: 130,
    foot: 1610,
  },
  wide: {
    photo: [1030, 0, 570, 480],
    beside: [880, 225, 290, 360],
    alone: [1230, 225, 660, 400],
    titleY: 270,
    titleSize: 200,
    words: 652,
    graph: [602, 740],
    numberSize: 124,
    foot: 846,
  },
};

interface Climb {
  readonly points: readonly Point[];
  readonly last: Point;
  /** Where the crossed line is. */
  readonly lineY: number;
}

/** The last contests on one scale. The line that was crossed is always in the picture. */
function planClimb(
  ratings: readonly number[],
  limit: number,
  width: number,
  [top, foot]: readonly [number, number],
): Climb {
  const shown = ratings.slice(-SHOWN_CONTESTS);
  const [low, high] = [Math.min(...shown, limit), Math.max(...shown)];
  const range = Math.max(LEAST_RANGE, high - low);
  const yOf = (rating: number): number => top + ((high - rating) / range) * (foot - top);
  const [from, to] = [MARGIN + 16, width - MARGIN - LAST_DOT];
  // The last step is the longest one. Few contests stay on the right, or two would make one long ramp.
  const step = (to - from) / (SHOWN_CONTESTS - 0.4);
  const points = shown.map((rating, i): Point => {
    const back = shown.length - 1 - i;
    return [back ? to - step * (back + 0.6) : to, yOf(rating)];
  });
  return { points, last: points.at(-1) ?? [to, top], lineY: Math.round(yOf(limit)) };
}

/** Below the line is the rank that the person left, above it the new one. */
function drawGround(g: Context, [width, height]: Size, lineY: number, { at, isLight }: RankPalette): void {
  g.fillStyle = gradient(g, 0, lineY, 0, height, [
    [0, at(isLight ? 0.54 : 0.42)],
    [0.55, at(isLight ? 0.46 : 0.31)],
    [1, at(isLight ? 0.38 : 0.2)],
  ]);
  g.fillRect(0, lineY, width, height - lineY);
}

function trace(g: Context, points: readonly Point[]): void {
  g.beginPath();
  for (const point of points) g.lineTo(...point);
}

function dot(g: Context, [x, y]: Point, radius: number, fill: string, ring: string): void {
  g.beginPath();
  g.arc(x, y, radius, 0, 7);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = radius * 0.4;
  g.strokeStyle = ring;
  g.stroke();
}

function drawClimb(
  g: Context,
  width: number,
  { points, last, lineY }: Climb,
  now: RankPalette,
  old: RankPalette,
): void {
  g.fillStyle = WHITE;
  g.fillRect(MARGIN, lineY - 3, width - MARGIN * 2, 6);
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const way = old.at(old.isLight ? 0.92 : 0.82, old.isLight ? 0.4 : 0.85);
  g.strokeStyle = way;
  g.lineWidth = 11;
  trace(g, points.slice(0, -1));
  g.stroke();
  const dark = old.at(old.isLight ? 0.36 : 0.22);
  g.strokeStyle = WHITE;
  g.lineWidth = 22;
  trace(g, points.slice(-2));
  g.stroke();
  for (const point of points.slice(0, -1)) dot(g, point, 17, way, dark);
  dot(g, last, LAST_DOT, WHITE, now.at(now.isLight ? 0.5 : 0.4));
  g.restore();
}

/** The new rating and the gain, over everything that the graph has at this place. */
function drawNumber(
  g: Context,
  { rating, ratingBefore, earlyContests }: CardFacts,
  { points }: Climb,
  right: number,
  size: number,
): void {
  const style = { weight: 800, spacing: -0.04, align: 'right' } as const;
  const hasGain = ratingBefore !== null && rating !== null && earlyContests === null;
  const gain = hasGain ? `+${String(rating - ratingBefore)}` : '';
  const all = `${gain ? `${gain} ` : ''}${String(rating)}`;
  const left = right - widthOf(g, all, size, 800, -0.04) - 30;
  const under = points.filter((_, i) => (points[i + 1]?.[0] ?? right) > left);
  const y = Math.min(...under.map((point) => point[1])) - LAST_DOT - size * 0.2;
  const width = gain ? write(g, gain, right, y, size, style) : 0;
  write(g, String(rating), right - (width ? width + size * 0.26 : 0), y, size, { ...style, weight: 500 });
}

/** The number of the line stands on it at the left, or under it when the way of the person passes there. */
function drawLimit(g: Context, limit: number, { points, lineY }: Climb): void {
  const size = 58;
  const end = MARGIN + widthOf(g, String(limit), size, 800, -0.02) + 24;
  const isTaken = points.some(([x, y]) => x < end + 60 && y < lineY + 24 && y > lineY - size - 40);
  write(g, String(limit), MARGIN, isTaken ? lineY + size * 0.71 + 24 : lineY - 20, size, {
    weight: 800,
    spacing: -0.02,
  });
}

/** The symbol, and below it the last contests that climb over the line of the new rank. */
function draw(g: Context, { facts, art, shape, tone }: CardRequest): void {
  const { rank, before, ratings } = facts;
  const card = SHAPES[shape];
  const [width] = card;
  const palette = rankPalette(rank, tone);
  const old = rankPalette(before ?? rank, tone);
  const layout = LAYOUTS[shape];
  const { photo } = art;
  const climb = planClimb(ratings, rank.min, width, layout.graph);
  const title = planTitle(g, rank.title, layout.titleY, layout.words, layout.titleSize);

  const [x, y, symbolWidth, symbolHeight] = photo ? layout.beside : layout.alone;
  room(g, card, palette, x, y, width * 0.62);
  if (photo) {
    const [left, top, photoWidth, photoHeight] = layout.photo;
    blendPhoto(
      g,
      photo,
      { x: left, y: top, width: photoWidth, height: photoHeight },
      facts.crop,
      { left: 0.36, bottom: 0.3, top: top ? 0.2 : 0 },
      { face: 0.56, head: 0.42, side: 0.8, tint: palette.at(0.72) },
    );
  }
  drawGround(g, card, climb.lineY, old);
  // A title on two lines takes some of the height of the symbol.
  const head = y - symbolHeight / 2;
  const space = shape === 'wide' ? symbolHeight : Math.min(symbolHeight, title.top - 24 - head);
  drawSymbol(g, card, palette, art.symbol, [x, head + space / 2, symbolWidth, space], { lamp: 0.5, rays: 0 });

  drawTitle(g, title, MARGIN, layout.titleY, palette);
  const skill = newsOf(facts.line);
  const skillSize = sizeToFit(g, skill, layout.words, 60, 650, -0.02);
  write(g, skill, MARGIN, title.foot + skillSize * 1.16, skillSize, {
    weight: 650,
    spacing: -0.02,
    color: softInk(palette),
  });
  drawClimb(g, width, climb, palette, old);
  drawLimit(g, rank.min, climb);
  drawNumber(g, facts, climb, width - MARGIN, layout.numberSize);
  drawName(g, facts, MARGIN, layout.foot, 84, width - MARGIN * 2 - (facts.hasMark ? markWidth(g) + 36 : 0), old);
  if (facts.hasMark) drawMark(g, art, width - MARGIN, layout.foot, old);
}

export const climb: Poster = {
  id: 'climb',
  name: 'The climb',
  parts: ['photo', 'name', 'handle', 'line', 'mark'],
  fits: ({ before, rating, ratings }) => before !== null && rating !== null && ratings.length > 1,
  canFitWithHistory: ({ before, rating }) => before !== null && rating !== null,
  draw,
};
