import { type CardRequest, type Poster, type Shape, SHAPES } from '../card-model';
import { type RankPalette, rankPalette } from './drawing/color';
import { sizeToFit, widthOf, write } from './drawing/lettering';
import { drawPhoto, type PhotoCrop, sharpSide } from './drawing/photo';
import { glow, gradient, newCanvas, type Size } from './drawing/surface';
import { solidPart } from './drawing/symbol';
import { forged, type Medal } from './medal-forge';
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

interface Stage {
  readonly x: number;
  readonly top: number;
  readonly foot: number;
  readonly width: number;
}

interface Plan {
  /** The top of the words. */
  readonly top: number;
  /** The last baseline. */
  readonly foot: number;
  readonly title: number;
  readonly person: number;
  readonly photo: number;
}

const PLANS: Readonly<Record<Shape, Plan>> = {
  post: { top: 60, foot: 1282, title: 290, person: 64, photo: 216 },
  tall: { top: 66, foot: 1370, title: 300, person: 64, photo: 224 },
  square: { top: 50, foot: 1022, title: 190, person: 54, photo: 168 },
  story: { top: 270, foot: 1522, title: 300, person: 70, photo: 250 },
  wide: { top: 78, foot: 832, title: 210, person: 60, photo: 220 },
};
const WIDE_WORDS = 700;
/** The portrait is small, so the face comes nearer than in the other posters. In a wide photo it already is. */
const closer = ({ width, height }: HTMLCanvasElement): number => (width > height * 1.4 ? 1 : 1.2);

/** The low round stand: polished on top, so that it mirrors the medal. Returns where the medal stands. */
function drawStand(g: Context, { x, foot }: Stage, reach: number, palette: RankPalette): number {
  const { at } = palette;
  const [flat, thick] = [reach * 0.1, reach * 0.12];
  const y = foot - flat - thick;
  glow(g, x + reach * 0.06, y + thick + flat * 0.7, reach * 1.35, at(0.06, 0.6), 0.95, { flat: 0.2 });
  g.beginPath();
  g.ellipse(x, y + thick, reach, flat, 0, 0, Math.PI);
  g.ellipse(x, y, reach, flat, 0, Math.PI, 0, true);
  g.fillStyle = gradient(g, x - reach, 0, x + reach, 0, [
    [0, at(0.2)],
    [0.14, at(0.62)],
    [0.24, at(0.86, 0.5)],
    [0.31, at(0.36)],
    [0.55, at(0.17, 0.8)],
    [0.78, at(0.34)],
    [0.86, at(0.58)],
    [1, at(0.14, 0.7)],
  ]);
  g.fill();
  g.beginPath();
  g.ellipse(x, y, reach, flat, 0, 0, Math.PI * 2);
  g.fillStyle = gradient(g, x - reach, y - flat, x + reach, y + flat, [
    [0, at(0.5)],
    [0.45, at(0.24, 0.9)],
    [1, at(0.13, 0.8)],
  ]);
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = gradient(g, x - reach, 0, x + reach, 0, [
    [0, at(0.7, 0.8)],
    [0.24, at(0.97, 0.15)],
    [0.6, at(0.6)],
    [1, at(0.4)],
  ]);
  g.stroke();
  return y + flat * 0.12;
}

function drawMirrored(g: Context, medal: Medal, corner: Size, side: number, stand: Size, reach: number): void {
  const [x, y] = stand;
  g.save();
  g.beginPath();
  g.ellipse(x, y - reach * 0.012, reach, reach * 0.1, 0, 0, Math.PI * 2);
  g.clip();
  g.translate(0, y * 2);
  g.scale(1, -1);
  g.globalAlpha = 0.34;
  g.drawImage(medal.image, corner[0], corner[1], side, side);
  g.restore();
}

/** The medal on its stand, as large as the stage lets it be. */
function drawMedal(g: Context, medal: Medal, stage: Stage, palette: RankPalette): void {
  const solid = solidPart(medal.image);
  const standShare = 0.085;
  const height = stage.foot - stage.top;
  const side = Math.min(stage.width / solid.width, (height * (1 - standShare)) / solid.height);
  const [medalWidth, medalHeight] = [solid.width * side, solid.height * side];
  const reach = Math.min(height * 0.42, Math.max(medalHeight * 0.36, medalWidth * 0.34));
  const y = drawStand(g, stage, reach, palette);
  const corner: Size = [stage.x - (solid.x + solid.width / 2) * side, y - (solid.y + solid.height) * side];
  g.save();
  g.globalAlpha = 0.6;
  g.drawImage(medal.shadow, corner[0] + side * 0.035, corner[1] + side * 0.03, side, side);
  g.restore();
  drawMirrored(g, medal, corner, side, [stage.x, y], reach);
  glow(g, stage.x, y, reach * 0.42, palette.at(0.05, 0.5), 0.9, { flat: 0.13 });
  g.drawImage(medal.image, corner[0], corner[1], side, side);
}

