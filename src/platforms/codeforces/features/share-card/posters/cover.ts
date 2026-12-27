import { type CardFacts, type CardRequest, type Poster, SHAPES } from '../card-model';
import { faded, type RankPalette, rankPalette, WHITE } from './drawing/color';
import { sizeToFit, widthOf, write } from './drawing/lettering';
import { blendPhoto } from './drawing/photo';
import { glow, gradient, type Size } from './drawing/surface';
import { solidPart } from './drawing/symbol';
import { drawMark, markWidth, quietInk } from './pieces';

type Context = CanvasRenderingContext2D;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const MARGIN = 54;
const CAPITAL_HEIGHT = 0.71;
/** Between the badge and the right edge of the card. */
const BADGE_EDGE = 28;

/** Paints with a shadow. A canvas counts shadows in the pixels of the file, also under a turned card, so they are scaled here. */
function withShadow(g: Context, color: string, blur: number, [right, down]: Size, paint: () => void): void {
  const { a, b } = g.getTransform();
  const scale = Math.hypot(a, b);
  g.save();
  g.shadowColor = color;
  g.shadowBlur = blur * scale;
  g.shadowOffsetX = right * scale;
  g.shadowOffsetY = down * scale;
  paint();
  g.restore();
}

/** The badge as large as it fits into the box, at its middle or in its lower right corner, with the shadow of a real thing. */
function drawBadge(g: Context, symbol: HTMLCanvasElement, box: Box, palette: RankPalette, isInCorner = false): void {
  const solid = solidPart(symbol);
  const side = Math.min(box.width / solid.width, box.height / solid.height);
  const [width, height] = [solid.width * side, solid.height * side];
  const share = isInCorner ? 1 : 0.5;
  const x = box.x + (box.width - width) * share - solid.x * side;
  const y = box.y + (box.height - height) * share - solid.y * side;
  const put = (): void => {
    g.drawImage(symbol, x, y, side, side);
  };
  const dark = palette.at(0.08, 0.5);
  withShadow(g, faded(dark, 0.6), width * 0.13, [width * 0.06, height * 0.1], put);
  withShadow(g, faded(dark, 0.6), 16, [5, 10], put);
}

/** One lit room from edge to edge. It stays rich at the foot, where the words stand. */
function drawRoom(g: Context, [width, height]: Size, { at, isLight }: RankPalette, lamp: Box): void {
  g.fillStyle = gradient(g, 0, 0, width * 0.25, height, [
    [0, at(isLight ? 0.56 : 0.47)],
    [0.5, at(isLight ? 0.5 : 0.39)],
    [1, at(isLight ? 0.42 : 0.28)],
  ]);
  g.fillRect(0, 0, width, height);
  const reach = Math.max(lamp.width, lamp.height) * 0.95;
  glow(g, lamp.x + lamp.width / 2, lamp.y + lamp.height * 0.46, reach, at(0.7), 0.8, { mode: 'screen' });
}

/** Two words stand on two lines when one line would make them small. */
function onLines(
  g: Context,
  text: string,
  width: number,
  most: number,
  least: number,
  weight: number,
  spacing: number,
) {
  const fit = (line: string): number => sizeToFit(g, line, width, most, weight, spacing);
  const space = text.lastIndexOf(' ');
  const whole = fit(text);
  if (whole >= least || space < 0) return { lines: [text], size: whole };
  const lines = [text.slice(0, space), text.slice(space + 1)];
  const size = Math.min(...lines.map(fit));
  return size > whole ? { lines, size } : { lines: [text], size: whole };
}

const SPINE_WEIGHT = 900;
const SPINE_SPACING = -0.035;
const SPINE_LINE = 0.9;

interface Spine {
  readonly lines: readonly string[];
  readonly size: number;
  readonly spacing: number;
  /** The right edge of its letters. */
  readonly right: number;
}

/** The rank along the whole side of the card. A short one gets more space between its letters to reach the top. */
function planSpine(g: Context, title: string, length: number, most: number): Spine {
  const { lines, size } = onLines(g, title.toUpperCase(), length, most, 132, SPINE_WEIGHT, SPINE_SPACING);
  const [first = ''] = lines;
  const rest = length - widthOf(g, first, size, SPINE_WEIGHT, SPINE_SPACING);
  const spacing = lines.length > 1 ? SPINE_SPACING : SPINE_SPACING + rest / size / Math.max(1, first.length - 1);
  return {
    lines,
    size,
    spacing: Math.min(0.06, spacing),
    right: MARGIN + size * (CAPITAL_HEIGHT + (lines.length - 1) * SPINE_LINE),
  };
}

function drawSpine(g: Context, { lines, size, spacing }: Spine, foot: number, palette: RankPalette): void {
  g.save();
  g.translate(MARGIN + size * CAPITAL_HEIGHT, foot);
  g.rotate(-Math.PI / 2);
  withShadow(g, faded(palette.at(0.08, 0.5), 0.45), size * 0.12, [size * 0.02, size * 0.04], () => {
    lines.forEach((line, i) => {
      write(g, line, -size * 0.05, i * size * SPINE_LINE, size, { weight: SPINE_WEIGHT, spacing });
    });
  });
  g.restore();
}

