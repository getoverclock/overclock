import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';

import { HUE_ANGLES, unlitColor } from './moment-colors';
import type { MomentRank, Tone } from './moment-ranks';

/**
 * The symbol of a rank as parts that move on their own. This is the one place that knows what a symbol is made of: a
 * file with one `<image data-part>` for each layer of a rendered symbol works the same as a drawn one. Such a layer
 * brings its picture without light in `data-unlit`, because a picture cannot be recoloured here.
 */
export interface RankLayers {
  readonly drawing: SVGSVGElement;
  /** Every part of this name, the unlit one and the lit one on top of it. All parts without a name. */
  all(part?: string): SVGGraphicsElement[];
  /** The lit parts of this name; without a name, each lit part that holds no other. */
  lit(part?: string): SVGGraphicsElement[];
}

/** Before the first rank stands the shield of Newbie without its stone: the outline of Unrated is an empty box here. */
export const rankFileName = (rank: MomentRank, tone: Tone): string =>
  `${rank.id === 'unrated' ? 'newbie' : rank.id}-full-${tone}.svg`;

export async function readRankFile(rank: MomentRank, tone: Tone): Promise<string> {
  const response = await fetch(extensionUrl(`/ranks/${rankFileName(rank, tone)}`));
  if (!response.ok) throw new Error(`The symbol of ${rank.id} did not load`);
  return response.text();
}

export const parseSvg = (text: string): SVGSVGElement =>
  document.importNode(
    new DOMParser().parseFromString(text, 'image/svg+xml').documentElement,
    true,
  ) as Node as SVGSVGElement;

const PAINTS = ['fill', 'stroke', 'stop-color'];

