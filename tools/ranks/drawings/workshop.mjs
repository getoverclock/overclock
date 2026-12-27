// The engraved family's workshop: polished enamel in a raised metal rim of the same hue, one light from the upper left.

let serial = 0;

const TOKEN = {
  unrated: 'gray',
  newbie: 'gray',
  pupil: 'green',
  specialist: 'cyan',
  expert: 'blue',
  'candidate-master': 'violet',
  master: 'orange',
  'international-master': 'orange',
  grandmaster: 'red',
  'international-grandmaster': 'red',
  'legendary-grandmaster': 'red',
};
/**
 * Lift of the bright light, lift of the middle enamel, and the turn on the colour wheel, so a light stays rich and
 * never goes pale or pink. Dark hues are lifted most, or they sink into a dark page.
 */
const LIGHT = {
  gray: [0.2, 0.05, 0],
  green: [0.2, 0.09, -6],
  cyan: [0.14, 0.03, 6],
  blue: [0.2, 0.09, -5],
  violet: [0.18, 0.08, -10],
  orange: [0.12, 0, 14],
  red: [0.08, 0, 7],
};

export const r1 = (v) => Math.round(v * 10) / 10;

export const SHIELD = 'M42 22H86L90 26V60C90 78 79 90 64 98C49 90 38 78 38 60V26Z';
const MINI = 'M28 7H100L106 13V64C106 91 88 109 64 121C40 109 22 91 22 64V13Z';
export const formOf = (size) => (size >= 64 ? 'full' : size > 28 ? 'compact' : 'mini');

export const path = (d, style) => `<path d="${d}" style="${style}"/>`;
export const fill = (d, f, extra = '') => path(d, `fill:${f}${extra}`);
export const stroke = (d, c, w, extra = '') => path(d, `fill:none;stroke:${c};stroke-width:${w}${extra}`);
/** A part with the dark outline that holds it on a light page (the outline's joint is set once, on the root). */
export const part = (d, f, w) => path(d, `fill:${f};stroke:var(--d);stroke-width:${w}`);
export const use = (id, transform) => `<use href="#${id}" transform="${transform}"/>`;
export const MIRROR = 'matrix(-1 0 0 1 128 0)';

/** One drawing: its own gradient ids, its colour, and the paints every part shares. */
export function atelier(rank, size) {
  const id = `hren${++serial}`;
  const token = TOKEN[rank] ?? 'gray';
  const [high, middle, turn] = LIGHT[token];
  const lifted = (l, h) => `oklch(from var(--c) calc(l + ${l}) c calc(h + ${h}))`;
  const paints = [
    `--c:var(--oc-emblem-${token})`,
    `--h:${lifted(high, turn)}`,
    `--m:${lifted(middle, turn / 2)}`,
    `--d:color-mix(in oklab,var(--c) 30%,var(--k))`,
    `--s:color-mix(in oklab,var(--c) 64%,var(--k))`,
    '--w:var(--oc-emblem-light,#fff)',
    '--k:var(--oc-emblem-deep,#000)',
  ];
  const defs = [];
  const stops = (list) =>
    list
      .map(([o, c, a]) => `<stop offset="${o}" style="stop-color:${c}${a === undefined ? '' : `;stop-opacity:${a}`}"/>`)
      .join('');
  const cache = new Map();
  const gradient = (name, list, x2 = 0, y2 = 1) => {
    if (!cache.has(name)) {
      defs.push(`<linearGradient id="${id}${name}" x2="${x2}" y2="${y2}">${stops(list)}</linearGradient>`);
      cache.set(name, `url(#${id}${name})`);
    }
    return cache.get(name);
  };
  return {
    id,
    defs,
    gradient,
    /** raised metal: lit from above, a bright middle, the hue itself at the foot */
    get metal() {
      return gradient(
        'm',
        [
          [0, 'var(--h)'],
          [0.5, 'var(--m)'],
          [1, 'var(--s)'],
        ],
        0.35,
        1,
      );
    },
    /** polished enamel: more than half of it is the rank colour unmixed */
    get enamel() {
      return gradient('e', [
        [0, 'var(--h)'],
        [0.22, 'var(--c)'],
        [0.74, 'var(--c)'],
        [1, 'var(--s)'],
      ]);
    },
    /** a soft disc of the rank's own light behind the emblem */
    backdrop(r, o) {
      defs.push(
        `<radialGradient id="${id}b">${stops([
          [0.3, 'var(--h)', o],
          [1, 'var(--c)', 0],
        ])}</radialGradient>`,
      );
      return `<circle cx="64" cy="60" r="${r}" style="fill:url(#${id}b)"/>`;
    },
    wrap(body) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="${size}" height="${size}" overflow="visible" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round" style="${paints.join(';')}">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${body}</svg>`;
    },
  };
}

