import { faded, WHITE } from './color';
import { gradient, layer, newCanvas } from './surface';

/** Where the person moved the photo: `zoom` 1 shows the most of it, `x` and `y` go from -1 to 1. */
export interface PhotoCrop {
  readonly zoom: number;
  readonly x: number;
  readonly y: number;
}

/** Where a face probably is, as shares of the width and the height, and whether the photo has clear ground. */
interface PhotoFacts {
  readonly x: number;
  readonly y: number;
  readonly isCutout: boolean;
}

const LOOK_SIDE = 48;
const CLEAR_SHARE = 0.06;
const LOWEST_FOCUS = 0.6;
const known = new WeakMap<HTMLCanvasElement, PhotoFacts>();

/** Finds the focus of a photo: detail, and skin tones with detail, which a sunset has not, both worth more in the upper part, where faces mostly are. */
function studyPhoto(photo: HTMLCanvasElement): PhotoFacts {
  const before = known.get(photo);
  if (before) return before;
  const scale = LOOK_SIDE / Math.max(photo.width, photo.height);
  const [small, g] = newCanvas(photo.width * scale, photo.height * scale);
  const { width, height } = small;
  g.drawImage(photo, 0, 0, width, height);
  const facts = focusOf(g.getImageData(0, 0, width, height));
  known.set(photo, facts);
  return facts;
}

/** The focus of the pixels, apart from the canvas so that a test can ask it. */
export function focusOf({ data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>): PhotoFacts {
  const pixel = (x: number, y: number): readonly [r: number, g: number, b: number, a: number] => {
    const at = (y * width + x) * 4;
    return [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0, data[at + 3] ?? 0];
  };
  const light = (x: number, y: number): number => {
    const [r, g, b, a] = pixel(x, y);
    return ((0.3 * r + 0.59 * g + 0.11 * b) * a) / 255;
  };
  let [sumX, sumY, sum, clear] = [0, 0, 0, 0];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixel(x, y);
      if (a < 128) clear++;
      if (x === 0 || y === 0) continue;
      const edge = Math.abs(light(x, y) - light(x - 1, y)) + Math.abs(light(x, y) - light(x, y - 1));
      const isSkin = a > 128 && r > 70 && r > g * 1.08 && g > b * 0.98 && r - b > 24 && r - b < 150;
      const upperPart = (1 - 0.65 * (y / height)) ** 2;
      const worth = ((edge * 0.35 + (isSkin && edge > 6 ? 26 : 0)) * upperPart) ** 2;
      sumX += worth * x;
      sumY += worth * y;
      sum += worth;
    }
  const isCutout = clear / (width * height) > CLEAR_SHARE;
  return sum < 1
    ? { x: 0.5, y: 0.42, isCutout }
    : { x: sumX / sum / width, y: Math.min(LOWEST_FOCUS, sumY / sum / height), isCutout };
}

interface CropOptions {
  /** Where the focus comes to stand in the box, as shares. */
  readonly face?: number;
  readonly head?: number;
}

/** The part of a photo that fills a box. Zoom 1 shows the most of it. */
export function cropOf(
  size: { readonly width: number; readonly height: number },
  focus: { readonly x: number; readonly y: number },
  box: { readonly width: number; readonly height: number },
  { zoom, x, y }: PhotoCrop,
  { face = 0.5, head = 0.44 }: CropOptions = {},
): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  const scale = Math.max(box.width / size.width, box.height / size.height) * zoom;
  const [width, height] = [box.width / scale, box.height / scale];
  const inside = (at: number, room: number): number => Math.max(0, Math.min(room, at));
  return {
    x: inside((focus.x - x * 0.5) * size.width - width * face, size.width - width),
    y: inside((focus.y - y * 0.5) * size.height - height * head, size.height - height),
    width,
    height,
  };
}

/** The most card pixels that one pixel of a photo may fill before the photo looks soft in a file of double size. */
const SHARPEST = 2.6;

