// The engraved family. Each part means something: stripes are for Pupil and Specialist; wings start at Expert; the
// second frame at Candidate Master; the gem and pendant are Candidate Master's alone; the crown is for the masters (three
// points, five for the grandmasters); a free wreath stands for International, a ribbon clasp for the others; Legendary
// has the closed ring and the black shield.
import {
  atelier,
  cutLeaf,
  fill,
  formOf,
  layLeaf,
  mark,
  MIRROR,
  miniForm,
  part,
  path,
  r1,
  shield,
  starPoints,
  stroke,
  unrated,
  use,
} from './workshop.mjs';
import { chevrons, crown } from './parts.mjs';

const TIERS = {
  newbie: { mark: 'diamond', line: true },
  pupil: { chevrons: 1, mark: 'diamond', line: true, cut: true },
  specialist: { chevrons: 2, mark: 'diamond', line: true, rivets: true, crest: true },
  expert: { wing: 'e', mark: 'spark' },
  'candidate-master': { wing: 'c', mark: 'spark' },
  master: { wing: 4, crown: 3, mark: 'star', rays: 1, star: 1 },
  'international-master': { wing: 'i', crown: 3, mark: 'star', rays: 1, star: 1, wreath: true },
  grandmaster: { wing: 5, crown: 5, mark: 'star', rays: 2, star: 2 },
  'international-grandmaster': { wing: 'j', crown: 5, mark: 'star', rays: 2, star: 2, wreath: true },
  'legendary-grandmaster': { wing: 6, crown: 5, mark: 'star', star: 2, halo: true },
};

/**
 * The left wing: long feathers from the top down, then the covering ones. Each is [rootY, tipX, tipY]; all roots sit on
 * one line behind the shield, evenly spaced, so the wing grows from one shoulder.
 */
const FIVE_COVERTS = [
  [39, 17, 18],
  [48, 15, 31],
  [57, 15, 44],
  [66, 17, 57],
  [75, 23, 71],
];
const WINGS = {
  full: {
    // Expert: three long feathers stepped in length, pointed, and three coverts
    e: {
      long: [
        [40, 4, 1],
        [53, 7, 31],
        [66, 16, 61],
      ],
      width: 13,
      small: [
        [44, 23, 30],
        [56, 25, 47],
        [68, 29, 63],
      ],
      smallWidth: 11,
    },
    c: {
      long: [
        [38, -1, 2],
        [50, -2, 26],
        [62, 0, 49],
        [74, 8, 70],
      ],
      width: 13.4,
      small: [
        [40, 19, 19],
        [51, 17, 36],
        [63, 18, 53],
        [74, 23, 70],
      ],
      smallWidth: 11,
    },
    // the wreath's wing: one feather fewer, so the wreath stands free below it
    4: {
      long: [
        [38, -1, 2],
        [50, -2, 26],
        [62, 0, 49],
        [74, 8, 70],
      ],
      width: 13.4,
      small: FIVE_COVERTS,
      smallWidth: 10.4,
    },
    // International: the wing is raised so the wreath stands free below it
    i: {
      long: [
        [36, 1, 4],
        [45, -2, 19],
        [53, -2, 33],
        [61, 1, 48],
      ],
      width: 11.4,
      small: [
        [38, 18, 16],
        [47, 16, 28],
        [56, 17, 40],
        [64, 20, 51],
      ],
      smallWidth: 10,
    },
    j: {
      long: [
        [31, 4, -5],
        [39, -1, 9],
        [47, -2, 22],
        [55, -2, 36],
        [63, 2, 49],
      ],
      width: 10.2,
      small: [
        [38, 19, 15],
        [47, 17, 28],
        [56, 17, 40],
        [64, 20, 51],
      ],
      smallWidth: 10,
    },
    5: {
      long: [
        [32, 2, -5],
        [43, -3, 14],
        [54, -2, 35],
        [65, 4, 56],
        [76, 16, 76],
      ],
      width: 12.2,
      small: FIVE_COVERTS,
      smallWidth: 10.4,
    },
    6: {
      long: [
        [31, 3, -4],
        [41, -2, 13],
        [51, -2, 34],
        [60, 1, 51],
        [69, 10, 68],
        [78, 22, 81],
      ],
      width: 11.4,
      small: [
        [40, 18, 20],
        [52, 16, 37],
        [64, 18, 54],
        [75, 23, 71],
      ],
      smallWidth: 10.4,
    },
  },
  compact: {
    // fewer and thicker parts, with clear gaps between them
    e: {
      long: [
        [41, 5, 7],
        [55, 7, 37],
        [69, 16, 65],
      ],
      width: 13.4,
    },
    c: {
      long: [
        [40, 0, 4],
        [52, -2, 28],
        [64, 2, 50],
        [76, 12, 71],
      ],
      width: 14.4,
    },
    4: {
      long: [
        [40, 0, 4],
        [52, -2, 28],
        [64, 2, 50],
        [76, 12, 71],
      ],
      width: 14.4,
    },
    i: {
      long: [
        [37, 1, 1],
        [47, -2, 22],
        [58, 1, 43],
      ],
      width: 13.4,
    },
    j: {
      long: [
        [33, 3, -5],
        [42, -2, 12],
        [51, -2, 29],
        [59, 2, 44],
      ],
      width: 11.6,
    },
    5: {
      long: [
        [34, 3, -4],
        [46, -2, 17],
        [57, -1, 39],
        [67, 6, 59],
        [77, 18, 76],
      ],
      width: 12.4,
    },
    6: {
      long: [
        [37, 2, 3],
        [47, -2, 22],
        [57, -1, 41],
        [67, 6, 59],
        [77, 18, 76],
      ],
      width: 12.4,
    },
  },
};

