import { WHITE } from './color';

type Context = CanvasRenderingContext2D;
type Align = 'left' | 'center' | 'right';

/** The faces of the systems for the writings that Geist has no letters for. */
const FALLBACK_FACES =
  '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Geeza Pro","Noto Sans Arabic","Kohinoor Devanagari","Nirmala UI","Noto Sans Devanagari",system-ui,sans-serif';
export const CARD_FACE = 'Overclock Geist';
export const cardFont = (size: number, weight: number): string =>
  `${String(weight)} ${String(size)}px "${CARD_FACE}",${FALLBACK_FACES}`;

export interface LetterStyle {
  readonly weight?: number;
  readonly color?: string | CanvasGradient;
  readonly align?: Align;
  /** Space between letters, as a share of the size. */
  readonly spacing?: number;
}

/** The width of `text`, without the space after its last letter. */
export function widthOf(g: Context, text: string, size: number, weight = 600, spacing = 0): number {
  g.save();
  g.font = cardFont(size, weight);
  g.letterSpacing = `${String(spacing * size)}px`;
  const { width } = g.measureText(text);
  g.restore();
  return width - spacing * size;
}

/** The largest size up to `most` at which `text` is at most `width` wide. */
export const sizeToFit = (g: Context, text: string, width: number, most: number, weight = 600, spacing = 0): number =>
  Math.min(most, (width / Math.max(1, widthOf(g, text, 100, weight, spacing))) * 100);

/** Writes `text` on the baseline `y`. The browser orders right to left letters; `align` means the sides of the card. */
export function write(
  g: Context,
  text: string,
  x: number,
  y: number,
  size: number,
  { weight = 600, color = WHITE, align = 'left', spacing = 0 }: LetterStyle = {},
): number {
  const width = widthOf(g, text, size, weight, spacing);
  g.save();
  g.font = cardFont(size, weight);
  g.letterSpacing = `${String(spacing * size)}px`;
  g.fillStyle = color;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.direction = 'ltr';
  g.fillText(text, align === 'center' ? x - width / 2 : align === 'right' ? x - width : x, y);
  g.restore();
  return width;
}

const HAN_OR_KANA = /[\u3400-\u9fff\u3040-\u30ff]/;

/** Breaks `text` into at most `most` lines. The last one ends with an ellipsis when words are left. */
export function wrapped(
  g: Context,
  text: string,
  width: number,
  size: number,
  { weight = 600, most = 2, spacing = 0 }: { weight?: number; most?: number; spacing?: number } = {},
): readonly string[] {
  const breaksAnywhere = HAN_OR_KANA.test(text) && !text.includes(' ');
  const glue = breaksAnywhere ? '' : ' ';
  const isTooWide = (line: string): boolean => widthOf(g, line, size, weight, spacing) > width;
  const lines: string[] = [];
  let line = '';
  for (const word of breaksAnywhere ? Array.from(text) : text.split(' ')) {
    const longer = line ? line + glue + word : word;
    if (line && isTooWide(longer)) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  lines.push(line);
  const hasRest = lines.length > most;
  const cut = (long: string): string => {
    const letters = Array.from(long);
    while (letters.length > 1 && isTooWide(`${letters.join('')}…`)) letters.pop();
    return `${letters.join('').trimEnd()}…`;
  };
  return lines.slice(0, most).map((kept, i) => ((hasRest && i === most - 1) || isTooWide(kept) ? cut(kept) : kept));
}

/** 18342 as "18,342". */
export const grouped = (value: number): string => String(value).replace(/\B(?=(\d{3})+$)/g, ',');
