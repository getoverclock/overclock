import type { CardArt, CardFacts } from '../card-model';
import { faded, type RankPalette, WHITE } from './drawing/color';
import { sizeToFit, widthOf, wrapped, write } from './drawing/lettering';
import { glow, gradient, layer, type Size } from './drawing/surface';

type Context = CanvasRenderingContext2D;

/** The space between the words and the edge of a card. */
export const EDGE = 64;
/** What tells a stranger what the rank is about. It stands under the rank, so both read as one sentence. */
const SKILL = 'in competitive programming';
/** "New rank in competitive programming", also when the person took the first words off. */
export const newsOf = (line: string | null): string => (line ? `${line} ${SKILL}` : `In ${SKILL.slice(3)}`);

export const quietInk = (palette: RankPalette): string =>
  palette.at(palette.isLight ? 0.97 : 0.88, palette.isLight ? 0.25 : 0.4);
export const softInk = (palette: RankPalette): string => palette.at(palette.isLight ? 0.97 : 0.9, 0.35);

/** The room: the colour of the rank everywhere, and one lamp. */
export function room(
  g: Context,
  [width, height]: Size,
  palette: RankPalette,
  x: number,
  y: number,
  reach: number,
): void {
  const { at, isLight } = palette;
  g.fillStyle = gradient(g, 0, 0, width * 0.25, height, [
    [0, at(isLight ? 0.52 : 0.27)],
    [0.45, at(isLight ? 0.6 : 0.4)],
    [1, at(isLight ? 0.5 : 0.22)],
  ]);
  g.fillRect(0, 0, width, height);
  glow(g, x, y, reach * 1.5, at(isLight ? 0.7 : 0.56), 0.9);
  glow(g, x, y, reach * 0.8, at(isLight ? 0.82 : 0.68, 0.85), 0.75, { mode: 'screen' });
}

/** Calms the ground under words, from `from` down to its full strength at `to`. */
export function calmGround(g: Context, [width, height]: Size, palette: RankPalette, from: number, to: number): void {
  const color = palette.at(palette.isLight ? 0.5 : 0.22);
  g.fillStyle = gradient(g, 0, from, 0, to, [
    [0, faded(color, 0)],
    [1, color],
  ]);
  g.fillRect(0, from, width, height);
}

const TITLE_SPACING = -0.045;
const TITLE_LINE = 0.9;
const CAPITAL_HEIGHT = 0.71;

interface TitlePlan {
  readonly lines: readonly string[];
  readonly size: number;
  /** The top of the letters. */
  readonly top: number;
  /** Where the next line may start. */
  readonly foot: number;
}

/** The rank as large as it fits, on two lines when it has two words. `y` is the baseline of the last line. */
export function planTitle(g: Context, title: string, y: number, width: number, most: number): TitlePlan {
  const lines = title.split(' ');
  const cap = lines.length > 1 ? most * 0.72 : most;
  const size = Math.min(...lines.map((line) => sizeToFit(g, line, width, cap, 800, TITLE_SPACING)));
  return {
    lines,
    size,
    top: y - (lines.length - 1) * size * TITLE_LINE - size * CAPITAL_HEIGHT,
    foot: y + size * (/[gjpqy]/.test(lines.at(-1) ?? '') ? 0.2 : 0.02),
  };
}

export function drawTitle(g: Context, { lines, size }: TitlePlan, x: number, y: number, palette: RankPalette): void {
  const put = (sheet: Context, color: string): void => {
    lines.forEach((line, i) => {
      const baseline = y - (lines.length - 1 - i) * size * TITLE_LINE;
      write(sheet, line, x - size * 0.045, baseline, size, { weight: 800, spacing: TITLE_SPACING, color });
    });
  };
  layer(
    g,
    (sheet) => {
      put(sheet, palette.at(0.12, 0.8));
    },
    { blur: size * 0.12, alpha: 0.7 },
  );
  put(g, WHITE);
}

