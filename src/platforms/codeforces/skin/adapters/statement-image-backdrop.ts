import type { SkinAdapter } from './adapter';

const SAMPLE_SIDE = 64;
const TRANSPARENT_SHARE = 0.05;
const DARK_INK_SHARE = 0.25;
const DARK_LUMINANCE = 96;
const LOW_CHROMA = 32;
const GREY_INK_SHARE = 0.97;

/**
 * What a dark page does with a picture: 'invert' when its dark ink is only grey or black, 'tile' when it holds color
 * too, or when its pixels cannot be read and its format may be transparent, 'none' for any other.
 */
export type InkTreatment = 'none' | 'invert' | 'tile';

const decided = new Map<string, InkTreatment>();

/** Reads the treatment from RGBA pixels: dark ink on a transparent ground needs one. */
export function readInkTreatment(pixels: Uint8ClampedArray): InkTreatment {
  let clear = 0;
  let ink = 0;
  let darkInk = 0;
  let greyInk = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if ((pixels[i + 3] ?? 0) < 128) {
      clear++;
      continue;
    }
    ink++;
    const [red, green, blue] = [pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0];
    if (0.2126 * red + 0.7152 * green + 0.0722 * blue < DARK_LUMINANCE) darkInk++;
    if (Math.max(red, green, blue) - Math.min(red, green, blue) <= LOW_CHROMA) greyInk++;
  }
  if (ink === 0 || clear / (clear + ink) <= TRANSPARENT_SHARE || darkInk / ink <= DARK_INK_SHARE) return 'none';
  return greyInk / ink >= GREY_INK_SHARE ? 'invert' : 'tile';
}

/**
 * The treatment of a loaded image. Undefined when the pixels cannot be read (a cross-origin image without CORS).
 */
function sampleInk(image: HTMLImageElement): InkTreatment | undefined {
  const scale = Math.min(1, SAMPLE_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return undefined;
  try {
    context.drawImage(image, 0, 0, width, height);
    return readInkTreatment(context.getImageData(0, 0, width, height).data);
  } catch {
    return undefined;
  }
}

/** When the pixels cannot be read: a tile is safe for any ink, so a format that can hold transparency gets one. */
function treatmentOfUnknown(source: string): InkTreatment {
  return /\.(?:jpe?g)(?:[?#]|$)/i.test(source) ? 'none' : 'tile';
}

function mark(image: HTMLImageElement, treatment: InkTreatment): void {
  if (treatment === 'none') delete image.dataset.ocDarkInk;
  else image.dataset.ocDarkInk = treatment;
}

function decide(image: HTMLImageElement): void {
  const source = image.currentSrc || image.src;
  const known = decided.get(source);
  if (known !== undefined) {
    mark(image, known);
    return;
  }
  const direct = sampleInk(image);
  if (direct !== undefined) {
    decided.set(source, direct);
    mark(image, direct);
    return;
  }
  const copy = new Image();
  copy.crossOrigin = 'anonymous';
  copy.addEventListener(
    'load',
    () => {
      const treatment = sampleInk(copy) ?? treatmentOfUnknown(source);
      decided.set(source, treatment);
      mark(image, treatment);
    },
    { once: true },
  );
  copy.addEventListener(
    'error',
    () => {
      const treatment = treatmentOfUnknown(source);
      decided.set(source, treatment);
      mark(image, treatment);
    },
    { once: true },
  );
  copy.src = source;
}

/** Marks statement and post images that are dark ink on a transparent ground, so a dark page can invert them or give them a light tile. */
export const statementImageBackdrop: SkinAdapter = {
  name: 'statement-image-backdrop',
  selector: ".problem-statement img, .ttypography img, div._logo_div > img[src*='itmo_small']",
  reason:
    'Statement and post images are drawn for a white page; whether one is dark ink on a transparent ground, and so vanishes on a dark page, shows only in its pixels.',
  looks: 'skinned',
  adapt(element) {
    if (!(element instanceof HTMLImageElement)) return;
    if (element.complete && element.naturalWidth > 0) decide(element);
    else
      element.addEventListener(
        'load',
        () => {
          decide(element);
        },
        { once: true },
      );
  },
  revert(element) {
    delete element.dataset.ocDarkInk;
  },
};
