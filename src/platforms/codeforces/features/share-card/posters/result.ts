import { type CardRequest, type Poster, SHAPES } from '../card-model';
import { faded, type RankPalette, rankPalette, WHITE } from './drawing/color';
import { grouped, sizeToFit, wrapped, write } from './drawing/lettering';
import { glow, gradient, layer, newCanvas, type Size } from './drawing/surface';
import { drawSymbol } from './drawing/symbol';
import {
  calmGround,
  drawMark,
  drawPerson,
  drawTitle,
  EDGE,
  markWidth,
  newsOf,
  planTitle,
  room,
  shortContestName,
  softInk,
} from './pieces';

type Context = CanvasRenderingContext2D;

/** A place is worth a card while most of the others are behind it. */
const GOOD_SHARE = 1 / 3;

interface Row {
  readonly y: number;
  readonly count: number;
  readonly step: number;
}

interface Field {
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** How much lower the ends of a row stand than its middle. */
  readonly bend: number;
}

/** Rows that fill the height with exactly `people` lights, the first ones `step` apart and the last ones far away. */
function rowsOf(people: number, step: number, { width, height }: Field): readonly Row[] {
  const lay = (shrink: number): { readonly rows: readonly Row[]; readonly height: number } => {
    const rows: Row[] = [];
    let left = people;
    let apart = step;
    let y = 0;
    while (left > 0 && rows.length < 900) {
      const count = Math.min(left, Math.max(4, Math.round(width / apart)));
      rows.push({ y: y + apart / 2, count, step: apart });
      y += apart;
      left -= count;
      apart *= shrink;
    }
    return { rows, height: y };
  };
  const even = lay(1);
  if (even.height <= height) return even.rows;
  let [low, high] = [0.8, 1];
  for (let i = 0; i < 26; i++) {
    const middle = (low + high) / 2;
    if (lay(middle).height > height) high = middle;
    else low = middle;
  }
  return lay(low).rows;
}

/**
 * One light for everybody in the contest, row after row by place. The person's own light is the middle of its row, and
 * those of the same row who were ahead stand next to it. Returns where the own light is.
 */
function drawField(
  g: Context,
  people: number,
  place: number,
  palette: RankPalette,
  field: Field,
): readonly [x: number, y: number] {
  const even = Math.sqrt((field.width * field.height) / people);
  const rows = rowsOf(people, Math.max(even, 26), field);
  const near = faded(WHITE, 0.72);
  let own: readonly [number, number] = [field.width / 2, field.y];
  let first = 0;
  rows.forEach(({ y, count, step }, i) => {
    const apart = field.width / Math.max(count, Math.round(field.width / step));
    const radius = step * 0.3;
    const far = faded(palette.at(0.88, 0.6), 0.55 - 0.35 * (i / rows.length));
    const ahead = place - 1 - first;
    const isOwnRow = ahead >= 0 && ahead < count;
    const middle = Math.floor(count / 2);
    for (let k = 0; k < count; k++) {
      const x = (k + 0.5) * apart;
      const lightY = field.y + y + ((x / field.width) * 2 - 1) ** 2 * field.bend;
      if (isOwnRow && k === middle) {
        own = [x, lightY];
        continue;
      }
      const isAhead = isOwnRow ? 2 * Math.abs(k - middle) - (k < middle ? 1 : 0) <= ahead : ahead > 0;
      g.fillStyle = isAhead ? near : far;
      if (radius < 1.6) g.fillRect(x - radius, lightY - radius, radius * 2, radius * 2);
      else {
        g.beginPath();
        g.arc(x, lightY, radius, 0, 7);
        g.fill();
      }
    }
    first += count;
  });
  return own;
}

/** Rounded up, so it never says more than is true. */
function topShare(place: number, people: number): string {
  const share = (place / people) * 100;
  return `Top ${String(share > 10 ? Math.ceil(share) : Math.ceil(share * 10) / 10)}%`;
}

