import { type CardRequest, type Poster, type Shape, SHAPES } from '../card-model';
import { writeBlock } from './block-letters';
import { faded, type RankPalette, rankPalette, WHITE } from './drawing/color';
import { sizeToFit, write } from './drawing/lettering';
import { blendPhoto } from './drawing/photo';
import { glow, gradient, layer, newCanvas, type Size } from './drawing/surface';
import { drawSymbol } from './drawing/symbol';
import { drawMark, drawName, EDGE, markWidth, newsOf, softInk } from './pieces';

type Context = CanvasRenderingContext2D;

/** A ribbon board like those in a stadium. It runs around the middle of the card; one band is its front or its back. */
interface Band {
  readonly card: Size;
  /** The middle of the band where the card has its middle. */
  readonly y: number;
  readonly height: number;
  /** How far the band hangs down in the middle; below 0 for the back, which rises there. */
  readonly sag: number;
  readonly tilt: number;
}

const RADIUS = 0.66;
const radiusOf = ({ card: [width] }: Band): number => width * RADIUS;

/** The upper and the lower edge of a band at `x`. */
function edgesAt({ card: [width], y, height, sag, tilt }: Band, x: number): readonly [top: number, bottom: number] {
  const away = x - width / 2;
  const turn = Math.sqrt(1 - (away / (width * RADIUS)) ** 2);
  const middle = y + sag * (turn - 1) + away * tilt;
  const half = (height * (sag > 0 ? 0.82 + 0.18 * turn : 1.1 - 0.1 * turn)) / 2;
  return [middle - half, middle + half];
}

/** Where `x` of the card is on a band that is rolled out flat. 0 is the middle. */
const unrolled = (band: Band, x: number): number => radiusOf(band) * Math.asin((x - band.card[0] / 2) / radiusOf(band));

function traceBand(g: Context, band: Band, rise = 0): void {
  const [width] = band.card;
  const steps = Array.from({ length: 49 }, (_, i) => (i / 48) * width);
  g.beginPath();
  for (const x of steps) g.lineTo(x, edgesAt(band, x)[0] - rise);
  for (const x of steps.reverse()) g.lineTo(x, edgesAt(band, x)[1]);
  g.closePath();
}

const SOFT_SCALE = 0.2;

/** A wide shadow, painted small: it looks the same and takes a tenth of the time. */
function softShadow(
  g: Context,
  [width, height]: Size,
  color: string,
  { blur, alpha, down }: { readonly blur: number; readonly alpha: number; readonly down: number },
  trace: (sheet: Context) => void,
): void {
  const [canvas, sheet] = newCanvas(width * SOFT_SCALE, height * SOFT_SCALE);
  sheet.scale(SOFT_SCALE, SOFT_SCALE);
  sheet.filter = `blur(${String(blur * SOFT_SCALE)}px)`;
  sheet.fillStyle = color;
  trace(sheet);
  sheet.fill();
  g.save();
  g.globalAlpha = alpha;
  g.drawImage(canvas, 0, down, width, height);
  g.restore();
}

function drawBand(g: Context, band: Band, palette: RankPalette): void {
  const { at } = palette;
  const [top, bottom] = [band.y - band.height / 2, band.y + band.height / 2];
  const lid = band.sag > 0 ? 14 : 0;
  g.fillStyle = at(0.05, 0.6);
  g.save();
  g.translate(0, 8);
  traceBand(g, band);
  g.fill();
  g.restore();
  g.fillStyle = gradient(g, 0, 0, band.card[0], 0, [
    [0, at(0.28, 0.9)],
    [0.5, at(0.5, 0.9)],
    [1, at(0.31, 0.9)],
  ]);
  traceBand(g, band, lid + 2);
  g.fill();
  g.fillStyle = gradient(g, 0, top, 0, bottom, [
    [0, at(0.17, 0.55)],
    [1, at(0.115, 0.5)],
  ]);
  traceBand(g, band);
  g.fill();
}

const LAMP = 4;

