// TOURIST, 4000 and above: black engraved metal with a lit red edge, blade feathers, a burning crown, an eclipse.
// Colours come only from --oc-emblem-red, --oc-emblem-deep and --oc-emblem-light. Light falls from the upper left.
import { path, fill, stroke, r1, SHIELD, formOf } from './workshop.mjs';

let serial = 0;

const PAINTS = [
  '--c:var(--oc-emblem-red)',
  '--h:var(--c)',
  '--f:var(--c)',
  '--m:color-mix(in oklab,var(--c) 62%,var(--oc-emblem-deep))',
  '--b:color-mix(in oklab,var(--c) 26%,var(--oc-emblem-deep))',
  '--k:var(--oc-emblem-deep,#000)',
  '--t:color-mix(in oklab,var(--oc-emblem-light,#fff) 34%,var(--oc-emblem-deep,#000))',
  '--w:color-mix(in oklab,var(--oc-emblem-light,#fff) 88%,var(--c))',
].join(';');

function forge(size) {
  const id = `arcadet${++serial}`;
  const defs = [];
  const gradient = (name, list, box = 'gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="96" y2="128"') => {
    if (!defs.some((d) => d.includes(`id="${id}${name}"`)))
      defs.push(
        `<linearGradient id="${id}${name}" ${box}>${list.map(([o, c]) => `<stop offset="${o}" style="stop-color:${c}"/>`).join('')}</linearGradient>`,
      );
    return `url(#${id}${name})`;
  };
  return {
    id,
    gradient,
    /** the lit red edge: hot at the upper left, dim at the lower right */
    get edge() {
      return gradient('r', [
        [0, 'var(--c)'],
        [0.66, 'var(--c)'],
        [1, 'var(--m)'],
      ]);
    },
    /** black metal */
    get iron() {
      return gradient('i', [
        [0, 'color-mix(in oklab,var(--t) 62%,var(--k))'],
        [0.34, 'color-mix(in oklab,var(--t) 26%,var(--k))'],
        [1, 'var(--k)'],
      ]);
    },
    wrap(body) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="${size}" height="${size}" overflow="visible" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round" style="${PAINTS}">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${body}</svg>`;
    },
  };
}

/** A black plate with a lit red edge and a black hair line round it: the double line of the engraving. */
const plate = (a, d, w = 1.6, halo = 3.4) =>
  (halo ? stroke(d, 'var(--k)', w + halo) : '') + path(d, `fill:${a.iron};stroke:${a.edge};stroke-width:${w}`);

/* ---------- feathers, cut as the family cuts them (family.mjs): long outer ones and coverts ---------- */
// u runs from the root to the tip, v across it; v < 0 is the upper edge. bevel = width of the red edge.
function feather([rootY, tipX, tipY], width, bevel, side = 0) {
  const rootX = 46;
  const len = Math.hypot(tipX - rootX, tipY - rootY);
  const cos = (tipX - rootX) / len;
  const sin = (tipY - rootY) / len;
  const at = (u, v) => {
    const across = v * width + width * 1.1 * u * (1 - u);
    const x = rootX + u * len * cos + across * sin;
    return `${r1(side ? 128 - x : x)} ${r1(rootY + u * len * sin - across * cos)}`;
  };
  const upper = `M${at(0, -0.5)}C${at(0.36, -0.6)} ${at(0.76, -0.54)} ${at(1.07, -0.27)}`;
  const k = bevel / width;
  return {
    body: `${upper}C${at(0.96, 0)} ${at(0.82, 0.28)} ${at(0.62, 0.43)}C${at(0.42, 0.56)} ${at(0.2, 0.52)} ${at(0, 0.5)}Z`,
    // tapers to nothing at the tip
    bevel: `${upper}C${at(0.76, -0.54 + k)} ${at(0.36, -0.6 + k)} ${at(0, -0.5 + k)}Z`,
    steel: `M${at(0.22, 0.13)}C${at(0.42, 0.08)} ${at(0.62, 0.02)} ${at(0.86, -0.12)}`,
  };
}

// left wing [rootY, tipX, tipY], from the top down: higher, wider and sharper than Legendary's
const LONG = [
  [37, -3, -2],
  [46, -5, 17],
  [55, -4, 37],
  [65, 0, 56],
  [74, 11, 74],
];
const COVERTS = [
  [40, 18, 18],
  [52, 16, 38],
  [65, 19, 58],
];
const BROAD = [
  [41, -3, -1],
  [56, -5, 30],
  [71, 5, 63],
];