/** One light of the crowd rises and becomes the symbol: how few were ahead, and what that made of the person. */
function draw(g: Context, { facts, art, shape, tone }: CardRequest): void {
  const { place, fieldSize } = facts;
  if (place === null || fieldSize === null) return;
  const [width, height] = SHAPES[shape];
  const card: Size = [width, height];
  const palette = rankPalette(facts.rank, tone);
  const [isWide, isStory, isSquare] = [shape === 'wide', shape === 'story', shape === 'square'];
  const wordsWidth = isWide ? 780 : width - EDGE * 2;

  // The words at the foot come first: the symbol and the crowd take what is left.
  const foot = isStory ? 1530 : height - 60;
  const skill = newsOf(facts.line);
  const personSize = isSquare ? 42 : 48;
  const personWidth = wordsWidth - (facts.hasMark && !isWide ? markWidth(g) + 30 : 0);
  const [, dry] = newCanvas(1, 1);
  const personTop = drawPerson(dry, facts, EDGE, foot, personSize, personWidth, palette, facts.rating);
  const skillSize = sizeToFit(g, skill, wordsWidth, isSquare ? 46 : 54, 600, -0.02);
  const skillY = personTop - (isWide ? 100 : isSquare ? 62 : 74);
  const titleY = skillY - skillSize - (isSquare ? 16 : 24);
  const title = planTitle(g, facts.rank.title, titleY, wordsWidth, isSquare ? 170 : isWide ? 200 : 230);

  const share = `${topShare(place, fieldSize)} of ${grouped(fieldSize)}`;
  const shareSize = sizeToFit(g, share, wordsWidth, isSquare ? 88 : 116, 800, -0.04);
  const shareY = (isStory ? 270 : 62) + shareSize * 0.71;
  const detail = `Place ${grouped(place)} in ${facts.contest ? shortContestName(facts.contest) : 'a contest'}`;
  const detailY = shareY + (isSquare ? 56 : 68);

  const stageTop = isWide ? 60 : detailY + 56;
  const stageFoot = isWide ? height - 70 : title.top - 10;
  const fieldTop = stageTop + (stageFoot - stageTop) * 0.7;
  const field: Field = { y: fieldTop, width: isWide ? 860 : width, height: stageFoot - fieldTop, bend: 60 };
  const left = width - field.width;
  room(g, card, palette, left + field.width / 2, fieldTop - 60, field.width * 0.62);

  let [ownX, ownY] = [field.width / 2, fieldTop];
  layer(g, (sheet) => {
    sheet.save();
    sheet.translate(left, 0);
    [ownX, ownY] = drawField(sheet, fieldSize, place, palette, field);
    sheet.restore();
    sheet.globalCompositeOperation = 'destination-in';
    sheet.fillStyle = gradient(sheet, 0, stageFoot - 150, 0, stageFoot, [
      [0, WHITE],
      [1, faded(WHITE, 0)],
    ]);
    sheet.fillRect(0, 0, ...card);
    if (!isWide) return;
    sheet.fillStyle = gradient(sheet, left, 0, left + 300, 0, [
      [0, faded(WHITE, 0)],
      [1, WHITE],
    ]);
    sheet.fillRect(0, 0, ...card);
  });
  const x = left + ownX;
  const symbolFoot = fieldTop - 6;
  layer(
    g,
    (sheet) => {
      sheet.fillStyle = gradient(sheet, 0, ownY, 0, symbolFoot - 60, [
        [0, WHITE],
        [1, faded(palette.at(0.85, 0.7), 0.35)],
      ]);
      sheet.beginPath();
      sheet.moveTo(x - 6, ownY);
      sheet.lineTo(x - 90, symbolFoot - 60);
      sheet.lineTo(x + 90, symbolFoot - 60);
      sheet.lineTo(x + 6, ownY);
      sheet.fill();
    },
    { blur: 14, mode: 'screen', alpha: 0.9 },
  );
  glow(g, x, ownY, 100, WHITE, 1, { mode: 'screen' });
  g.beginPath();
  g.arc(x, ownY, 15, 0, 7);
  g.fillStyle = WHITE;
  g.fill();
  drawSymbol(g, card, palette, art.symbol, [
    x,
    (stageTop + symbolFoot) / 2,
    field.width * (isWide ? 0.66 : 0.62),
    symbolFoot - stageTop,
  ]);
  if (!isWide) calmGround(g, card, palette, title.top - 130, title.top + 60);

  write(g, share, EDGE - shareSize * 0.03, shareY, shareSize, { weight: 800, spacing: -0.04 });
  const detailSize = Math.max(34, sizeToFit(g, detail, wordsWidth, isSquare ? 46 : 54, 600, -0.02));
  const [shown = ''] = wrapped(g, detail, wordsWidth, detailSize, { weight: 600, most: 1, spacing: -0.02 });
  write(g, shown, EDGE, detailY, detailSize, { weight: 600, spacing: -0.02, color: softInk(palette) });
  drawTitle(g, title, EDGE, titleY, palette);
  write(g, skill, EDGE, skillY, skillSize, { weight: 600, spacing: -0.02, color: softInk(palette) });
  drawPerson(g, facts, EDGE, foot, personSize, personWidth, palette, facts.rating);
  if (facts.hasMark) drawMark(g, art, width - EDGE, foot, palette);
}

export const result: Poster = {
  id: 'result',
  name: 'Result',
  parts: ['name', 'handle', 'line', 'rating', 'contest', 'mark'],
  fits: ({ place, fieldSize }) => place !== null && fieldSize !== null && place / fieldSize <= GOOD_SHARE,
  draw,
};