/** Writes with lamps on a band. `paint` writes on the flat band: 0, 0 is the middle of its upper edge. */
function lightBand(g: Context, band: Band, palette: RankPalette, paint: (sheet: Context) => void): void {
  const scale = g.getTransform().a;
  const [width, height] = band.card;
  const half = unrolled(band, width);
  const [flat, sheet] = newCanvas(2 * half * scale, band.height * scale);
  sheet.setTransform(scale, 0, 0, scale, half * scale, 0);
  sheet.fillStyle = palette.at(0.93, 0.22);
  paint(sheet);

  const pitch = Math.max(3, Math.round(LAMP * scale));
  const [lamp, l] = newCanvas(pitch, pitch);
  l.fillStyle = WHITE;
  l.arc(pitch / 2, pitch / 2, pitch * 0.46, 0, 7);
  l.fill();
  const lamps = sheet.createPattern(lamp, 'repeat');
  if (lamps) {
    sheet.setTransform(1, 0, 0, 1, 0, 0);
    sheet.globalCompositeOperation = 'source-atop';
    sheet.fillStyle = lamps;
    sheet.fillRect(0, 0, flat.width, flat.height);
  }

  const [bent, b] = newCanvas(width * scale, height * scale);
  for (let column = 0; column < bent.width; column++) {
    const x = (column + 0.5) / scale;
    const [top, bottom] = edgesAt(band, x);
    const wide = 1 / Math.sqrt(1 - ((x - width / 2) / radiusOf(band)) ** 2);
    const from = Math.max(0, Math.min(flat.width - wide, (half + unrolled(band, x)) * scale - wide / 2));
    b.drawImage(flat, from, 0, wide, flat.height, column, top * scale, 1, (bottom - top) * scale);
  }
  g.save();
  g.shadowColor = palette.at(0.5);
  g.shadowBlur = 10 * scale;
  g.drawImage(bent, 0, 0, width, height);
  g.restore();
}

function writeRank(g: Context, title: string, band: Band): void {
  const words = title.split(' ');
  const isLong = words.length > 1;
  const half = unrolled(band, band.card[0] * (isLong ? 0.955 : 0.975));
  const [pad, gap] = [band.height * (isLong ? 0.145 : 0.105), band.height * 0.115];
  const high = (band.height - 2 * pad - (words.length - 1) * gap) / words.length;
  words.forEach((word, i) => {
    writeBlock(g, word, -half, pad + i * (high + gap), 2 * half, high);
  });
}

function writeRating(g: Context, rating: number, band: Band, end: number): void {
  const color = g.fillStyle;
  const size = band.height * 0.76;
  const [x, y] = [unrolled(band, end), band.height / 2 + size * 0.36];
  const style = { weight: 800, align: 'right', color: typeof color === 'string' ? color : WHITE } as const;
  const width = write(g, String(rating), x, y, size, style);
  write(g, 'Codeforces', x - width - size * 0.24, y, Math.max(42, size * 0.5), style);
}

/** The ground: a deep lit room in the colour of the rank, darker at the foot, where the words are. */
function lightRoom(g: Context, [width, height]: Size, { at, isLight }: RankPalette, y: number, unit: number): void {
  const more = isLight ? 0.14 : 0;
  g.fillStyle = gradient(g, 0, 0, 0, height, [
    [0, at(0.2 + more, 0.9)],
    [0.55, at(0.24 + more, 0.95)],
    [1, at(0.12 + more, 0.7)],
  ]);
  g.fillRect(0, 0, width, height);
  glow(g, width / 2, y, Math.max(width, height) * 0.72, at(0.46 + more), 1);
  glow(g, width / 2, y + unit * 0.05, Math.max(unit * 0.72, width / 2), at(0.6 + more), 0.85, { flat: 0.8 });
}

interface Stage {
  readonly card: Size;
  /** What the sizes are shares of: the side of the largest square that a card of this shape has room for. */
  readonly unit: number;
  readonly foot: number;
  readonly nameSize: number;
  readonly nameY: number;
  readonly front: Band;
  readonly back: Band;
}

/** The words stand at the foot, the front of the ring above them, its back at the top; the rest is for the pictures. */
function stageOf(shape: Shape, title: string, skillSize: number): Stage {
  const card = SHAPES[shape];
  const [width, height] = card;
  const isWide = shape === 'wide';
  const isStory = shape === 'story';
  const unit = Math.min(width, height * 0.8);
  const foot = isStory ? 1530 : height - 60;
  const nameSize = shape === 'square' || isWide ? 84 : 100;
  const nameY = foot - skillSize - 28;
  const frontHeight = unit * (title.includes(' ') ? 0.395 : 0.305) * (isStory ? 1.1 : 1);
  const backHeight = unit * 0.128;
  const sag = unit * (isWide ? 0.13 : 0.19);
  const tilt = isWide ? -0.04 : -0.085;
  const frontY = nameY - nameSize * 0.74 - unit * 0.042 - frontHeight / 2;
  const backY = (isStory ? 290 : unit * 0.022) + backHeight / 2;
  return {
    card,
    unit,
    foot,
    nameSize,
    nameY,
    front: { card, y: frontY, height: frontHeight, sag, tilt },
    back: { card, y: backY, height: backHeight, sag: sag * -0.75, tilt },
  };
}