/** Draws the photo so that it fills the box. The caller sets the clip or the mask. The photo itself is never changed. */
export function drawPhoto(
  g: CanvasRenderingContext2D,
  photo: HTMLCanvasElement,
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  crop: PhotoCrop,
  options?: CropOptions,
): void {
  const part = cropOf(photo, studyPhoto(photo), box, crop, options);
  g.drawImage(photo, part.x, part.y, part.width, part.height, box.x, box.y, box.width, box.height);
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** How much of the photo fades out at each edge, as a share of its box. An edge at the edge of the card has no fade. */
interface Fades {
  readonly left?: number;
  readonly right?: number;
  readonly top?: number;
  readonly bottom?: number;
}

/** The largest side at which a photo still looks sharp on a card. */
export const sharpSide = (photo: HTMLCanvasElement): number => Math.min(photo.width, photo.height) * SHARPEST;

/** A blended photo may be this much larger than {@link sharpSide}: it has no hard edge that shows the softness. */
const MOST_ENLARGED = 1.5;
const LOOSE_FADE = 0.24;
const FADE_STEPS = 8;

/** Under this many pixels a photo is a small patch on every card. */
const LEAST_PIXELS = 160;
export const isTooSmallToBlend = ({ width, height }: { readonly width: number; readonly height: number }): boolean =>
  Math.min(width, height) < LEAST_PIXELS;

/** Most photos of Codeforces have a side of 300 px and look good, so only a smaller one gets the hint. */
const SOFT_UNDER = 200;
export const looksSoft = ({ width, height }: { readonly width: number; readonly height: number }): boolean =>
  Math.max(width, height) < SOFT_UNDER;

const WHITE_FROM = 236;
const WHITE_GROUND_SHARE = 0.12;
const SOFT_ROUNDS = 16;
const grounds = new WeakMap<HTMLCanvasElement, HTMLCanvasElement | null>();

/**
 * The white ground behind a person: white that reaches the upper edge or a side of the photo without a break. White in a
 * face or on a shirt does not count. 0 is the person and 255 is far away from them, so a colour in it has no outline.
 */
export function whiteGroundOf({
  data,
  width,
  height,
}: Pick<ImageData, 'data' | 'width' | 'height'>): Uint8Array | null {
  const isWhite = (at: number): boolean =>
    Math.min(data[at * 4] ?? 0, data[at * 4 + 1] ?? 0, data[at * 4 + 2] ?? 0) >= WHITE_FROM && data[at * 4 + 3] === 255;
  const ground = new Uint8Array(width * height);
  const next: number[] = [];
  const visit = (x: number, y: number): void => {
    const at = y * width + x;
    if (x < 0 || y < 0 || x >= width || y >= height || ground[at] || !isWhite(at)) return;
    ground[at] = 1;
    next.push(at);
  };
  for (let x = 0; x < width; x++) visit(x, 0);
  for (let y = 0; y < height * 0.6; y++) for (const x of [0, width - 1]) visit(x, y);
  for (let at = next.pop(); at !== undefined; at = next.pop()) {
    const [x, y] = [at % width, Math.floor(at / width)];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const)
      visit(x + dx, y + dy);
  }
  if (ground.reduce((sum, is) => sum + is, 0) / ground.length < WHITE_GROUND_SHARE) return null;
  // Each round takes one more ring of pixels around the person away, so the sum grows with the distance.
  const distance = new Uint8Array(ground.length);
  let left = ground;
  for (let round = 0; round < SOFT_ROUNDS; round++) {
    const before = left;
    left = before.map((is, at) => {
      const [x, y] = [at % width, Math.floor(at / width)];
      const isOpen = (dx: number, dy: number): boolean =>
        x + dx < 0 || y + dy < 0 || x + dx >= width || y + dy >= height || before[at + dx + dy * width] === 1;
      const isNear = isOpen(1, 0) && isOpen(-1, 0) && isOpen(0, 1) && isOpen(0, -1);
      const isRound = round % 2 === 0 || (isOpen(1, 1) && isOpen(-1, 1) && isOpen(1, -1) && isOpen(-1, -1));
      return is && isNear && isRound ? 1 : 0;
    });
    left.forEach((is, at) => {
      distance[at] = (distance[at] ?? 0) + is;
    });
  }
  return distance.map((rounds) => Math.round((rounds / SOFT_ROUNDS) * 255));
}