export function starPoints(cx, cy, outer, inner = 0.44) {
  return Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 ? outer * inner : outer;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    return [r1(cx + radius * Math.cos(angle)), r1(cy + radius * Math.sin(angle))];
  });
}

/** The mark of the rank, struck in white metal: a cast shadow, the face, and the facets turned from the light. */
export function mark(kind, cy, k, { legendary = false, shadow = true } = {}) {
  const X = (v) => r1(64 + v * k);
  const Y = (v) => r1(cy + v * k);
  let d, facets;
  if (kind === 'star') {
    const p = starPoints(64, cy + 1 * k, 17 * k);
    d = `M${p.map((q) => q.join(' ')).join('L')}Z`;
    facets = [0, 2, 4, 6, 8].map((i) => `M64 ${r1(cy + k)}L${p[i].join(' ')}L${p[i + 1].join(' ')}Z`).join('');
  } else if (kind === 'spark') {
    d = `M64 ${Y(-19)}L${X(5)} ${Y(-5)}L${X(18)} ${cy}L${X(5)} ${Y(5)}L64 ${Y(19)}L${X(-5)} ${Y(5)}L${X(-18)} ${cy}L${X(-5)} ${Y(-5)}Z`;
    const c = `M64 ${cy}`;
    facets = `${c}V${Y(-19)}L${X(5)} ${Y(-5)}Z${c}H${X(18)}L${X(5)} ${Y(5)}Z${c}V${Y(19)}L${X(-5)} ${Y(5)}Z${c}H${X(-18)}L${X(-5)} ${Y(-5)}Z`;
  } else {
    d = `M64 ${Y(-15)}L${X(10.5)} ${cy}L64 ${Y(15)}L${X(-10.5)} ${cy}Z`;
    facets = `M64 ${Y(-15)}L${X(10.5)} ${cy}L64 ${Y(15)}Z`;
  }
  return (
    (shadow ? path(d, 'fill:var(--d);opacity:.5;transform:translate(1px,2px)') : '') +
    fill(d, legendary ? 'var(--h)' : 'var(--w)') +
    fill(facets, legendary ? 'var(--s)' : 'color-mix(in oklab,var(--c) 26%,var(--w))')
  );
}

/** The one shield of the family: outline, metal rim, a groove, enamel, a brighter light on the face, one crisp line. */
export function shield(a, form, { legendary = false } = {}) {
  const full = form === 'full';
  const inner = full
    ? 'M44.5 27H83.5L85 28.5V60C85 74 76.5 84.5 64 92C51.5 84.5 43 74 43 60V28.5Z'
    : 'M46.5 29H81.5L83 30.5V60C83 72.5 75.5 82 64 89.5C52.5 82 45 72.5 45 60V30.5Z';
  const face = legendary
    ? a.gradient('k', [
        [0, 'color-mix(in oklab,var(--c) 34%,var(--k))'],
        [0.32, 'var(--k)'],
        [0.74, 'var(--k)'],
        [1, 'var(--s)'],
      ])
    : full
      ? a.gradient(
          'e',
          [
            [0, 'var(--m)'],
            [0.34, 'var(--c)'],
            [0.76, 'var(--c)'],
            [1, 'var(--s)'],
          ],
          0.3,
          1,
        )
      : 'var(--c)';
  return (
    part(SHIELD, a.metal, full ? 2.4 : 4.4) +
    path(inner, `fill:${face};stroke:${legendary ? 'var(--h)' : 'var(--d)'};stroke-width:${full ? 1.4 : 2.2}`) +
    (full
      ? stroke(
          'M39.8 60V26.7L42.7 23.8H85.3L88.2 26.7V60C88.2 77 78 88.5 64 96C50 88.5 39.8 77 39.8 60',
          'var(--h)',
          1.2,
        ) +
        fill('M44.4 28.4H83.6V37C69 39.5 54.5 46.5 44.4 57.5Z', 'var(--h)', `;opacity:${legendary ? 0.14 : 0.42}`) +
        stroke('M40.6 46V27.2L43.2 24.6H66', 'color-mix(in oklab,var(--c) 24%,var(--w))', 1)
      : '')
  );
}

