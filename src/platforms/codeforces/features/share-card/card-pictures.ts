import logo from '@/assets/logo/48.svg?raw';
import type { MomentRank, Tone } from '@/platforms/codeforces/promotion/moment-ranks';
import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';
import { askCodeforces } from '@/platforms/codeforces/request-pace';
import { loadRankPicture } from '@/platforms/codeforces/ui/rank-picture';

import { newCanvas } from './posters/drawing/surface';
import winterMarkDrawing from './posters/winter-night-mark.svg?raw';

const SYMBOL_SIDE = 1400;
const MARK_SIDE = 256;
/** A profile photo of Codeforces is at most 300 px; a file from the computer may be a large photograph. */
const LARGEST_PHOTO = 1400;

const kept = new Map<string, Promise<HTMLCanvasElement>>();
const once = (key: string, load: () => Promise<HTMLCanvasElement>): Promise<HTMLCanvasElement> => {
  const known = kept.get(key);
  if (known) return known;
  const loading = load();
  kept.set(key, loading);
  // A picture that failed may be there at the next press.
  loading.catch(() => kept.delete(key));
  return loading;
};

/**
 * A drawing as a canvas. The page has another origin than the extension, so an image straight from the address of a
 * file would make the card unreadable; a data address does not.
 */
async function drawingAsCanvas(markup: string, side: number): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  await image.decode();
  const [canvas, g] = newCanvas(side, side);
  g.drawImage(image, 0, 0, side, side);
  return canvas;
}

async function extensionFile(path: string): Promise<Response> {
  const response = await fetch(extensionUrl(path));
  if (!response.ok) throw new Error(`${path} did not load`);
  return response;
}

/** The picture of the 3D model where a rank has one, else its drawing. Both stand on the same square. */
export const symbolPicture = (rank: MomentRank, tone: Tone): Promise<HTMLCanvasElement> => {
  const path = `/ranks/${rank.id}-full-${tone}.svg`;
  return once(path, async () => {
    const picture = await loadRankPicture(rank.id);
    return picture ? fileAsCanvas(picture) : drawingAsCanvas(await (await extensionFile(path)).text(), SYMBOL_SIDE);
  });
};

export const markPicture = (): Promise<HTMLCanvasElement> => once('mark', () => drawingAsCanvas(logo, MARK_SIDE));

/** The outline of the mark in the pale blue of Winter Night. */
export const winterMark = (): Promise<HTMLCanvasElement> =>
  once('winter-mark', () => drawingAsCanvas(winterMarkDrawing, MARK_SIDE));

/** A picture of the package in its full size, read at the first use. */
export const packagePicture = (path: string): Promise<HTMLCanvasElement> =>
  once(path, async () => fileAsCanvas(await (await extensionFile(path)).blob(), Infinity));

export const gildedSymbol = ({ id }: MomentRank): Promise<HTMLCanvasElement> =>
  packagePicture(`/share-pictures/gold-${id}.avif`);

const faces = new Map<string, Promise<void>>();

/** A face that only a picture uses. A missing file is an error here; a stylesheet would write in another face. */
export function letterFace(family: string, path: string, look: FontFaceDescriptors): Promise<void> {
  const known = faces.get(path);
  if (known) return known;
  const loading = (async () => {
    const face = new FontFace(family, await (await extensionFile(path)).arrayBuffer(), look);
    document.fonts.add(await face.load());
  })();
  faces.set(path, loading);
  loading.catch(() => faces.delete(path));
  return loading;
}

/** A picture as a canvas, never larger than a card needs. It is only made smaller, never changed. */
export async function fileAsCanvas(file: Blob, largest = LARGEST_PHOTO): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, largest / Math.max(bitmap.width, bitmap.height));
  const [canvas, g] = newCanvas(bitmap.width * scale, bitmap.height * scale);
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** The person's photo from Codeforces, asked for once and without cookies, after the press that opens the window. */
export const profilePhoto = (url: string): Promise<HTMLCanvasElement> =>
  once(url, () =>
    askCodeforces(url, { askedBy: 'press', credentials: 'omit', part: 'picture' }, async (response) => {
      if (!response.ok) throw new Error(`The photo answered ${String(response.status)}`);
      return fileAsCanvas(await response.blob());
    }),
  );
