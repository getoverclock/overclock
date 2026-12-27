import { faded } from './color';

type Context = CanvasRenderingContext2D;
export type Size = readonly [width: number, height: number];
type Stops = readonly (readonly [at: number, color: string])[];

export function newCanvas(width: number, height: number): readonly [HTMLCanvasElement, Context] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  const g = canvas.getContext('2d');
  if (!g) throw new Error('This browser gives no canvas to draw on');
  g.imageSmoothingQuality = 'high';
  return [canvas, g];
}

export function gradient(g: Context, x0: number, y0: number, x1: number, y1: number, stops: Stops): CanvasGradient {
  const fill = g.createLinearGradient(x0, y0, x1, y1);
  for (const [at, color] of stops) fill.addColorStop(at, color);
  return fill;
}

const GLOW_FALL = [
  [0, 1],
  [0.18, 0.72],
  [0.4, 0.32],
  [0.68, 0.08],
  [1, 0],
] as const;

interface GlowOptions {
  /** The height as a share of the width. */
  readonly flat?: number;
  readonly mode?: GlobalCompositeOperation;
}

/** A soft round light. */
export function glow(
  g: Context,
  x: number,
  y: number,
  radius: number,
  color: string,
  strength: number,
  { flat = 1, mode = 'source-over' }: GlowOptions = {},
): void {
  g.save();
  g.globalCompositeOperation = mode;
  g.translate(x, y);
  g.scale(1, flat);
  const light = g.createRadialGradient(0, 0, 0, 0, 0, radius);
  for (const [at, share] of GLOW_FALL) light.addColorStop(at, faded(color, share * strength));
  g.fillStyle = light;
  g.fillRect(-radius, -radius, 2 * radius, 2 * radius);
  g.restore();
}

interface LayerOptions {
  readonly blur?: number;
  readonly alpha?: number;
  readonly mode?: GlobalCompositeOperation;
}

/** Paints on a sheet of its own first, for masks and blur, then puts it on `g`. Card pixels stay card pixels. */
export function layer(
  g: Context,
  paint: (sheet: Context) => void,
  { blur = 0, alpha = 1, mode = 'source-over' }: LayerOptions = {},
): void {
  const scale = g.getTransform();
  const [canvas, sheet] = newCanvas(g.canvas.width, g.canvas.height);
  sheet.setTransform(scale);
  paint(sheet);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = alpha;
  g.globalCompositeOperation = mode;
  if (blur) g.filter = `blur(${String(blur * scale.a)}px)`;
  g.drawImage(canvas, 0, 0);
  g.restore();
}

/** Fine grain, the same every time, against bands in dark gradients. */
export function grain(g: Context, strength: number): void {
  const side = 256;
  const [canvas, sheet] = newCanvas(side, side);
  const pixels = sheet.createImageData(side, side);
  let seed = 99;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    pixels.data.fill(seed & 1024 ? 255 : 0, i, i + 3);
    pixels.data[i + 3] = ((seed >> 11) & 255) * strength;
  }
  sheet.putImageData(pixels, 0, 0);
  const pattern = g.createPattern(canvas, 'repeat');
  if (!pattern) return;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = pattern;
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  g.restore();
}