/** One feather cut in its final place: u runs from the root to the tip, v across it, so every line keeps one weight. */
function feather(a, full, [rootY, tipX, tipY], width, { pointed, light, line }) {
  const rootX = 46;
  const dx = tipX - rootX;
  const dy = tipY - rootY;
  const len = Math.hypot(dx, dy);
  const cos = dx / len;
  const sin = dy / len;
  const at = (u, v) => {
    const across = v * width + width * 1.2 * u * (1 - u);
    return `${r1(rootX + u * len * cos + across * sin)} ${r1(rootY + u * len * sin - across * cos)}`;
  };
  const tip = pointed
    ? `${at(0.76, -0.54)} ${at(1.07, -0.27)}C${at(0.98, 0)} ${at(0.82, 0.3)} ${at(0.62, 0.44)}C${at(0.42, 0.56)} ${at(0.2, 0.52)}`
    : `${at(0.74, -0.56)} ${at(1.03, -0.36)}C${at(1.01, 0.04)} ${at(0.88, 0.38)} ${at(0.68, 0.48)}C${at(0.46, 0.58)} ${at(0.22, 0.52)}`;
  const blade = `M${at(0, -0.5)}C${at(0.36, -0.6)} ${tip} ${at(0, 0.5)}Z`;
  if (!full) {
    if (!line) return part(blade, a.metal, 3);
    const m = 3.4 / width;
    const core = `M${at(0.1, -0.5 + m)}C${at(0.4, -0.6 + m)} ${at(0.72, -0.54 + m)} ${at(0.93, -0.27 + m * 0.4)}C${at(0.84, 0.12)} ${at(0.72, 0.38 - m)} ${at(0.56, 0.47 - m)}L${at(0.1, 0.5 - m)}Z`;
    return part(blade, a.metal, 3) + fill(core, 'var(--m)');
  }
  // one even margin of metal all round the enamel, the light on the upper edge, and one fine groove along the quill
  const k = 2.7 / width;
  const e = 3.2 / len;
  const inner = pointed
    ? `${at(0.74, -0.55 + k)} ${at(1.07 - e * 1.5, -0.27 + k * 0.3)}C${at(0.95 - e, 0.01)} ${at(0.8 - e, 0.29 - k)} ${at(0.62, 0.44 - k)}C${at(0.42, 0.56 - k)} ${at(0.22, 0.52 - k)}`
    : `${at(0.72, -0.57 + k)} ${at(1.01 - e, -0.36 + k * 0.7)}C${at(0.98 - e, 0.02)} ${at(0.87 - e, 0.36 - k)} ${at(0.67, 0.48 - k)}C${at(0.46, 0.58 - k)} ${at(0.24, 0.52 - k)}`;
  const inlay = `M${at(0.1, -0.5 + k)}C${at(0.38, -0.6 + k)} ${inner} ${at(0.1, 0.5 - k)}Z`;
  const k1 = 1.35 / width;
  return (
    part(blade, a.metal, 1.6) +
    fill(inlay, 'var(--m)', ';stroke:var(--s);stroke-width:.8') +
    (light
      ? stroke(
          `M${at(0.34, -0.57 + k1)}C${at(0.54, -0.59 + k1)} ${at(0.78, -0.53 + k1)} ${at(0.98, -0.33 + k1)}`,
          'var(--h)',
          1.1,
        )
      : '') +
    (line ? stroke(`M${at(0.2, 0.07)}C${at(0.4, 0.01)} ${at(0.6, -0.04)} ${at(0.82, -0.13)}`, 'var(--s)', 0.9) : '')
  );
}