/** The words of the person: the name or the handle in bold, then "handle, 1408 on Codeforces". */
const personWords = (
  { name, handle }: CardFacts,
  rating: number | string | null,
): readonly [bold: string, quiet: string] => [
  name ?? handle ?? '',
  `${name && handle ? `${handle}, ` : ''}${rating === null ? '' : `${String(rating)} `}on Codeforces`,
];

/** Name and handle, on one line where they fit. `y` is the last baseline. Returns the first one. */
export function drawPerson(
  g: Context,
  facts: CardFacts,
  x: number,
  y: number,
  size: number,
  width: number,
  palette: RankPalette,
  rating: number | string | null = null,
): number {
  const [bold, quiet] = personWords(facts, rating);
  const large = Math.max(size * 0.62, sizeToFit(g, bold, width, size, 700, -0.02));
  const [shown = ''] = wrapped(g, bold, width, large, { weight: 700, most: 1, spacing: -0.02 });
  const shownWidth = widthOf(g, shown, large, 700, -0.02);
  const small = size * 0.8;
  const gap = size * 0.4;
  if (shownWidth + gap + widthOf(g, quiet, small, 500, -0.01) <= width) {
    write(g, shown, x, y, large, { weight: 700, spacing: -0.02 });
    write(g, quiet, x + shownWidth + gap, y, small, { weight: 500, color: quietInk(palette), spacing: -0.01 });
    return y;
  }
  const first = y - small * 1.32;
  write(g, shown, x, first, large, { weight: 700, spacing: -0.02 });
  write(g, quiet, x, y, sizeToFit(g, quiet, width, small, 500), {
    weight: 500,
    color: quietInk(palette),
    spacing: -0.01,
  });
  return first;
}

/** The name, or else the handle, as large as it fits. The handle stands quietly behind a name that leaves the room. */
export function drawName(
  g: Context,
  { name, handle }: CardFacts,
  x: number,
  y: number,
  most: number,
  width: number,
  palette: RankPalette,
): void {
  const text = (name ?? handle ?? '').replaceAll(' ', '\u00a0');
  const [small, gap] = [44, 22];
  const beside = name && handle ? gap + widthOf(g, handle, small, 600, -0.02) : 0;
  const shared = sizeToFit(g, text, Math.max(1, width - beside), most, 750, -0.02);
  const isShared = beside > 0 && shared >= small;
  const size = isShared ? shared : Math.max(34, sizeToFit(g, text, width, most, 750, -0.02));
  const [shown = ''] = wrapped(g, text, width + 1, size, { weight: 750, most: 1, spacing: -0.02 });
  const end = x + write(g, shown, x, y, size, { weight: 750, spacing: -0.02 });
  if (isShared && handle)
    write(g, handle, end + gap, y, small, { weight: 600, spacing: -0.02, color: quietInk(palette) });
}

const MARK_NAME = 'Overclock';
const MARK_HEIGHT = 28;
export const markWidth = (g: Context): number => MARK_HEIGHT * 1.61 + widthOf(g, MARK_NAME, MARK_HEIGHT, 600, -0.01);

/** The Overclock mark, small, with its right end at `x`. */
export function drawMark(g: Context, { mark }: CardArt, x: number, y: number, palette: RankPalette): void {
  const left = x - markWidth(g);
  g.drawImage(mark, left, y - MARK_HEIGHT, MARK_HEIGHT * 1.25, MARK_HEIGHT * 1.25);
  write(g, MARK_NAME, left + MARK_HEIGHT * 1.61, y, MARK_HEIGHT, { color: quietInk(palette), spacing: -0.01 });
}

/** "Codeforces Round 1069 (Div. 2)" as "Round 1069 (Div. 2)", and without the name of a sponsor. */
export function shortContestName(contest: string): string {
  const own = contest
    .replace(/\s+(?:sponsored|powered|presented)\b.*$/i, '')
    .replace(/\s*[[(](?:Rated for )?(Div\. ?[^\])]*)[\])]/i, ' ($1)');
  return own.replace(/^Codeforces /, '').replace(/^Educational Codeforces /, 'Educational ');
}