/** The white ground of a photo as a mask, small and soft. */
function whiteGround(photo: HTMLCanvasElement): HTMLCanvasElement | null {
  const known = grounds.get(photo);
  if (known !== undefined) return known;
  const scale = (LOOK_SIDE * 2) / Math.max(photo.width, photo.height);
  const [mask, g] = newCanvas(photo.width * scale, photo.height * scale);
  g.drawImage(photo, 0, 0, mask.width, mask.height);
  const pixels = g.getImageData(0, 0, mask.width, mask.height);
  const ground = whiteGroundOf(pixels);
  ground?.forEach((strength, at) => {
    pixels.data[at * 4 + 3] = strength;
  });
  if (ground) g.putImageData(pixels, 0, 0);
  const found = ground && mask;
  grounds.set(photo, found);
  return found;
}

/** A side that is only a little too long for the photo is filled all the same. */
const NEARLY = 1.2;

/** The box, or the part of it that the photo has pixels for, in the middle of its height. */
function boxFor(photo: HTMLCanvasElement, box: Box, side: number): Box {
  const most = SHARPEST * MOST_ENLARGED;
  const fit = (length: number, pixels: number): number => (length <= pixels * most * NEARLY ? length : pixels * most);
  const [width, height] = [fit(box.width, photo.width), fit(box.height, photo.height)];
  return { x: box.x + (box.width - width) * side, y: box.y + (box.height - height) / 2, width, height };
}

/**
 * Lays the photo into the ground of the card: only its edges fade, the picture itself stays as it is. `side` is where a
 * photo with few pixels stands in the box, from 0 for the left to 1 for the right. A white ground behind the person takes
 * the colour `tint`; the person never does.
 */
export function blendPhoto(
  g: CanvasRenderingContext2D,
  photo: HTMLCanvasElement,
  room: Box,
  crop: PhotoCrop,
  fades: Fades,
  { side = 0.5, tint, ...options }: CropOptions & { readonly side?: number; readonly tint: string },
): void {
  const box = boxFor(photo, room, side);
  const { x, y, width, height } = box;
  const [isNarrow, isLow] = [width < room.width, height < room.height];
  const share = (fade = 0, isLoose = false): number => (isLoose ? Math.max(LOOSE_FADE, fade) : fade);
  layer(g, (sheet) => {
    drawPhoto(sheet, photo, box, crop, options);
    const ground = whiteGround(photo);
    if (ground)
      layer(
        sheet,
        (color) => {
          const part = cropOf(photo, studyPhoto(photo), box, crop, options);
          const scale = ground.width / photo.width;
          color.drawImage(
            ground,
            part.x * scale,
            part.y * scale,
            part.width * scale,
            part.height * scale,
            x,
            y,
            width,
            height,
          );
          color.globalCompositeOperation = 'source-in';
          color.fillStyle = tint;
          color.fillRect(x, y, width, height);
        },
        { mode: 'multiply', alpha: 0.5, blur: height * 0.02 },
      );
    sheet.globalCompositeOperation = 'destination-in';
    const mask = (fade: number, x0: number, y0: number, x1: number, y1: number): void => {
      if (!fade) return;
      sheet.fillStyle = gradient(
        sheet,
        x0,
        y0,
        x0 + (x1 - x0) * fade,
        y0 + (y1 - y0) * fade,
        Array.from({ length: FADE_STEPS + 1 }, (_, i) => {
          const at = i / FADE_STEPS;
          return [at, faded(WHITE, at * at * (3 - 2 * at))] as const;
        }),
      );
      sheet.fillRect(x, y, width, height);
    };
    mask(share(fades.left, isNarrow), x, 0, x + width, 0);
    mask(share(fades.right, isNarrow), x + width, 0, x, 0);
    mask(share(fades.top, isLow), 0, y, 0, y + height);
    mask(share(fades.bottom, isLow), 0, y + height, 0, y);
  });
}
