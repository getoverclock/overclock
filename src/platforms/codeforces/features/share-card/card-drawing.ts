import type { Tone } from '@/platforms/codeforces/promotion/moment-ranks';

import { type CardFacts, type Poster, type Shape, SHAPES } from './card-model';
import { markPicture, symbolPicture } from './card-pictures';
import { cardFont } from './posters/drawing/lettering';
import { grain, newCanvas } from './posters/drawing/surface';

export interface CardOrder {
  readonly poster: Poster;
  readonly facts: CardFacts;
  readonly photo: HTMLCanvasElement | null;
  readonly shape: Shape;
  readonly tone: Tone;
}

/** The weights are one variable file, but the browser loads it only when a text asks for the face. */
let face: Promise<unknown> | null = null;

/** The card `scale` times as large as its own pixels. */
export async function drawCard(
  { poster, facts, photo, shape, tone }: CardOrder,
  scale: number,
): Promise<HTMLCanvasElement> {
  face ??= document.fonts.load(cardFont(40, 800));
  const [symbol, symbolBefore, mark] = await Promise.all([
    symbolPicture(facts.rank, tone),
    facts.before ? symbolPicture(facts.before, tone) : null,
    markPicture(),
    face,
  ]);
  const [width, height] = SHAPES[shape];
  const [canvas, g] = newCanvas(Math.round(width * scale), Math.round(height * scale));
  g.scale(canvas.width / width, canvas.height / height);
  await poster.draw(g, { facts, art: { symbol, symbolBefore, photo, mark }, shape, tone });
  if (!poster.isPainting) grain(g, 0.028);
  return canvas;
}

/** Twice the size of the card, so it stays sharp when a place makes it smaller by its own steps. */
const FILE_SCALE = 2;
/** Above this many bytes some places squeeze a picture again, so it is saved as a JPEG instead. */
const LARGEST_PNG = 3_000_000;
const JPEG_QUALITY = 0.92;

const encoded = (canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('The picture could not be written'));
      },
      type,
      quality,
    );
  });

/** The clipboard of a browser takes PNG only. */
export const cardForClipboard = async (order: CardOrder): Promise<Blob> =>
  encoded(await drawCard(order, FILE_SCALE), 'image/png');

export async function cardForDisk(order: CardOrder): Promise<File> {
  const canvas = await drawCard(order, FILE_SCALE);
  const png = await encoded(canvas, 'image/png');
  const [blob, end] =
    png.size > LARGEST_PNG ? [await encoded(canvas, 'image/jpeg', JPEG_QUALITY), 'jpg'] : [png, 'png'];
  const name = `${order.facts.rank.id}-${order.shape}.${end}`;
  return new File([blob], name, { type: blob.type });
}
