import { type CardFacts, type CardRequest, type Poster, SHAPES } from '../card-model';
import { faded, rankPalette, WHITE } from './drawing/color';
import { sizeToFit, write } from './drawing/lettering';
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
  softInk,
} from './pieces';

type Context = CanvasRenderingContext2D;

/** Two rooms and one bright cut between them: what was is small, what is now is large. */
function draw(g: Context, { facts, art, shape, tone }: CardRequest): void {
  const { rank, before } = facts;
  if (!before || !art.symbolBefore) return;
  const [width, height] = SHAPES[shape];
  const card: Size = [width, height];
  const [now, old] = [rankPalette(rank, tone), rankPalette(before, tone)];
  const [isWide, isStory, isSquare] = [shape === 'wide', shape === 'story', shape === 'square'];

  // Where the words stand, from the foot of the card upwards.
  const x = isWide ? 980 : EDGE;
  const textWidth = isWide ? 560 : width - EDGE * 2;
  const foot = isStory ? 1530 : height - 62;
  const personWidth = textWidth - (facts.hasMark ? markWidth(g) + 40 : 0);
  const steps = ratingWords(facts);
  const [, dry] = newCanvas(1, 1);
  const personTop = drawPerson(dry, facts, x, foot, 54, personWidth, now, steps);
  const skillSize = isSquare ? 46 : 54;
  const skillY = personTop - (isWide ? 84 : isSquare ? 74 : 88);
  const titleY = skillY - (isWide ? 70 : isSquare ? 62 : 76);
  const title = planTitle(g, rank.title, titleY, textWidth, isWide || isSquare ? 170 : 236);

  const [cutTop, cutFoot] = [isWide ? 420 : 500, isWide ? 250 : 270];
  const cutAt = (y: number): number => cutTop + (cutFoot - cutTop) * (y / height);
  const top = isStory ? 270 : 40;
  const lowest = isWide ? height : title.top - 60;
  const middle = isWide ? height * 0.44 : (top + lowest) / 2;

  room(g, card, now, isWide ? 640 : 700, middle, width * 0.5);
  g.save();
  g.beginPath();
  g.moveTo(-10, -10);
  g.lineTo(cutTop, -10);
  g.lineTo(cutFoot, height + 10);
  g.lineTo(-10, height + 10);
  g.closePath();
  g.clip();
  g.fillStyle = gradient(g, 0, 0, 0, height * 0.6, [
    [0, old.at(old.isLight ? 0.56 : 0.26)],
    [0.5, old.at(old.isLight ? 0.53 : 0.37)],
    [1, old.at(old.isLight ? 0.5 : 0.24)],
  ]);
  g.fillRect(0, 0, width, height);
  glow(g, 180, middle, 330, old.at(old.isLight ? 0.72 : 0.55), 0.85);
  g.restore();

  const cut = (sheet: Context, color: string, thickness: number): void => {
    // It fades out well above the words.
    sheet.strokeStyle = isWide
      ? color
      : gradient(sheet, 0, middle, 0, title.top - 90, [
          [0, color],
          [1, faded(color, 0)],
        ]);
    sheet.lineWidth = thickness;
    sheet.beginPath();
    sheet.moveTo(cutTop, -10);
    sheet.lineTo(cutFoot, height + 10);
    sheet.stroke();
  };
  layer(
    g,
    (sheet) => {
      cut(sheet, now.at(0.8, 0.8), 46);
    },
    { blur: 40, alpha: 0.9, mode: 'screen' },
  );
  cut(g, WHITE, 5);
  if (!isWide) calmGround(g, card, now, title.top - 190, title.top + 60);

  const space = isWide ? 540 : width - cutAt(middle) - 170;
  drawSymbol(g, card, now, art.symbol, [
    cutAt(middle) + space / 2 + (isWide ? 12 : 62),
    middle,
    space,
    isWide ? 640 : lowest - top,
  ]);

  const small = isWide ? 260 : isSquare ? 230 : 310;
  const smallX = isWide ? 165 : cutAt(middle) * 0.44 + 6;
  const smallY = middle - 20;
  drawSymbol(g, card, old, art.symbolBefore, [smallX, smallY, small, small * 1.1], { lamp: 0.4, rays: 0 });
  // Nobody wants to read "Newbie" on the own celebration: the symbol says it to those who know.
  const words = before.min > 0 ? `From ${before.title}`.split(/ (?=[A-Z]\S*$)/) : [];
  const wordSize = Math.min(...words.map((word) => sizeToFit(g, word, cutAt(smallY + small) - 50, 54, 700, -0.02)));
  const wordsY = smallY + small * 0.55 + 62 - (words.length - 1) * 14;
  words.forEach((word, i) => {
    write(g, word, smallX, wordsY + i * wordSize * 1.05, wordSize, { weight: 700, spacing: -0.02, align: 'center' });
  });

  drawTitle(g, title, x, titleY, now);
  const skill = newsOf(facts.line);
  write(g, skill, x, skillY, sizeToFit(g, skill, textWidth, skillSize, 600, -0.02), {
    weight: 600,
    spacing: -0.02,
    color: softInk(now),
  });
  drawPerson(g, facts, x, foot, 54, personWidth, now, steps);
  if (facts.hasMark) drawMark(g, art, width - EDGE, foot, now);
}

/** "1371 to 1408", or the rating alone while the gain says little. */
function ratingWords({ rating, ratingBefore, earlyContests }: CardFacts): string | null {
  if (rating === null) return null;
  if (earlyContests !== null) return `${String(rating)} in ${String(earlyContests)} contests`;
  return ratingBefore === null ? String(rating) : `${String(ratingBefore)} to ${String(rating)}`;
}

export const beforeAfter: Poster = {
  id: 'before-after',
  name: 'Step up',
  parts: ['name', 'handle', 'line', 'rating', 'mark'],
  fits: ({ before }) => before !== null,
  draw,
};