function takeLightOff(drawing: SVGSVGElement, tone: Tone, hue: number): void {
  const mark = [...drawing.querySelectorAll('[data-part="mark"], [data-part="mark"] *')];
  const markPaints = new Set(
    mark.flatMap((node) => PAINTS.map((paint) => /^url\(#(.+)\)$/.exec(node.getAttribute(paint) ?? '')?.[1])),
  );
  for (const node of drawing.querySelectorAll('*'))
    for (const paint of PAINTS) {
      const color = node.getAttribute(paint);
      if (!color?.startsWith('#')) continue;
      const isMark = mark.includes(node) || markPaints.has(node.parentElement?.id);
      node.setAttribute(paint, unlitColor(color, tone, hue, isMark));
    }
  for (const image of drawing.querySelectorAll('image')) {
    const { unlit } = image.dataset;
    if (!unlit) throw new Error(`The layer ${image.dataset.part ?? ''} has no picture without light`);
    image.setAttribute('href', unlit);
  }
}

const partsOf = (node: Element): SVGGraphicsElement[] => [...node.querySelectorAll<SVGGraphicsElement>('[data-part]')];

/** Two stripes are drawn in one group. Each gets a group of its own: its first shape is drawn again as its outline. */
function splitStripes(drawing: SVGSVGElement): void {
  for (const group of drawing.querySelectorAll('[data-part="stripes"]')) {
    // On a light page one group in front holds the shadows of all stripes, one for each.
    const shadows = group.querySelector(':scope > g');
    shadows?.remove();
    const nodes = [...group.children];
    const isStart = (node: Element, i: number): boolean =>
      node.getAttribute('fill') !== 'none' && node.getAttribute('d') === (nodes[i + 1]?.getAttribute('d') ?? '');
    const stripes: Element[] = [];
    nodes.forEach((node, i) => {
      if (!stripes.length || isStart(node, i)) stripes.push(group.cloneNode() as Element);
      stripes.at(-1)?.append(node);
    });
    stripes.forEach((stripe, i) => {
      const shape = shadows?.children[i]?.cloneNode(true);
      if (!shape) return;
      const shadow = shadows?.cloneNode() as Element;
      shadow.append(shape);
      stripe.prepend(shadow);
    });
    group.replaceWith(...stripes);
  }
}

/** Gives the pieces of one part groups of their own: `pieceOf` names each shape, and says when a new piece starts. */
function splitPart(
  drawing: SVGSVGElement,
  part: string,
  pieceOf: (shape: Element, piece: string) => { name: string; isNew?: boolean; root?: string },
): void {
  for (const group of drawing.querySelectorAll(`g[data-part="${part}"]`)) {
    let piece: SVGGElement | undefined;
    for (const shape of [...group.children]) {
      const { name, isNew = false, root } = pieceOf(shape, piece?.dataset.part ?? '');
      if (!piece || isNew || piece.dataset.part !== name) {
        piece = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        piece.dataset.part = name;
        if (root) piece.dataset.root = root;
        group.insertBefore(piece, shape);
      }
      // The lines that draw themselves count their length as 1.
      if (name === 'stalk' || name === 'hoop') shape.setAttribute('pathLength', '1');
      piece.append(shape);
    }
  }
}

/** The laurel: its two stalks, each leaf with the point where it sits, and the clasp. */
const pieceOfWreath: Parameters<typeof splitPart>[2] = (shape) => {
  const [, x, y] = /^translate\(([\d.]+) ([\d.]+)\)/.exec(shape.getAttribute('transform') ?? '') ?? [];
  if (x && y) return { name: 'leaf', isNew: true, root: `${x} ${y}` };
  return { name: shape.getAttribute('d')?.startsWith('m64 113c') ? 'stalk' : 'clasp' };
};

/** The ring of Legendary: the hoop, the four small stones on it, and the seal at the bottom. */
const pieceOfRing: Parameters<typeof splitPart>[2] = (shape, piece) => {
  const isCircle = shape.tagName === 'circle';
  if (isCircle && Number(shape.getAttribute('r')) > 50) return { name: 'hoop' };
  if (isCircle || piece === 'seal') return { name: 'seal' };
  const [, x, y] = /^m([\d.]+) ([\d.]+)/.exec(shape.getAttribute('d') ?? '') ?? [];
  return { name: 'stud', isNew: shape.hasAttribute('stroke-width'), root: `${x ?? ''} ${String(Number(y) + 3)}` };
};

/** The ids inside the files repeat from rank to rank, so each drawing gets a prefix of its own. */
let drawings = 0;
function parseRank(file: string, rank: MomentRank): SVGSVGElement {
  const prefix = `ru${String(++drawings)}-`;
  const drawing = parseSvg(
    file
      .replace(/\bid="/g, `id="${prefix}`)
      .replaceAll('url(#', `url(#${prefix}`)
      .replaceAll('href="#', `href="#${prefix}`)
      .replace('viewBox="-4 -4 136 136"', 'viewBox="0 0 128 128"'),
  );
  for (const loose of drawing.querySelectorAll('[data-part^="wing"] > :not([data-part])'))
    loose.setAttribute('data-part', 'shade');
  if (rank.id === 'unrated') for (const stone of drawing.querySelectorAll('[data-part="mark"]')) stone.remove();
  splitStripes(drawing);
  splitPart(drawing, 'wreath', pieceOfWreath);
  splitPart(drawing, 'ring', pieceOfRing);
  return drawing;
}

/**
 * Draws every part twice in one picture, unlit and right above it lit, so a lit part never shows through an unlit one.
 */
export function rankLayers(file: string, rank: MomentRank, tone: Tone): RankLayers {
  const drawing = parseRank(file, rank);
  const lamp = parseRank(file, rank);
  takeLightOff(drawing, tone, HUE_ANGLES[rank.hue]);
  const outer = (svg: SVGSVGElement): SVGGraphicsElement[] =>
    partsOf(svg).filter((node) => !node.parentElement?.closest('[data-part]'));
  const lit = outer(lamp);
  outer(drawing).forEach((node, i) => {
    const light = lit[i];
    if (!light) return;
    light.classList.add('on');
    node.after(light);
  });
  drawing.prepend(...lamp.querySelectorAll('defs'));
  return {
    drawing,
    all: (part) => partsOf(drawing).filter((node) => part === undefined || node.dataset.part === part),
    lit: (part) =>
      lit
        .flatMap((node) => [node, ...partsOf(node)])
        .filter((node) => (part === undefined ? !node.querySelector('[data-part]') : node.dataset.part === part)),
  };
}