function wings(a, form) {
  const red = a.gradient(
    'v',
    [
      [0, 'var(--c)'],
      [0.55, 'var(--c)'],
      [1, 'var(--m)'],
    ],
    'gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100"',
  );
  if (form === 'compact') {
    const made = [0, 1].flatMap((side) => [...BROAD].reverse().map((f) => feather(f, 18, 6, side)));
    return (
      path(made.map((f) => f.body).join(''), 'fill:var(--k);stroke:var(--c);stroke-width:3.8;paint-order:stroke') +
      fill(made.map((f) => f.bevel).join(''), 'var(--c)')
    );
  }
  let left = '';
  // lowest first, so that each higher feather lies over the one below; then the coverts over their roots
  for (const [list, width, bevel] of [
    [LONG, 13.6, 3.4],
    [COVERTS, 11.4, 2.6],
  ]) {
    for (const spot of [...list].reverse()) {
      const f = feather(spot, width, bevel);
      left +=
        path(f.body, `fill:${a.iron};stroke:var(--m);stroke-width:1.3`) +
        fill(f.bevel, red) +
        stroke(f.steel, 'color-mix(in oklab,var(--oc-emblem-light,#fff) 40%,var(--k))', 0.9);
    }
  }
  return `<g id="${a.id}w">${left}</g><use href="#${a.id}w" transform="matrix(-1 0 0 1 128 0)"/>`;
}

/* ---------- shield and eclipse ---------- */
const FACE = 'M44 28H84V60C84 73 76 83 64 90.5C52 83 44 73 44 60Z';

function shield(a, form) {
  const full = form === 'full';
  const face = a.gradient(
    's',
    [
      [0, 'var(--k)'],
      [0.55, 'var(--k)'],
      [1, 'color-mix(in oklab,var(--c) 36%,var(--k))'],
    ],
    'x2="0" y2="1"',
  );
  if (!full)
    return (
      path(SHIELD, `fill:var(--k);stroke:${a.edge};stroke-width:4.6`) +
      path(FACE, `fill:${face};stroke:var(--c);stroke-width:2`)
    );
  return (
    plate(a, SHIELD, 2.6, 3.6) +
    stroke('M41 60V25.5L43 25H85L87 25.5V60C87 75.5 77.5 86 64 94.5C50.5 86 41 75.5 41 60', 'var(--m)', 0.9) +
    path(FACE, `fill:${face};stroke:${a.edge};stroke-width:1.5`) +
    stroke('M46.5 58V30.5H81.5V60C81.5 72 74.5 80.8 64 87.6C53.5 80.8 46.5 72 46.5 60', 'var(--m)', 0.8) +
    stroke('M39.8 56V26.6L42.6 23.8H72', 'var(--f)', 1.1) +
    fill(
      [
        [49.5, 33.5],
        [78.5, 33.5],
      ]
        .map(([x, y]) => `M${x} ${y - 2.4}l2 2.4-2 2.4-2-2.4Z`)
        .join(''),
      'var(--h)',
    )
  );
}

// a star in eclipse: a corona of eight cut rays round a black disc, one bright arc of its ring at the upper left
function eclipse(a, form, cx = 64, cy = 57, k = 1) {
  const full = form === 'full';
  const at = (i, r) => [r1(cx + r * k * Math.sin((i * Math.PI) / 8)), r1(cy - r * k * Math.cos((i * Math.PI) / 8))];
  const reach = (i) => (i % 2 ? 9.5 : i % 4 ? 16 : i % 8 ? 19.5 : 28);
  const pts = Array.from({ length: 16 }, (_, i) => at(i, reach(i)));
  const whole = `M${pts.map((p) => p.join(' ')).join('L')}Z`;
  const halves = [0, 2, 4, 6, 8, 10, 12, 14]
    .map((i) => `M${cx} ${cy}L${pts[i].join(' ')}L${pts[i + 1].join(' ')}Z`)
    .join('');
  const r = r1(8.6 * k);
  const disc = `M${r1(cx - r)} ${cy}a${r} ${r} 0 1 0 ${r1(2 * r)} 0a${r} ${r} 0 1 0 ${r1(-2 * r)} 0Z`;
  const ring = r1((full ? 1.7 : 3) * k);
  const onRing = (degrees) =>
    `${r1(cx + r * Math.sin((degrees * Math.PI) / 180))} ${r1(cy - r * Math.cos((degrees * Math.PI) / 180))}`;
  return (
    path(whole, `fill:var(--h);stroke:var(--k);stroke-width:${full ? 3 : 4};paint-order:stroke`) +
    fill(halves, 'var(--m)') +
    path(disc, `fill:var(--k);stroke:var(--c);stroke-width:${ring}`) +
    path(
      `M${onRing(-82)}A${r} ${r} 0 0 1 ${onRing(-8)}`,
      `fill:none;stroke:var(--w);stroke-width:${ring};stroke-linecap:round`,
    )
  );
}

