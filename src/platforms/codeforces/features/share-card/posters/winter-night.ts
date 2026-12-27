import { type CardRequest, type Poster, SHAPES } from '../card-model';
import { gildedSymbol, letterFace, packagePicture, winterMark } from '../card-pictures';
import { WINTER_NIGHT } from './drawing/color';
import { SOLID_HEIGHT, WINTER_SHAPES } from './winter-night-layout';

type Context = CanvasRenderingContext2D;

const FACE = 'Overclock Garamond';
const NEXT_TITLE_LINE = 0.86;
const NAME_TO_SYMBOL = 40;

const CREDIT = { size: 24, step: 30 } as const;
const MARK = { side: 80, dial: 28, dialTop: 23, gap: 9, size: 26 } as const;

const roman = (size: number): string => `500 ${String(size)}px "${FACE}"`;
const italic = (size: number): string => `italic 400 ${String(size)}px "${FACE}"`;

const loadFaces = (): Promise<unknown> =>
  Promise.all([
    letterFace(FACE, '/fonts/garamond-500.woff2', { weight: '500' }),
    letterFace(FACE, '/fonts/garamond-italic-credit.woff2', { weight: '400', style: 'italic' }),
  ]);

function put(g: Context, text: string, x: number, y: number, font: string, ink: string, isCentred: boolean): void {
  g.font = font;
  g.fillStyle = ink;
  g.fillText(text, isCentred ? x - g.measureText(text).width / 2 : x, y);
}

const countLine = (contests: number): string =>
  contests > 0
    ? `${String(contests)} programming ${contests === 1 ? 'contest' : 'contests'} on Codeforces`
    : 'Programming contests on Codeforces';

function drawSymbol(g: Context, symbol: CanvasImageSource, [x, y, width, height]: readonly number[], solid: number) {
  // The shadow of a canvas does not follow its scale.
  const tall = solid * (height ?? 0) * g.getTransform().a;
  g.save();
  g.shadowColor = WINTER_NIGHT.symbolShadow;
  g.shadowOffsetX = 0.035 * tall;
  g.shadowOffsetY = 0.05 * tall;
  g.shadowBlur = 0.056 * tall;
  g.drawImage(symbol, x ?? 0, y ?? 0, width ?? 0, height ?? 0);
  g.restore();
}

/** The museum shares its photo on this condition, so no choice of the person reaches these two lines. */
function drawCredit(g: Context, shape: CardRequest['shape']): void {
  const { x, credit, creditInk, isOnlyCropped, isCentred } = WINTER_SHAPES[shape];
  const work = 'Harald Sohlberg, Winter Night in the Mountains, 1914';
  const lines = [
    isOnlyCropped ? `${work} (detail)` : `after ${work}`,
    'Photo Børre Høstland, Nasjonalmuseet, CC BY 4.0',
  ];
  for (const [i, line] of lines.entries())
    put(g, line, x, credit + i * CREDIT.step, italic(CREDIT.size), creditInk, isCentred);
}

function drawMark(g: Context, dial: CanvasImageSource, shape: CardRequest['shape']): void {
  const baseline = WINTER_SHAPES[shape].credit + CREDIT.step;
  g.font = roman(MARK.size);
  const left = SHAPES[shape][0] - MARK.side - g.measureText('Overclock').width;
  g.drawImage(dial, left - MARK.gap - MARK.dial, baseline - MARK.dialTop, MARK.dial, MARK.dial);
  put(g, 'Overclock', left, baseline, roman(MARK.size), WINTER_NIGHT.mark, false);
}

async function draw(g: Context, { facts, shape }: CardRequest): Promise<void> {
  const { rank, handle, ratings, hasMark } = facts;
  const [painting, symbol, dial] = await Promise.all([
    packagePicture('/share-pictures/winter-night.avif'),
    gildedSymbol(rank),
    winterMark(),
    loadFaces(),
  ]);
  const layout = WINTER_SHAPES[shape];
  const place = layout.ranks[rank.id];
  if (!place) throw new Error(`No Winter Night for ${rank.id}`);
  const [titleSize, ...box] = place;
  const { x, isCentred, widestName } = layout;
  const lines = rank.title.split(' ');
  const { cut, title, name, count } = lines.length > 1 ? layout.twoLines : layout.oneLine;

  g.textRendering = 'geometricPrecision';
  const [width, height] = SHAPES[shape];
  g.drawImage(painting, ...cut, 0, 0, width, height);
  drawSymbol(g, symbol, box, SOLID_HEIGHT[rank.id] ?? 1);

  let y = title;
  for (const [i, line] of lines.entries()) {
    y = title + Math.round(i * titleSize * NEXT_TITLE_LINE);
    put(g, line, x, y, roman(titleSize), WINTER_NIGHT.words, isCentred);
  }
  y += name[0];
  if (handle) {
    // In the wide shape the symbol stands beside the words, and a very wide handle would run under it.
    const room = isCentred ? widestName : Math.min(widestName, box[0] - NAME_TO_SYMBOL - x);
    let size = name[1];
    g.font = roman(size);
    while (size > 1 && g.measureText(handle).width > room) g.font = roman(--size);
    put(g, handle, x, y, roman(size), WINTER_NIGHT.words, isCentred);
  }
  put(g, countLine(ratings.length), x, y + count[0], roman(count[1]), WINTER_NIGHT.words, isCentred);
  drawCredit(g, shape);
  if (hasMark) drawMark(g, dial, shape);
}

/** A painting by Harald Sohlberg with the symbol of the rank in gold. Only the symbol of Tourist is not gold. */
export const winterNight: Poster = {
  id: 'winter-night',
  name: 'Winter Night',
  parts: ['handle', 'mark'],
  isPainting: true,
  fits: ({ rank }) => rank.id in WINTER_SHAPES.post.ranks,
  draw,
};