/** The shadow of the shield, or of the frame, on the wings: it ends where the lowest feather still lies under it. */
const CAST = {
  e: 'M37.4 36V60C37.4 63 37.8 66 38.4 68',
  i: 'M34.4 30V60',
  j: 'M34.4 30V60',
  framed: 'M34.4 30V60C34.4 66 35.4 69 36.6 72',
};

/** The widest and tallest ranks are drawn a little smaller, about the middle, so every feather tip stays in the box. */
const fit = (body, scale, x, y) => `<g transform="matrix(${scale} 0 0 ${scale} ${x} ${y})">${body}</g>`;

/** Both wings, one the exact mirror of the other. */
function wings(a, form, kind) {
  const full = form === 'full';
  const { long, width, small = [], smallWidth } = WINGS[form][kind];
  // the richest wings leave out the finest lines of the coverts, and the sixth feather's groove
  const rich = long.length > 4;
  let left = '';
  for (let i = long.length - 1; i >= 0; i--)
    left += feather(a, full, long[i], width, {
      pointed: true,
      light: true,
      line: full ? long.length < 6 : kind === 'e',
    });
  for (let i = small.length - 1; i >= 0; i--)
    left += feather(a, full, small[i], smallWidth, { pointed: false, light: !rich, line: false });
  const cast = full ? stroke(CAST[kind] ?? CAST.framed, 'var(--k)', 4.4, ';opacity:.34;stroke-linecap:butt') : '';
  return `<g id="${a.id}w">${left}${cast}</g>${use(`${a.id}w`, MIRROR)}`;
}

/* ---------- stones and frames ---------- */

const lozenge = (x, y, w, h) => `M${x} ${r1(y - h)}L${r1(x + w)} ${y}L${x} ${r1(y + h)}L${r1(x - w)} ${y}Z`;
const tinted = 'color-mix(in oklab,var(--c) 30%,var(--w))';

/** A cut stone in a metal setting: the setting, the white face, the half turned from the light. */
const stone = (a, x, y, w, h, form) =>
  part(lozenge(x, y, w + 2.6, h + 3), a.metal, form === 'full' ? 1.6 : 3) +
  fill(lozenge(x, y, w, h), 'var(--w)') +
  (form === 'full' ? fill(`M${x} ${r1(y - h)}L${r1(x + w)} ${y}L${x} ${r1(y + h)}Z`, tinted) : '');

