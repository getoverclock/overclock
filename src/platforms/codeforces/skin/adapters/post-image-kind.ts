import type { SkinAdapter } from './adapter';

const SAMPLE_SIDE = 64;
const NEAR_WHITE = 232;
const OPAQUE = 200;
const DIAGRAM_BORDER_SHARE = 0.9;
const DIAGRAM_WHITE_SHARE = 0.4;
const CLEAR_BORDER_SHARE = 0.5;
const LOW_CHROMA = 32;
const INK_LOW_CHROMA_SHARE = 0.9;

export type PostImageKind = 'diagram' | 'color-on-white' | 'photo';

/**
 * Reads a post image from its pixels (RGBA rows). An image whose border is white or near white and where white covers a
 * large part is drawn on white: 'diagram' when at least 90% of its other opaque pixels are grey or near black (ink),
 * 'color-on-white' when it holds real color (a logo, a color chart). 'photo' otherwise. Undefined when most of the border is transparent: such an image is ink on a
 * clear ground, which the statement-image-backdrop adapter handles.
 */
export function readPostImageKind(pixels: Uint8ClampedArray, width: number, height: number): PostImageKind | undefined {
  let border = 0;
  let borderWhite = 0;
  let borderClear = 0;
  let white = 0;
  let ink = 0;
  let greyInk = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const alpha = pixels[i + 3] ?? 0;
      const isWhite = alpha >= OPAQUE && Math.min(pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0) >= NEAR_WHITE;
      if (isWhite) white++;
      else if (alpha >= OPAQUE) {
        ink++;
        const channels = [pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0];
        if (Math.max(...channels) - Math.min(...channels) <= LOW_CHROMA) greyInk++;
      }
      if (y !== 0 && x !== 0 && y !== height - 1 && x !== width - 1) continue;
      border++;
      if (isWhite) borderWhite++;
      if (alpha < 128) borderClear++;
    }
  }
  if (border === 0) return undefined;
  if (borderClear / border >= CLEAR_BORDER_SHARE) return undefined;
  if (borderWhite / border < DIAGRAM_BORDER_SHARE || white / (width * height) < DIAGRAM_WHITE_SHARE) return 'photo';
  return ink === 0 || greyInk / ink >= INK_LOW_CHROMA_SHARE ? 'diagram' : 'color-on-white';
}

/** The image's kind, or 'photo' when its pixels cannot be read: another origin, or a canvas that refuses. */
function sampleKind(image: HTMLImageElement): PostImageKind | undefined {
  const source = image.currentSrc || image.src;
  if (new URL(source, location.href).origin !== location.origin) return 'photo';
  const scale = Math.min(1, SAMPLE_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return 'photo';
  try {
    context.drawImage(image, 0, 0, width, height);
    return readPostImageKind(context.getImageData(0, 0, width, height).data, width, height);
  } catch {
    return 'photo';
  }
}

const kinds = new Map<string, PostImageKind | undefined>();

function decide(image: HTMLImageElement): void {
  const source = image.currentSrc || image.src;
  const kind = kinds.has(source) ? kinds.get(source) : sampleKind(image);
  kinds.set(source, kind);
  if (kind) image.dataset.ocPostImage = kind;
}

let imagesNearViewport: IntersectionObserver | undefined;

/** Reading an image's pixels costs about 2 ms, so only images near the viewport are read, never all of a page at load. */
function decideImagesThatNearTheViewport(entries: IntersectionObserverEntry[], observer: IntersectionObserver): void {
  for (const entry of entries) {
    if (!entry.isIntersecting || !(entry.target instanceof HTMLImageElement)) continue;
    const image = entry.target;
    observer.unobserve(image);
    if (image.complete && image.naturalWidth > 0) decide(image);
    else
      image.addEventListener(
        'load',
        () => {
          decide(image);
        },
        { once: true },
      );
  }
}

/**
 * Marks each image of a post or comment as a diagram (ink on white), color on white or a photo, so a dark theme can
 * invert a diagram, put color on white on a light tile and frame a photo.
 */
export const postImageKind: SkinAdapter = {
  name: 'post-image-kind',
  selector: '.topic .ttypography img, .comment-table .ttypography img',
  reason: 'Whether a post image is a diagram on a white ground or a photo shows only in its pixels.',
  looks: 'skinned',
  adapt(element) {
    if (!(element instanceof HTMLImageElement)) return;
    imagesNearViewport ??= new IntersectionObserver(decideImagesThatNearTheViewport, { rootMargin: '600px 0px' });
    imagesNearViewport.observe(element);
  },
  revert(element) {
    imagesNearViewport?.unobserve(element);
    delete element.dataset.ocPostImage;
  },
};