function drawPictures(g: Context, { facts, art, shape }: CardRequest, stage: Stage, palette: RankPalette): void {
  const { card, unit, front, back } = stage;
  const [width] = card;
  const middle = width / 2;
  const clear = unit * 0.018;
  const light = { lamp: 0.35, rays: 0 };
  const lip = (x: number): number => edgesAt(front, x)[0] - 16;
  if (!art.photo) {
    const top = back.y + back.height * 0.34;
    const foot = lip(middle + unit * 0.08) - clear;
    drawSymbol(g, card, palette, art.symbol, [middle, (top + foot) / 2, unit * 0.92, foot - top], light);
    return;
  }
  const isWide = shape === 'wide';
  const left = isWide ? width * 0.18 : 0;
  const room = { x: left, y: 0, width: width * (isWide ? 0.38 : 0.7), height: front.y };
  blendPhoto(
    g,
    art.photo,
    room,
    facts.crop,
    { left: isWide ? 0.35 : 0, right: 0.42 },
    { face: 0.4, head: 0.42, side: 0, tint: palette.at(0.66) },
  );
  const badge = unit * (isWide ? 0.44 : 0.36);
  const badgeX = isWide ? width * 0.72 : width - EDGE * 0.6 - badge / 2;
  const top = edgesAt(back, badgeX)[1] + clear;
  const foot = lip(badgeX + badge * 0.3) - clear;
  drawSymbol(g, card, palette, art.symbol, [badgeX, (top + foot) / 2, badge, Math.min(foot - top, unit * 0.5)], light);
}

/** The rank in lamps on a ribbon board that runs around the symbol, or around the person, like in a stadium at night. */
function draw(g: Context, request: CardRequest): void {
  const { facts, art, shape, tone } = request;
  const { rank, rating, line, hasMark } = facts;
  const palette = rankPalette(rank, tone);
  const [width] = SHAPES[shape];
  const skill = newsOf(line);
  const skillSize = sizeToFit(g, skill, width - EDGE * 2, 64, 650, -0.02);
  const stage = stageOf(shape, rank.title, skillSize);
  const { card, unit, foot, front, back } = stage;
  const night = palette.at(0.05, 0.6);

  lightRoom(g, card, palette, (front.y - front.height / 2 + back.y) / 2, unit);
  softShadow(g, card, night, { blur: 30, alpha: 0.5, down: 28 }, (sheet) => {
    traceBand(sheet, back);
  });
  drawBand(g, back, palette);
  drawPictures(g, request, stage, palette);
  if (art.photo && rating !== null)
    // The board comes back out of the photo where the rating stands on it.
    layer(g, (sheet) => {
      drawBand(sheet, back, palette);
      sheet.globalCompositeOperation = 'destination-in';
      sheet.fillStyle = gradient(sheet, width * 0.42, 0, width * 0.58, 0, [
        [0, faded(WHITE, 0)],
        [1, WHITE],
      ]);
      sheet.fillRect(0, 0, ...card);
    });
  if (rating !== null)
    lightBand(g, back, palette, (sheet) => {
      writeRating(sheet, rating, back, width * (shape === 'wide' ? 0.94 : 0.96));
    });
  softShadow(g, card, night, { blur: 24, alpha: 0.7, down: 0 }, (sheet) => {
    traceBand(sheet, front);
  });
  drawBand(g, front, palette);
  lightBand(g, front, palette, (sheet) => {
    writeRank(sheet, rank.title, front);
  });

  const nameRoom = width - EDGE * 2 - (hasMark ? markWidth(g) + 36 : 0);
  drawName(g, facts, EDGE, stage.nameY, stage.nameSize, nameRoom, palette);
  write(g, skill, EDGE, foot, skillSize, { weight: 650, spacing: -0.02, color: softInk(palette) });
  if (hasMark) drawMark(g, art, width - EDGE, stage.nameY, palette);
}

export const stadium: Poster = {
  id: 'stadium',
  name: 'Stadium',
  parts: ['photo', 'name', 'handle', 'line', 'rating', 'mark'],
  fits: () => true,
  draw,
};