/** A second, wider plate behind the shield, one even groove between them. Master sets stones where C. Master has rivets. */
function secondFrame(a, form, stones) {
  const full = form === 'full';
  const plate = part(
    'M40.7 18.8H87.3L93.2 24.7V60C93.2 79.6 81.2 92.6 64 101.4C46.8 92.6 34.8 79.6 34.8 60V24.7Z',
    a.metal,
    full ? 1.9 : 3.4,
  );
  if (!full) return plate;
  const places = [
    [36.5, 31],
    [91.5, 31],
    [36.5, 57],
    [91.5, 57],
  ];
  return (
    plate +
    stroke(
      'M36.6 60V25.5L41.5 20.6H86.5L91.4 25.5V60C91.4 78.6 80.4 90.8 64 99.4C47.6 90.8 36.6 78.6 36.6 60',
      'var(--h)',
      0.9,
    ) +
    (stones
      ? fill(places.map(([x, y]) => lozenge(x, y, 2.9, 4.6)).join(''), 'var(--d)') +
        fill(places.map(([x, y]) => lozenge(x, y, 1.9, 3.3)).join(''), 'var(--w)')
      : places
          .map(
            ([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" style="fill:${tinted};stroke:var(--d);stroke-width:.8"/>`,
          )
          .join(''))
  );
}

/** Candidate Master's own stone: a cut gem in a setting on the head of the shield. No crown: a crown is Master's. */
function crest(a, form) {
  const full = form === 'full';
  const setting = part('M50 17L55 11H73L78 17L73 23H55Z', a.metal, full ? 1.8 : 3.4);
  if (!full)
    return setting + part('M64 2L75 14L64 26L53 14Z', 'var(--h)', 3.4) + fill('M64 2L75 14L64 26Z', 'var(--c)');
  return (
    setting +
    part('M64 3.5L73.5 14L64 24.5L54.5 14Z', 'var(--m)', 1.8) +
    fill('M64 3.5L68.5 14L64 24.5L59.5 14Z', 'var(--h)') +
    fill('M64 3.5L73.5 14H68.5ZM64 24.5L54.5 14H59.5Z', 'var(--c)') +
    fill('M64 3.5L59.5 14H54.5Z', 'color-mix(in oklab,var(--c) 40%,var(--w))') +
    fill('M73.5 14L64 24.5L68.5 14Z', 'var(--s)')
  );
}

/** Candidate Master's mark: the eight-point compass star, every point faceted, with a stone at the heart. */
function compass(a, form) {
  const full = form === 'full';
  const at = (i, radius) => {
    const t = (i * Math.PI) / 8;
    return `${r1(64 + radius * Math.sin(t))} ${r1(57 - radius * Math.cos(t))}`;
  };
  const radius = (i) => (i % 2 ? (full ? 7 : 9) : i % 4 ? (full ? 13 : 15) : full ? 21 : 24);
  const d = `M${Array.from({ length: 16 }, (_, i) => at(i, radius(i))).join('L')}Z`;
  if (!full) return fill(d, 'var(--w)') + part('M64 50L71 57L64 64L57 57Z', 'var(--c)', 2);
  const facets = [0, 2, 4, 6, 8, 10, 12, 14]
    .map((i) => `M64 57L${at(i, radius(i))}L${at(i + 1, radius(i + 1))}Z`)
    .join('');
  return (
    path(d, 'fill:var(--d);opacity:.5;transform:translate(1px,2px)') +
    fill(d, 'var(--w)') +
    fill(facets, 'color-mix(in oklab,var(--c) 28%,var(--w))') +
    part('M64 51L70 57L64 63L58 57Z', 'var(--c)', 1) +
    fill('M64 51L58 57H64Z', 'var(--h)') +
    fill('M64 63L70 57H64Z', 'var(--s)')
  );
}

/** Master's mark and above: the faceted star with a stone at its heart; Grandmaster lays a second star behind it. */
function richStar(a, level, legendary) {
  const face = legendary ? 'var(--h)' : 'var(--w)';
  const side = legendary ? 'var(--s)' : 'color-mix(in oklab,var(--c) 26%,var(--w))';
  const points = starPoints(64, 60, 18.6, 0.44);
  const d = `M${points.map((p) => p.join(' ')).join('L')}Z`;
  const facets = [0, 2, 4, 6, 8].map((i) => `M64 60L${points[i].join(' ')}L${points[i + 1].join(' ')}Z`).join('');
  const behind =
    level > 1
      ? `M${Array.from({ length: 10 }, (_, i) => {
          const t = (Math.PI / 5) * i;
          const radius = i % 2 ? 14.5 : 5;
          return `${r1(64 + radius * Math.sin(t))} ${r1(60 - radius * Math.cos(t))}`;
        }).join('L')}Z`
      : '';
  return (
    path(d, 'fill:var(--d);opacity:.5;transform:translate(1px,2px)') +
    (behind ? part(behind, legendary ? 'var(--c)' : side, 0.9) : '') +
    fill(d, face) +
    fill(facets, side) +
    part('M64 54.8L69.2 60L64 65.2L58.8 60Z', 'var(--c)', 1) +
    fill('M64 54.8L58.8 60H64Z', 'var(--h)') +
    fill('M64 65.2L69.2 60H64Z', 'var(--s)')
  );
}

/** Legendary's own fine work: an engraved line on the black face, a stone at each corner, as on the frame. */
const blackwork = () =>
  stroke('M47.5 30.5H80.5V60C80.5 72 74 80.3 64 87.2C54 80.3 47.5 72 47.5 60Z', 'var(--h)', 1) +
  fill(
    [
      [47.5, 30.5],
      [80.5, 30.5],
      [47.5, 60],
      [80.5, 60],
      [64, 87.2],
    ]
      .map(([x, y]) => lozenge(x, y, 2.1, 2.8))
      .join(''),
    'var(--w)',
    ';stroke:var(--d);stroke-width:.8',
  );

/** Fine sunrays cut into the face behind the star. */
function sunrays(rays, legendary) {
  const at = (deg, radius) => {
    const t = (deg * Math.PI) / 180;
    return `${r1(64 + radius * Math.sin(t))} ${r1(60 - radius * Math.cos(t))}`;
  };
  const list = [36, 108, 180, 252, 324].map((d) => `M${at(d, 13)}L${at(d, 20.5)}`);
  if (rays > 1)
    for (const d of [36, 108, 180, 252, 324])
      for (const side of [-13, 13]) list.push(`M${at(d + side, 15)}L${at(d + side, 19.5)}`);
  return stroke(list.join(''), legendary ? 'var(--c)' : 'var(--h)', 1.1);
}

/** The fine work of the first ranks: an engraved line, a small stone at the head, a riveted crest plate. */
const engraving = (a, tier, full) => {
  const rivet = (x, y) => `<circle cx="${x}" cy="${y}" r="1.7" style="fill:var(--w);stroke:var(--d);stroke-width:.8"/>`;
  return (
    (tier.line && full
      ? stroke('M46.5 30.5H81.5V60C81.5 72 74.5 80.5 64 87.6C53.5 80.5 46.5 72 46.5 60Z', 'var(--h)', 0.9)
      : '') +
    (tier.cut
      ? part(lozenge(64, 35, full ? 3.2 : 4.6, full ? 4.4 : 5.8), 'var(--w)', full ? 1 : 2) +
        (full ? fill('M64 30.6L67.2 35L64 39.4Z', tinted) : '')
      : '') +
    (tier.crest
      ? part('M42 22L46 18H82L86 22L83.5 27H44.5Z', a.metal, full ? 1.7 : 3.2) +
        (full ? stroke('M46.5 20H81.5', 'var(--h)', 1) + rivet(50, 23) + rivet(78, 23) : '')
      : '')
  );
};

const stripes = (a, form, count) => chevrons(a, form, count);

/** The ribbon clasp of Master and Grandmaster: a band across the point with three stones and two swallow tails. */
function footBand(a, form) {
  if (form !== 'full')
    return (
      part('M49 99H79L85 106L79 112L82 122L72 118L64 112L56 118L46 122L49 112L43 106Z', a.metal, 3.4) +
      fill(lozenge(64, 105.5, 5, 5), 'var(--w)')
    );
  return (
    part('M55 107L45 118L53 117L56 123L64 110ZM73 107L83 118L75 117L72 123L64 110Z', 'var(--s)', 1.8) +
    part('M49 98.5H79L84 105L79 111.5H49L44 105Z', a.metal, 1.8) +
    stroke('M50 100.8H78M50 109.2H78', 'var(--h)', 1) +
    fill(lozenge(64, 105, 4.4, 4.4) + lozenge(53.5, 105, 2.6, 3) + lozenge(74.5, 105, 2.6, 3), 'var(--w)') +
    fill('M64 100.6L68.4 105L64 109.4Z', tinted)
  );
}

/** Legendary's ring: thin and complete, a few stones where it shows, closed below the shield by one set stone. */
function ring(a, form) {
  const full = form === 'full';
  const circle = (r) => `M${64 - r} 62a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  const bossAt = (y, r) => `M${64 - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  if (!full)
    return (
      stroke(circle(58.5), 'var(--d)', 9) +
      stroke(circle(58.5), 'var(--h)', 5) +
      part(lozenge(64, 120.5, 7, 7), 'var(--w)', 3.4)
    );
  const set = [132, 156, 204, 228].map((deg) => {
    const t = (deg * Math.PI) / 180;
    return [r1(64 + 59 * Math.sin(t)), r1(62 - 59 * Math.cos(t))];
  });
  return (
    stroke(circle(59), 'var(--d)', 8.2) +
    stroke(circle(59), a.metal, 5.4) +
    stroke(circle(60.2), 'var(--h)', 0.9) +
    fill(set.map(([x, y]) => lozenge(x, y, 2.6, 2.6)).join(''), 'var(--w)', ';stroke:var(--d);stroke-width:1') +
    part(bossAt(120.5, 6.4), a.metal, 1.7) +
    stone(a, 64, 120.5, 2.4, 3, form)
  );
}

/* ---------- the ranks ---------- */

/** Expert, the spread wing: three long feathers, three coverts, a stone set at the point. It hangs centred in its box. */
function expert(size) {
  const a = atelier('expert', size);
  const form = formOf(size);
  const full = form === 'full';
  const body =
    wings(a, form, 'e') +
    shield(a, form) +
    mark('spark', 57, full ? 0.95 : 1.05, { shadow: full }) +
    stone(a, 64, 96.5, full ? 2.8 : 4, full ? 3.8 : 5, form);
  return a.wrap(`<g transform="translate(0 13)">${body}</g>`);
}

/** Candidate Master's drop: a long cut stone in a V setting seated on the shield's point, a small stone at each shoulder. */
function pendant(a, form) {
  const full = form === 'full';
  const setting = part('M49.5 89L64 99L78.5 89L77 104L64 123L51 104Z', a.metal, full ? 1.9 : 3.4);
  const gem = 'M64 101.5L72 105L64 118.5L56 105Z';
  if (!full) return setting + fill(gem, 'var(--w)');
  return (
    setting +
    stroke('M52.3 93.8L64 101.8L75.7 93.8M52.6 103.6L64 120.2L75.4 103.6', 'var(--h)', 1) +
    part(gem, 'var(--m)', 1.3) +
    fill('M64 101.5L56 105L64 108Z', 'var(--w)') +
    fill('M64 101.5L72 105L64 108Z', 'var(--h)') +
    fill('M72 105L64 118.5V108Z', 'var(--s)') +
    fill(lozenge(53.4, 97.5, 1.9, 2.8) + lozenge(74.6, 97.5, 1.9, 2.8), 'var(--w)', ';stroke:var(--d);stroke-width:.8')
  );
}

/** Candidate Master: its own prize, in the same hand. */
function candidate(size) {
  const a = atelier('candidate-master', size);
  if (formOf(size) === 'mini') return draw('candidate-master', size);
  const form = formOf(size);
  const body =
    wings(a, form, 'c') +
    secondFrame(a, form, false) +
    shield(a, form) +
    compass(a, form) +
    crest(a, form) +
    pendant(a, form);
  return a.wrap(fit(body, 0.94, 3.84, 10));
}

/**
 * Up to 28 px: the first ranks are the shield alone. From Expert a smaller shield carries one wing point a side (two
 * from Grandmaster); the masters wear a plain crown of three; International has a leaf point at each lower side.
 */
function small(a, rank, tier) {
  const eight =
    rank === 'candidate-master' ? fill('M45 38L64 49L83 38L72 57L83 76L64 65L45 76L56 57Z', 'var(--w)') : '';
  const shieldMini =
    miniForm(a, rank, { kind: tier.mark, stripes: tier.chevrons ?? 0, big: !!tier.wing || !tier.chevrons }) + eight;
  if (!tier.wing) return shieldMini;
  const legendary = !!tier.halo;
  const great = !!tier.crown;
  const edge = `stroke:var(--d);stroke-width:4;stroke-linejoin:round`;
  const two = tier.crown === 5;
  const wing = two ? 'M46 32L1 10L13 48L3 53L19 90L46 94Z' : 'M46 38L1 18L14 58L46 82Z';
  const leaf = tier.wreath ? 'M8 92C24 92 37 101 40 118C23 118 11 108 8 92Z' : '';
  const side = path(wing + leaf, `fill:var(--c);${edge}`);
  a.defs.push(`<g id="${a.id}n">${side}</g>`);
  const crownPart = great
    ? path('M38 40L35 3L52 17L64 0L76 17L93 3L90 40Z', `fill:${legendary ? 'var(--h)' : 'var(--c)'};${edge}`)
    : '';
  const k = great ? 0.74 : 0.8;
  return (
    use(`${a.id}n`, '') + use(`${a.id}n`, MIRROR) + crownPart + fit(shieldMini, k, r1(64 - 64 * k), great ? 26 : 12)
  );
}

export function draw(rank, size) {
  const form = formOf(size);
  if (form !== 'mini' && rank === 'expert') return expert(size);
  if (form !== 'mini' && rank === 'candidate-master') return candidate(size);
  const a = atelier(rank, size);
  if (rank === 'unrated') return a.wrap(unrated(form));
  const tier = TIERS[rank];
  if (form === 'mini') return a.wrap(small(a, rank, tier));
  const full = form === 'full';
  const legendary = !!tier.halo;
  const great = !!tier.crown;
  // from the back: ring, wings, wreath or stripes, the second frame, the crown; then the shield, its mark and its foot
  const behind =
    (great ? wings(a, form, tier.wing) : '') +
    (tier.wreath ? sprigs(a, form) : '') +
    (tier.chevrons ? stripes(a, form, tier.chevrons) : '') +
    (great ? secondFrame(a, form, true) + crown(a, form, tier.crown) : '');
  const face =
    shield(a, form, { legendary }) +
    (full && tier.rays ? sunrays(tier.rays, legendary) : '') +
    engraving(a, tier, full) +
    (legendary && full ? blackwork() : '') +
    (great && full
      ? legendary
        ? fit(richStar(a, tier.star, legendary), 0.84, 10.2, 9.6)
        : richStar(a, tier.star, legendary)
      : mark(tier.mark, great ? 59 : 57, full ? 0.95 : great ? 1.08 : 1.05, { legendary, shadow: full }));
  const foot = great && !tier.wreath && !legendary ? footBand(a, form) : '';
  const all = behind + face + foot;
  if (legendary) return a.wrap(fit(ring(a, form) + `<g transform="translate(0 4)">${all}</g>`, 0.93, 4.5, 7.6));
  return a.wrap(great ? fit(all, 0.925, 4.8, 11.6) : all);
}

/* ---------- the laurel of the International ranks ---------- */

/** Leaves in pairs on a true circle, one angle step apart. */
function branch(a, form, { R, cy, first, gap, nodes, over, length, inner, turn }) {
  const full = form === 'full';
  const at = (deg) => {
    const t = (deg * Math.PI) / 180;
    return [r1(64 - R * Math.sin(t)), r1(cy + R * Math.cos(t))];
  };
  const top = first + gap * (nodes - 1) + over;
  const [sx, sy] = at(0);
  const [ex, ey] = at(top);
  const stem = `M${sx} ${sy}A${R} ${R} 0 0 1 ${ex} ${ey}`;
  a.defs.push(cutLeaf(a, full));
  let left = full ? stroke(stem, 'var(--d)', 8) + stroke(stem, 'var(--h)', 4.4) : stroke(stem, 'var(--h)', 7);
  for (let i = 0; i < nodes; i++) {
    const t = first + gap * i;
    const [x, y] = at(t);
    left += layLeaf(a, x, y, t - 90 - 37, length);
    if (inner) left += layLeaf(a, x, y, t - 90 + 36, inner);
  }
  left += layLeaf(a, ex, ey, top - 90 - turn, length - (full ? 1 : 2));
  return `<g id="${a.id}l">${left}</g>${use(`${a.id}l`, MIRROR)}`;
}

/** A low wreath under the wings, tied with a stone. */
function sprigs(a, form) {
  const full = form === 'full';
  const leaves = branch(a, form, {
    R: 45,
    cy: 68,
    turn: 2,
    inner: full ? 14 : 0,
    length: full ? 19.5 : 23,
    ...(full ? { first: 22, gap: 19, nodes: 3, over: 10 } : { first: 27, gap: 26, nodes: 2, over: 6 }),
  });
  return (
    leaves +
    part('M55 107H73L76 113L73 119H55L52 113Z', a.metal, full ? 1.7 : 3) +
    fill(lozenge(64, 113, 4.5, 4.5), 'var(--w)')
  );
}