/* ---------- crowns and point ---------- */
/** The one red stone. */
const part1 = (d, w = 1.3) => path(d, `fill:var(--c);stroke:var(--k);stroke-width:${w}`);

// one tongue of fire: its foot at x, its tip at top, swept by lean
function flame(x, top, w, lean, foot = 23) {
  const h = foot - top;
  const P = (dx, up) => `${r1(x + dx)} ${r1(foot - h * up)}`;
  // a tongue that swells low and ends in one clean point; its sides never cross
  return `M${P(-w, 0)}C${P(-w * 1.6, 0.4)} ${P(lean * 0.5 - w * 0.2, 0.64)} ${P(lean, 1)}C${P(lean * 0.5 + w * 0.3, 0.66)} ${P(w * 1.6, 0.42)} ${P(w, 0)}Z`;
}
// [foot, tip height, half width, lean]
const FIVE = [
  [44.5, 3, 4.5, -5],
  [83.5, 3, 4.5, 5],
  [53.5, -1, 4.6, -3],
  [74.5, -1, 4.6, 3],
  [64, -4, 6.4, 0],
];
const THREE = [
  [48, -1, 6.6, -6],
  [80, -1, 6.6, 6],
  [64, -4, 8, 0],
];

function burningCrown(a, form) {
  const full = form === 'full';
  const band = 'M41 18H87L85.5 27H42.5Z';
  const set = full ? FIVE : THREE;
  const halo = `fill:var(--c);stroke:var(--k);stroke-width:${full ? 2.4 : 4};paint-order:stroke`;
  return (
    (full ? set.map((f) => path(flame(...f), halo)).join('') : path(set.map((f) => flame(...f)).join(''), halo)) +
    fill(
      set.map(([x, top, w, lean]) => flame(x, 23 - (23 - top) * 0.46, w * 0.56, lean * 0.2)).join(''),
      'color-mix(in oklab,var(--oc-emblem-light,#fff) 80%,var(--c))',
    ) +
    (full ? stroke(band, 'var(--k)', 4.6) : '') +
    path(band, `fill:var(--k);stroke:${a.edge};stroke-width:${full ? 1.8 : 3.4}`) +
    (full
      ? fill([47, 53, 75, 81].map((x) => `M${x} 20.4l1.8 2.1-1.8 2.1-1.8-2.1Z`).join(''), 'var(--t)') +
        part1('M64 17.5l5 5.5-5 5.5-5-5.5Z')
      : part1('M64 16.5l6.5 6.5-6.5 6.5-6.5-6.5Z', 2))
  );
}

// night wing when small: three flames on the black shield
function miniNight(a) {
  const shieldMini = 'M22 26H106L112 32V66C112 92 92 109 64 121C36 109 16 92 16 66V32Z';
  return (
    path(
      [
        [30, 3, 11, -9],
        [64, -1, 14, 0],
        [98, 3, 11, 9],
      ]
        .map((f) => flame(...f, 30))
        .join(''),
      'fill:var(--c);stroke:var(--k);stroke-width:4;paint-order:stroke',
    ) +
    path(shieldMini, 'fill:var(--k);stroke:var(--k);stroke-width:15') +
    path(shieldMini, 'fill:var(--k);stroke:var(--c);stroke-width:11') +
    eclipse(a, 'compact', 64, 69, 1.85)
  );
}

// the point under the shield: a second blade where Legendary has its two stripes
function point(a, form) {
  const full = form === 'full';
  const d = 'M50 82L56 101L53 104L64 129L75 104L72 101L78 82Z';
  return (
    (full ? plate(a, d, 1.8, 3.4) : path(d, `fill:var(--b);stroke:${a.edge};stroke-width:3.8`)) +
    fill('M64 92V125L55.5 105L58.5 102L54.5 89Z', 'var(--m)', ';opacity:.7') +
    (full ? stroke('M64 96V122', 'var(--f)', 1) + fill('M64 101l2.6 3.6-2.6 3.6-2.6-3.6Z', 'var(--c)') : '')
  );
}

/* ---------- I. night wing ---------- */
function nightWing(_rank, size) {
  const a = forge(size);
  const form = formOf(size);
  if (form === 'mini') return a.wrap(miniNight(a));
  const full = form === 'full';
  const art =
    wings(a, form) +
    point(a, form) +
    shield(a, form) +
    eclipse(a, form, 64, full ? 58 : 60, full ? 0.95 : 1.35) +
    burningCrown(a, form);
  // the tallest of the three: drawn a little smaller so flames and dagger stay in the box
  return a.wrap(`<g transform="matrix(.9 0 0 .9 6.4 5.6)">${art}</g>`);
}

export const draw = (rank, size) => nightWing(rank, size);