export function unrated(form) {
  const [d, mk, w, dash, mw] =
    form === 'mini'
      ? [MINI, 'M48 62H80', 6, '14 10', 8]
      : form === 'compact'
        ? [SHIELD, 'M53 58H75', 4.5, '9 7', 7]
        : [SHIELD, 'M54 58H74', 2.4, '5 4', 4];
  const grey = 'var(--oc-rank-unrated,var(--c))';
  return (
    (form === 'mini' ? '' : fill(d, grey, ';opacity:.1')) +
    path(d, `fill:none;stroke:${grey};stroke-width:${w};stroke-dasharray:${dash}`) +
    stroke(mk, grey, mw)
  );
}

/** Up to 28 px: the shield fills the box and carries one bold mark over its chevrons. */
export function miniForm(a, rank, { kind, stripes, big }) {
  const legendary = rank === 'legendary-grandmaster';
  const face = legendary
    ? 'var(--k)'
    : a.gradient('e', [
        [0, 'var(--h)'],
        [0.3, 'var(--c)'],
        [0.78, 'var(--c)'],
        [1, 'var(--s)'],
      ]);
  let out = path(MINI, `fill:${face};stroke:${legendary ? 'var(--c)' : 'var(--d)'};stroke-width:${legendary ? 9 : 6}`);
  if (!legendary) out += stroke('M28 66V15L32 12H96L100 15V66C100 87 85 103 64 114C43 103 28 87 28 66', 'var(--h)', 5);
  if (big)
    out += mark(kind, stripes ? (stripes === 2 ? 40 : 46) : 57, stripes === 2 ? 1.25 : stripes ? 1.45 : 1.75, {
      legendary,
      shadow: false,
    });
  const y0 = big ? (stripes === 2 ? 70 : 78) : stripes === 2 ? 42 : 48;
  const t = big ? (stripes === 2 ? 10 : 12) : stripes === 2 ? 13 : 14;
  for (let i = 0; i < stripes; i++) {
    const y = y0 + (big ? 17 : 22) * i;
    out += fill(
      `M40 ${y}L64 ${y + 12}L88 ${y}v${t}L64 ${y + 12 + t}L40 ${y + t}Z`,
      legendary ? 'var(--h)' : 'var(--w)',
    );
  }
  return out;
}

/** One laurel leaf, cut once: 26 units long, standing upright on its stalk. */
export function cutLeaf(a, full) {
  const w = full ? 10 : 11;
  return (
    `<g id="${a.id}v">` +
    part(`M0 0C${-w} -5 ${-w} -18 0 -26C${w} -18 ${w} -5 0 0Z`, a.metal, full ? 1.7 : 3) +
    fill(`M0 -1C${w * 0.82} -6 ${w * 0.82} -17 0 -24.4Z`, 'var(--s)', ';opacity:.6') +
    (full ? stroke('M0 -3V-20', 'var(--h)', 1.2) : '') +
    '</g>'
  );
}
export const layLeaf = (a, x, y, deg, length) =>
  use(`${a.id}v`, `translate(${x} ${y}) rotate(${r1(deg)}) scale(${Math.round((length / 26) * 100) / 100})`);
