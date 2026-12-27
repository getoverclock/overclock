import { STONE_EDGE_LIGHT } from './moment-colors';
import { parseSvg } from './rank-layers';

/**
 * The buttons of the moment are emerald cut stones, drawn exactly for the size of each button. Every facet is its own
 * polygon, and its tone comes from its angle to one light at the top left. The colours are in `crystal.css`.
 */

type Point = readonly [x: number, y: number];

/** The cut corner, the two steps of facets around the table and the steps seen through it, in pixels. */
const CORNER = 11;
const STEPS = [1.4, 2] as const;
const TABLE = STEPS[0] + STEPS[1];
const FLOOR_SHARE = 1 / 2.15;

const px = (value: number): string => String(Number(value.toFixed(2)));

/** The rectangle with cut corners, `inset` inside the outer one. A corner facet keeps the width of a straight one. */
export function facetRing(w: number, h: number, inset: number): readonly Point[] {
  const c = Math.max(1, CORNER - inset * (2 - Math.SQRT2));
  const i = inset;
  return [
    [i + c, i],
    [w - i - c, i],
    [w - i, i + c],
    [w - i, h - i - c],
    [w - i - c, h - i],
    [i + c, h - i],
    [i, h - i - c],
    [i, i + c],
  ];
}

const path = (points: readonly Point[]): string => `M${points.map(([x, y]) => `${px(x)} ${px(y)}`).join('L')}Z`;
const between = (outer: readonly Point[], inner: readonly Point[]): string => path(outer) + path([...inner].reverse());

/** Which way each of the eight facets looks, from the top one clockwise. */
const FACES: readonly Point[] = [
  [0, -1],
  [0.71, -0.71],
  [1, 0],
  [0.71, 0.71],
  [0, 1],
  [-0.71, 0.71],
  [-1, 0],
  [-0.71, -0.71],
];
const LIGHT: Point = [-0.5, -0.87];

/** The eight facets between two rings; `tone` gives -1 for a facet in the dark to 1 for one in full light. */
const facets = (
  outer: readonly Point[],
  inner: readonly Point[],
  className: string,
  tone: (lit: number, y: number) => number,
): string =>
  FACES.map(([x, y], i) => {
    const j = (i + 1) % 8;
    const corners = [outer[i], outer[j], inner[j], inner[i]].filter((point) => point !== undefined);
    const value = Math.max(-1, Math.min(1, tone(x * LIGHT[0] + y * LIGHT[1], y)));
    const side = value < 0 ? 'dn' : 'up';
    return `<path d="${path(corners)}" class="${side}${className}" style="--v:${px(Math.abs(value) * 100)}%"/>`;
  }).join('');

let stones = 0;

export function crystal(w: number, h: number): SVGSVGElement {
  const id = `cr${String(++stones)}`;
  const outer = facetRing(w, h, 0);
  const middle = facetRing(w, h, STEPS[0]);
  const table = facetRing(w, h, TABLE);
  const floor = facetRing(w, h, TABLE + (h / 2 - TABLE) * FLOOR_SHARE);
  // The upper step is flatter: it takes less light on top and gives light back at the foot of the stone.
  const stone =
    facets(outer, middle, '', (lit, y) => lit * 0.95 + (y > 0.5 ? 0.12 : 0)) +
    facets(middle, table, ' two', (lit, y) => lit * 0.55 + (y > 0.5 ? 0.62 : 0));
  const depth = facets(table, floor, ' in', (lit) => lit * -0.2);
  // One slanted band of light through the whole stone: every depth is lit at the same place, with its own strength.
  const zones = [
    ['rim', between(outer, middle), 0.8],
    ['step', between(middle, table), 0.72],
    ['depth', between(table, floor), 0.5],
    ['floor', path(floor), 0.26],
    ['hair', between(outer, facetRing(w, h, 0.55)) + between(table, facetRing(w, h, TABLE + 0.55)), 0.75],
  ] as const;
  const wide = h * 1.7;
  const beam = zones
    .map(
      ([name, d, strength]) =>
        `<clipPath id="${id}${name}"><path d="${d}" clip-rule="evenodd"/></clipPath><g clip-path="url(#${id}${name})" opacity="${String(strength)}"><rect class="run" x="${px(-wide - h * 0.4)}" width="${px(wide)}" height="${px(h)}" fill="url(#${id}${name === 'hair' ? 'line' : 'beam'})"/></g>`,
    )
    .join('');
  const size = `width="${px(w)}" height="${px(h)}"`;
  return parseSvg(`<svg xmlns="http://www.w3.org/2000/svg" class="cut" viewBox="0 0 ${px(w)} ${px(h)}" ${size} aria-hidden="true" focusable="false"><defs>
<radialGradient id="${id}core" cx=".5" cy=".36" r=".75"><stop offset="0" class="core"/><stop offset=".62" class="mid"/><stop offset="1" class="rim"/></radialGradient>
<linearGradient id="${id}back" x1="0" y1="0" x2="0" y2="1"><stop offset=".74" class="back" stop-opacity="0"/><stop offset="1" class="back" style="stop-opacity:var(--return)"/></linearGradient>
<linearGradient id="${id}edge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="edge"/><stop offset=".45" class="edge" stop-opacity=".25"/><stop offset="1" class="edge" stop-opacity=".5"/></linearGradient>
<linearGradient id="${id}beam"><stop offset="0" class="beam" stop-opacity="0"/><stop offset=".3" class="beam" stop-opacity=".35"/><stop offset=".5" class="beam"/><stop offset=".7" class="beam" stop-opacity=".35"/><stop offset="1" class="beam" stop-opacity="0"/></linearGradient>
<linearGradient id="${id}line"><stop offset="0" stop-color="${STONE_EDGE_LIGHT}" stop-opacity="0"/><stop offset=".5" stop-color="${STONE_EDGE_LIGHT}" stop-opacity=".9"/><stop offset="1" stop-color="${STONE_EDGE_LIGHT}" stop-opacity="0"/></linearGradient></defs>
<path d="${path(outer)}" class="body"/>${stone}
<path d="${path(table)}" fill="url(#${id}core)"/>${depth}<path d="${path(table)}" fill="url(#${id}back)"/>
<path d="${path(middle)}" class="joint"/><path d="${path(table)}" fill="none" stroke="url(#${id}edge)" stroke-width=".6"/><path d="${path(facetRing(w, h, 0.3))}" fill="none" stroke="url(#${id}edge)" stroke-width=".6"/>
${beam}</svg>`);
}

/** Draws the stone behind the words of a button, and again when the button changes its size. */
export function cutButton(button: HTMLButtonElement): void {
  let drawn = '';
  const draw = (): void => {
    const { offsetWidth: w, offsetHeight: h } = button;
    const size = `${String(w)} ${String(h)}`;
    if (!w || size === drawn) return;
    drawn = size;
    button.querySelector('svg.cut')?.remove();
    button.prepend(crystal(w, h));
    button.style.setProperty('--run', `${px(w + h * 2.5)}px`);
  };
  draw();
  new ResizeObserver(draw).observe(button);
}
