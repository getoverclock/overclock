import type { RankPalette } from './color';
import { WHITE } from './color';
import { glow, layer, newCanvas, type Size } from './surface';

type Context = CanvasRenderingContext2D;

/** Where a symbol stands on the card, in card pixels. */
interface Standing {
  readonly image: HTMLCanvasElement;
  /** The corner and the side of the whole square picture. */
  readonly x: number;
  readonly y: number;
  readonly side: number;
  /** The solid part of the symbol: its middle and its size. */
  readonly middleX: number;
  readonly middleY: number;
  readonly width: number;
  readonly height: number;
}

interface SolidPart {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const solidParts = new WeakMap<HTMLCanvasElement, SolidPart>();

/** The part of a picture that is not clear and not a halo, as shares of its side. */
export function solidPart(image: HTMLCanvasElement): SolidPart {
  const known = solidParts.get(image);
  if (known) return known;
  const n = 160;
  const [, g] = newCanvas(n, n);
  g.drawImage(image, 0, 0, n, n);
  const { data } = g.getImageData(0, 0, n, n);
  let [left, top, right, bottom] = [n, n, 0, 0];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if ((data[(y * n + x) * 4 + 3] ?? 0) <= 225) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  const part =
    right > left
      ? { x: left / n, y: top / n, width: (right - left) / n, height: (bottom - top) / n }
      : { x: 0, y: 0, width: 1, height: 1 };
  solidParts.set(image, part);
  return part;
}

/** The symbol as large as it fits into `width` by `height`, its middle at `x`, `y`. */
function standAt(image: HTMLCanvasElement, x: number, y: number, width: number, height: number): Standing {
  const part = solidPart(image);
  const side = Math.min(width / part.width, height / part.height);
  return {
    image,
    side,
    x: x - (part.x + part.width / 2) * side,
    y: y - (part.y + part.height / 2) * side,
    middleX: x,
    middleY: y,
    width: part.width * side,
    height: part.height * side,
  };
}

const RAY_SCALE = 0.4;
const RAY_COPIES = 56;
const RAY_REACH = 2.2;

/** Light that streams past the symbol: its outline, drawn larger and larger from the lamp behind it. */
function rays(g: Context, [width, height]: Size, at: Standing, color: string, strength: number): void {
  const [w, h] = [width * RAY_SCALE, height * RAY_SCALE];
  const [outline, o] = newCanvas(w, h);
  o.scale(RAY_SCALE, RAY_SCALE);
  o.drawImage(at.image, at.x, at.y, at.side, at.side);
  o.globalCompositeOperation = 'source-in';
  o.fillStyle = WHITE;
  o.fillRect(0, 0, width, height);
  const [light, l] = newCanvas(w, h);
  l.globalCompositeOperation = 'lighter';
  const [lampX, lampY] = [at.middleX * RAY_SCALE, (at.middleY + at.height * 0.12) * RAY_SCALE];
  for (let i = 0; i < RAY_COPIES; i++) {
    const share = i / RAY_COPIES;
    const zoom = 1 + (RAY_REACH - 1) * share * share;
    l.globalAlpha = 0.085 * (1 - share) ** 1.5;
    l.setTransform(zoom, 0, 0, zoom, lampX * (1 - zoom), lampY * (1 - zoom));
    l.drawImage(outline, 0, 0);
  }
  l.setTransform(1, 0, 0, 1, 0, 0);
  l.globalAlpha = 1;
  l.globalCompositeOperation = 'source-in';
  l.fillStyle = color;
  l.fillRect(0, 0, w, h);
  g.save();
  g.globalCompositeOperation = 'screen';
  g.globalAlpha = strength;
  g.filter = 'blur(3px)';
  g.drawImage(light, -14, -14, width + 28, height + 28);
  g.restore();
}

interface SymbolLight {
  readonly lamp?: number;
  readonly rays?: number;
  readonly shade?: number;
}

/** The symbol of a rank with its lamp, its rays and its shadow. */
export function drawSymbol(
  g: Context,
  card: Size,
  palette: RankPalette,
  image: HTMLCanvasElement,
  [x, y, width, height]: readonly [x: number, y: number, width: number, height: number],
  { lamp = 0.8, rays: rayLight = 0.8, shade = 0.6 }: SymbolLight = {},
): void {
  const at = standAt(image, x, y, width, height);
  const put = (sheet: Context): void => {
    sheet.drawImage(image, at.x, at.y, at.side, at.side);
  };
  if (lamp) {
    glow(g, x, y, at.width * 1.15, palette.at(0.6), 0.75 * lamp, { mode: 'screen' });
    glow(g, x, y - at.height * 0.05, at.width * 0.6, palette.at(0.8, 0.7), 0.5 * lamp, { mode: 'screen' });
  }
  // The rays of a plain shield would be a box of light.
  if (rayLight && at.width / at.height >= 0.72) rays(g, card, at, palette.at(0.68, 0.95), rayLight);
  if (shade)
    layer(
      g,
      (sheet) => {
        sheet.save();
        sheet.translate(0, at.height * 0.07);
        put(sheet);
        sheet.restore();
        sheet.globalCompositeOperation = 'source-in';
        sheet.fillStyle = palette.at(0.1, 0.5);
        sheet.fillRect(0, 0, ...card);
      },
      { blur: at.width * 0.03, alpha: shade },
    );
  put(g);
}
