import { el, svg } from '@/core/dom/create-element';
import type { GraphRank } from '@/platforms/codeforces/rating-graph/model';
import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';

import { cardPictureUrl, hasRankPicture } from './rank-picture';

type EmblemForm = 'full' | 'compact' | 'mini';

/** The part of a drawing that holds the artwork, in units of the drawing. */
type ArtworkBox = readonly [x: number, y: number, width: number, height: number];

/** Every file under `public/ranks/` is drawn on this square. */
const DRAWING: ArtworkBox = [-4, -4, 136, 136];

/**
 * The full and compact boxes are at least 112 high, so the shield of a rank without wings is not drawn larger than the
 * shield of a higher rank.
 */
const ARTWORK_BOXES = {
  unrated: { full: [36, 4, 56, 112], compact: [35, 4, 58, 112], mini: [19, 4, 90, 120] },
  newbie: { full: [37, 4, 54, 112], compact: [35, 4, 58, 112], mini: [19, 4, 90, 120] },
  pupil: { full: [37, 9, 54, 112], compact: [35, 9, 58, 112], mini: [19, 4, 90, 120] },
  specialist: { full: [37, 12, 54, 112], compact: [35, 10, 58, 112], mini: [19, 4, 90, 120] },
  expert: { full: [3, 7, 122, 112], compact: [3, 10, 122, 112], mini: [-1, 15, 130, 97] },
  'candidate-master': { full: [0, -1, 128, 129], compact: [-1, 6, 130, 122], mini: [-1, 15, 130, 97] },
  master: { full: [1, 4, 126, 123], compact: [0, 3, 128, 123], mini: [-1, -2, 130, 120] },
  'international-master': { full: [0, 4, 128, 119], compact: [0, 3, 128, 121], mini: [-1, -2, 130, 122] },
  grandmaster: { full: [0, 0, 128, 127], compact: [0, -2, 128, 128], mini: [-1, -2, 130, 120] },
  'international-grandmaster': { full: [0, 0, 128, 123], compact: [0, -2, 128, 126], mini: [-1, -2, 130, 122] },
  'legendary-grandmaster': { full: [0, 0, 128, 127], compact: [0, -2, 128, 130], mini: [-1, -2, 130, 121] },
  tourist: { full: [-1, -4, 130, 128], compact: [-1, -4, 130, 128], mini: [8, -3, 112, 132] },
} as const satisfies Readonly<Record<string, Readonly<Record<EmblemForm, ArtworkBox>>>>;

type EmblemId = keyof typeof ARTWORK_BOXES;

/** Codeforces gives the title Tourist from here on. It has its own emblem and no rank of its own: bands stay Legendary. */
export const TOURIST_RATING = 4000;

const isEmblemId = (id: string): id is EmblemId => id in ARTWORK_BOXES;

const emblemId = (rank: GraphRank | null, rating: number): EmblemId => {
  if (rating >= TOURIST_RATING) return 'tourist';
  return rank && isEmblemId(rank.id) ? rank.id : 'unrated';
};

type Tone = 'dark' | 'light';

interface EmblemOptions {
  readonly trim?: boolean;
  readonly rating?: number;
}

function drawingOf(rank: GraphRank | null, size: number, { trim = false, rating = 0 }: EmblemOptions) {
  const form: EmblemForm = size >= 64 ? 'full' : size > 28 ? 'compact' : 'mini';
  const id = emblemId(rank, rating);
  const box = trim ? ARTWORK_BOXES[id][form] : DRAWING;
  const address = (tone: Tone): string =>
    `${extensionUrl(`/ranks/${id}-${form}-${tone}.svg`)}#svgView(viewBox(${box.join(',')}))`;
  return { form, id, box, address };
}

/**
 * Requests the drawing of an emblem that comes to the page a little later, so it is there when its place is. A hidden
 * emblem asks for it: Chrome loads an `Image` or a preload link of a content script a second time for the stylesheet.
 */
export function requestRankEmblem(rank: GraphRank | null, size: number, options: EmblemOptions = {}): void {
  // Classic shows no emblem. It has a page tone too, so only the class of our looks tells it apart.
  if (!document.documentElement.classList.contains('oc-skin')) return;
  const early = rankEmblem(rank, size, options);
  early.classList.add('oc-emblem-early');
  document.documentElement.append(early);
  window.addEventListener(
    'load',
    () => {
      early.remove();
    },
    { once: true },
  );
}

/** The picture of the 3D model for screens of 2x and up. It fills the same square as the drawing, past the cut box. */
function pictureStyle(id: EmblemId, [x, y, width, height]: ArtworkBox): Record<string, string> {
  const [left, top, side] = DRAWING;
  const inset = [
    (top - y) / height,
    (x + width - left - side) / width,
    (y + height - top - side) / height,
    (left - x) / width,
  ];
  return {
    '--oc-emblem-picture-on-dark': `url("${cardPictureUrl(id, 'dark')}")`,
    '--oc-emblem-picture-on-light': `url("${cardPictureUrl(id, 'light')}")`,
    '--oc-emblem-picture-inset': inset.map((part) => `${(part * 100).toFixed(3)}%`).join(' '),
  };
}

/**
 * The emblem of a Codeforces rank, or of an unrated person for `null`. The size picks the drawing: full from 64 px,
 * compact down to 29 px, and mini under that. `trim` cuts the empty space around the artwork, so `size` is the height
 * of the artwork itself. `rating` is the rating of the one person the emblem stands for.
 *
 * The drawings are files, not inline: a full one is up to 60 KB, and its light differs between dark and light pages.
 */
export function rankEmblem(rank: GraphRank | null, size: number, options: EmblemOptions = {}): HTMLElement {
  const { form, id, box, address } = drawingOf(rank, size, options);
  const isPictured = form === 'full' && hasRankPicture(id);
  return el('span', {
    class: 'oc-emblem',
    'aria-hidden': 'true',
    'data-oc-emblem': id,
    'data-oc-emblem-form': form,
    ...(isPictured && { 'data-oc-emblem-picture': '' }),
    style: {
      '--oc-emblem-on-dark': `url("${address('dark')}")`,
      '--oc-emblem-on-light': `url("${address('light')}")`,
      '--oc-emblem-height': `${String(size)}px`,
      aspectRatio: `${String(box[2])} / ${String(box[3])}`,
      ...(isPictured && pictureStyle(id, box)),
    },
  });
}

/** A columned building, the mark of an organization that ships no logo. */
export function institutionGlyph(size: number): SVGSVGElement {
  return svg(
    'svg',
    { class: 'oc-institution-glyph', viewBox: '0 0 48 48', width: size, height: size, 'aria-hidden': 'true' },
    [
      svg('path', { d: 'M6 15.5L24 5L42 15.5Z' }),
      svg('path', { class: 'oc-institution-glyph-cut', d: 'M14.5 13.2L24 7.7L33.5 13.2Z' }),
      svg('rect', { x: 8, y: 17, width: 32, height: 3, rx: 1 }),
      ...[11, 18.5, 26, 33.5].map((x) => svg('rect', { x, y: 21.5, width: 3.5, height: 14, rx: 1 })),
      svg('rect', { x: 8, y: 37, width: 32, height: 3, rx: 1 }),
      svg('rect', { x: 5, y: 41, width: 38, height: 3, rx: 1 }),
    ],
  );
}