/** The person as a round picture in the row of the name, under the same lamp as the medal. */
function drawPortrait(
  g: Context,
  photo: HTMLCanvasElement,
  crop: PhotoCrop,
  [x, y]: Size,
  side: number,
  palette: RankPalette,
): void {
  const radius = side / 2;
  const disc = (reach: number): void => {
    g.beginPath();
    g.arc(x + radius, y + radius, reach, 0, Math.PI * 2);
  };
  glow(g, x + radius * 1.08, y + radius * 1.14, radius * 1.45, palette.at(0.06, 0.6), 0.9);
  g.save();
  disc(radius);
  g.fillStyle = palette.at(0.42);
  g.fill();
  g.clip();
  drawPhoto(g, photo, { x, y, width: side, height: side }, { ...crop, zoom: crop.zoom * closer(photo) });
  g.restore();
  disc(radius + 1);
  g.lineWidth = 3;
  g.strokeStyle = gradient(g, x, y, x + side, y + side, [
    [0, palette.at(0.95, 0.25)],
    [0.5, palette.at(0.68, 0.8)],
    [1, palette.at(0.36)],
  ]);
  g.stroke();
}

/** The new rank as a precious object on its stand, in the light of one lamp. */
function draw(g: Context, { facts, art, shape, tone }: CardRequest): void {
  const card = SHAPES[shape];
  const [width, height] = card;
  const palette = rankPalette(facts.rank, tone);
  const plan = PLANS[shape];
  const isWide = shape === 'wide';
  const wordsWidth = isWide ? WIDE_WORDS : width - EDGE * 2;

  const skill = newsOf(facts.line);
  const skillSize = sizeToFit(g, skill, wordsWidth, 60, 600, -0.02);
  const skillY = plan.top + skillSize * 0.75;
  const measured = planTitle(g, facts.rank.title, 0, wordsWidth, plan.title);
  const titleY = skillY + skillSize * 0.62 - measured.top;

  const photoSide = art.photo ? Math.min(plan.photo, sharpSide(art.photo)) : 0;
  const photoTop = plan.foot + 14 - photoSide;
  const personX = EDGE + (photoSide ? photoSide + 32 : 0);
  const rowWidth = (isWide ? 830 : width - EDGE) - personX;
  const besideMark = rowWidth - (facts.hasMark && !isWide ? markWidth(g) + 30 : 0);
  const longName = facts.name ?? facts.handle ?? '';
  // Next to a photo a long name needs the whole row: the mark then stands above it, beside the stand.
  const isCrowded =
    photoSide > 0 &&
    !isWide &&
    ((facts.name !== null && facts.handle !== null) || widthOf(g, longName, plan.person * 0.7, 700) > besideMark);
  const personWidth = isCrowded ? rowWidth : besideMark;
  const personY = plan.foot - (photoSide ? Math.max(0, photoSide / 2 - plan.person * 1.05) : 0);
  const [, dry] = newCanvas(1, 1);
  const personTop = drawPerson(dry, facts, personX, personY, plan.person, personWidth, palette, facts.rating);
  const wordsTop = Math.min(personTop - plan.person, photoSide ? photoTop : height);

  const stage: Stage = isWide
    ? { x: 1190, top: 60, foot: 790, width: 700 }
    : { x: width / 2, top: titleY + measured.foot + 26, foot: wordsTop - 26, width: width - 90 };
  const middle = (stage.top + stage.foot) / 2;
  room(g, card, palette, stage.x, middle, Math.min(stage.width, 900) * 0.62);
  glow(g, stage.x, middle, stage.width * 0.42, palette.at(palette.isLight ? 0.9 : 0.8, 0.7), 0.5, { mode: 'screen' });
  if (!isWide) calmGround(g, card, palette, stage.foot - 90, height);
  drawMedal(g, forged(art.symbol, palette), stage, palette);

  write(g, skill, EDGE, skillY, skillSize, { weight: 600, spacing: -0.02, color: softInk(palette) });
  drawTitle(g, measured, EDGE, titleY, palette);
  if (art.photo) drawPortrait(g, art.photo, facts.crop, [EDGE, photoTop], photoSide, palette);
  drawPerson(g, facts, personX, personY, plan.person, personWidth, palette, facts.rating);
  if (facts.hasMark) drawMark(g, art, width - EDGE, isWide ? plan.foot : isCrowded ? stage.foot : personY, palette);
}

export const medal: Poster = {
  id: 'medal',
  name: 'Medal',
  parts: ['photo', 'name', 'handle', 'line', 'rating', 'mark'],
  fits: () => true,
  draw,
};
