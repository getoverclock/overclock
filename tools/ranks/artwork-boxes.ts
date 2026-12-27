import { execFileSync } from 'node:child_process';

import { PNG } from 'pngjs';

type Box = readonly [x: number, y: number, width: number, height: number];

/** Pixels for one unit of the drawing. */
const SCALE = 5;
/** Under this opacity a pixel is the soft edge of a shadow and does not count. */
const VISIBLE = 40;

/** The artwork of one drawing in its own units, as [left, top, right, bottom]. */
function edges(svg: string): readonly [number, number, number, number] {
  const png = execFileSync('rsvg-convert', ['--width', String(136 * SCALE)], { input: svg, maxBuffer: 2 ** 26 });
  const { width, height, data } = PNG.sync.read(png);
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if ((data[(y * width + x) * 4 + 3] ?? 0) <= VISIBLE) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
    }
  return [left / SCALE - 4, top / SCALE - 4, right / SCALE - 4, bottom / SCALE - 4];
}

/**
 * The box around the artwork of the dark and the light drawing together, in whole units and centred on the shield. A
 * large or compact box is at least 112 high, so the shield of a low rank is not drawn larger than that of a high one.
 */
export function artworkBox(dark: string, light: string, form: string): Box {
  const [a, b] = [edges(dark), edges(light)];
  const x = Math.min(Math.floor(Math.min(a[0], b[0])), 128 - Math.ceil(Math.max(a[2], b[2])));
  const top = Math.floor(Math.min(a[1], b[1]));
  const height = Math.ceil(Math.max(a[3], b[3])) - top;
  const missing = form === 'mini' ? 0 : Math.max(0, 112 - height);
  return [x, top - Math.floor(missing / 2), 128 - 2 * x, height + missing];
}