interface WordRow {
  readonly text: string;
  readonly size: number;
  readonly weight: number;
  readonly color: string;
  /** How far its baseline stands above the last one. */
  readonly up: number;
}

/** Who it is, and the rating. From the last line up. */
function planWords(
  g: Context,
  { name, handle, rating }: CardFacts,
  palette: RankPalette,
  width: number,
  whoWidth: number,
  isSmall: boolean,
): readonly WordRow[] {
  const quiet = quietInk(palette);
  const rows: WordRow[] = [];
  let up = 0;
  const add = (text: string, size: number, weight: number, color: string, above: number): void => {
    rows.push({ text, size, weight, color, up });
    up += above;
  };
  const place = rating === null ? 'on Codeforces' : `${String(rating)} on Codeforces`;
  const placeSize = sizeToFit(g, place, width, isSmall ? 70 : 84, 700, -0.025);
  add(place, placeSize, 700, quiet, placeSize * 1.2);
  if (name && handle) {
    const handleSize = sizeToFit(g, handle, width, isSmall ? 46 : 52, 600, -0.015);
    add(handle, handleSize, 600, quiet, handleSize * 1.3);
  }
  const who = onLines(g, name ?? handle ?? '', whoWidth, isSmall ? 92 : 110, 52, 750, -0.03);
  for (const part of who.lines.toReversed()) add(part, who.size, 750, WHITE, who.size * 1.06);
  return rows;
}

/** The cover: the rank runs up the whole side, and the person, or else the badge, fills the rest. */
function draw(g: Context, { facts, art, shape, tone }: CardRequest): void {
  const [width, height] = SHAPES[shape];
  const [isWide, isStory, isSquare] = [shape === 'wide', shape === 'story', shape === 'square'];
  const palette = rankPalette(facts.rank, tone);
  const { photo } = art;
  const foot = isStory ? 1530 : height - MARGIN;
  const top = isStory ? 270 : MARGIN;
  const spine = planSpine(g, facts.rank.title, foot - top, isWide ? 260 : isSquare ? 270 : 372);
  const left = spine.right + (isSquare ? 40 : 46);

  // The words come first: the panel gets the height that they leave.
  const panelWidth = isWide ? Math.min(760, width - left - 650) : width - left;
  const wordsX = isWide ? left + panelWidth + 60 : left;
  const wordsWidth = width - MARGIN - wordsX;
  const whoWidth = wordsWidth - (facts.hasMark && !isWide ? markWidth(g) + 44 : 0);
  const rows = planWords(g, facts, palette, wordsWidth, whoWidth, isSquare);
  const first = rows.at(-1);
  const wordsHeight = first ? first.up + first.size * 0.76 : 0;
  const wordsFoot = isWide && !photo ? (height + wordsHeight) / 2 : foot;
  const words: Box = { x: wordsX, y: wordsFoot - wordsHeight, width: wordsWidth, height: wordsHeight };
  const panel: Box = { x: left, y: 0, width: panelWidth, height: isWide ? height : words.y - (isSquare ? 30 : 38) };

  drawRoom(g, [width, height], palette, panel);
  if (photo) {
    // The photo flows under the letters on one side and under the words at its foot.
    const under = isWide ? 0 : 90;
    const room = {
      x: left - under,
      y: 0,
      width: panel.width + under,
      height: isWide ? height : words.y + words.height * 0.3,
    };
    blendPhoto(g, photo, room, facts.crop, isWide ? { left: 0.3, right: 0.35 } : { left: 0.34, bottom: 0.4 }, {
      face: isWide ? 0.5 : 0.44,
      head: 0.4,
      side: 0.6,
      tint: palette.at(0.72),
    });
    const badge = isWide
      ? { ...words, y: 130, height: words.y - 180 }
      : { x: width - MARGIN - 250, y: words.y - 294, width: 250, height: 270 };
    drawBadge(g, art.symbol, badge, palette, !isWide);
  } else {
    const [badgeTop, badgeWidth] = [isStory ? 200 : 34, panel.width - (isWide ? 0 : BADGE_EDGE)];
    drawBadge(
      g,
      art.symbol,
      { ...panel, y: badgeTop, width: badgeWidth, height: panel.height - badgeTop - 34 },
      palette,
    );
  }
  drawSpine(g, spine, foot, palette);
  for (const { text, size, weight, color, up } of rows)
    write(g, text, words.x, wordsFoot - up, size, { weight, color, spacing: -0.02 });
  if (facts.hasMark) drawMark(g, art, width - MARGIN, isWide ? 90 : wordsFoot - (first?.up ?? 0), palette);
}

export const cover: Poster = {
  id: 'cover',
  name: 'Cover',
  parts: ['photo', 'name', 'handle', 'rating', 'mark'],
  fits: () => true,
  draw,
};
