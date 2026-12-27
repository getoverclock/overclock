// Every rank from Newbie to Legendary Grandmaster with depth, for 64 px and up (Unrated stays flat). The geometry is the flat family's; only the
// material is new. Every part of a symbol is its own group (data-part), in drawing order, so that a later scene can
// move the parts one by one; a shadow that one part casts on another stands in a data-part="shade" group of its own.
import {
  contact,
  enamel,
  feather,
  featherShape,
  fill,
  frame,
  level,
  line,
  octagon,
  poly,
  ref,
  star,
  step,
  stepCut,
  stone,
  studio,
} from './depth-workshop.mjs';
import { draw as flat } from './flat.mjs';
import { cutEmerald, pupilStep } from './first-ranks.mjs';

const SHIELD = 'M42 22H86L90 26V60C90 78 79 90 64 98C49 90 38 78 38 60V26Z';
const PLATE = 'M40.7 18.8H87.3L93.2 24.7V60C93.2 79.6 81.2 92.6 64 101.4C46.8 92.6 34.8 79.6 34.8 60V24.7Z';
const PANEL = 'M47.5 31H80.5V60C80.5 71.5 74 79.8 64 87C54 79.8 47.5 71.5 47.5 60Z';
const ENGRAVED = 'M46.5 30.5H81.5V60C81.5 72 74.5 80.5 64 87.6C53.5 80.5 46.5 72 46.5 60Z';
const FIVE = [
  [39, 17, 18],
  [48, 15, 31],
  [57, 15, 44],
  [66, 17, 57],
  [75, 23, 71],
];
const WINGS = {
  expert: {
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
  'candidate-master': {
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
  master: {
    long: [
      [38, -1, 2],
      [50, -2, 26],
      [62, 0, 49],
      [74, 8, 70],
    ],
    width: 13.4,
    small: FIVE,
    smallWidth: 10.4,
  },
  'international-master': {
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
  grandmaster: {
    long: [
      [32, 2, -5],
      [43, -3, 14],
      [54, -2, 35],
      [65, 4, 56],
      [76, 16, 76],
    ],
    width: 12.2,
    small: FIVE,
    smallWidth: 10.4,
  },
  'international-grandmaster': {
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
  'legendary-grandmaster': {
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
};
const INK = 'var(--ink)';
const r1 = (v) => Math.round(v * 10) / 10;
const lozenge = (x, y, w, h) => [
  [x, y - h],
  [x + w, y],
  [x, y + h],
  [x - w, y],
];
const part = (name, body, extra = '') => `<g data-part="${name}"${extra}>${body}</g>`;
const shade = (body) => (body ? part('shade', body) : '');

/** On a light page only: one crisp, short shadow of the shapes of one part. */
const onPage = (a, ids) =>
  a.dark ? '' : `<g transform="translate(.8 1.5)" opacity=".16" style="fill:${INK}">${ids.map(ref).join('')}</g>`;

/** Both wings: lowest long feather first, then the coverts; every feather is a group with its root. */
function wings(a, spec, { covertBarbs = 6.6, longBarbs = 6.6 } = {}) {
  let svg = '';
  const ids = [];
  for (const side of [-1, 1]) {
    let feathers = '';
    const own = [];
    const lay = (list, width, pointed, under, barbs) => {
      const made = [];
      for (let i = list.length - 1; i >= 0; i--) {
        const shape = featherShape(list[i], width, pointed, side);
        const one = feather(a, shape, under(i, made), { barbs });
        feathers += part('feather', one.svg, ` data-root="${shape.at(0, 0).map(r1).join(' ')}"`);
        made[i] = one.id;
        own.push(one.id);
      }
      return made;
    };
    // a long feather lies on the one below; a covert on its own long feather, the one below and the covert below
    const long = lay(spec.long, spec.width, true, (i, made) => (made[i + 1] ? [made[i + 1]] : []), longBarbs);
    lay(
      spec.small,
      spec.smallWidth,
      false,
      (i, made) => [long[i], long[i + 1], made[i + 1]].filter(Boolean),
      covertBarbs,
    );
    svg += part(side < 0 ? 'wing-left' : 'wing-right', onPage(a, own) + feathers);
    ids.push(...own);
  }
  return { svg, ids };
}

/** The dark that gathers where the wings run in behind a plate. */
function seat(a, caster, receivers) {
  const cut = a.clip(receivers);
  const ring = (w, op) =>
    `<use href="#${caster}" fill="none" stroke-width="${w}" style="stroke:${INK}" opacity="${op}"/>`;
  return (
    `<g clip-path="${cut}">${ring(9, 0.22)}${ring(5.5, 0.28)}${ring(2.8, 0.4)}</g>` +
    contact(a, [caster], receivers, 2, 2.6, 0.45)
  );
}

/** A small metal setting with its stone, and apart from it the shadow it throws. */
function set(a, x, y, w, h, on, options) {
  const d = poly(lozenge(x, y, w + 2.6, h + 3));
  return {
    cast: contact(a, [a.keep(d)], [on], 1, 1.8, 0.6),
    svg: fill(d, level(0.12)) + frame(a, d, { out: 1, top: 0.5, inner: 0.9 }).svg + stone(a, x, y, w, h, options),
  };
}

/** The raised star of a mark: the points, its shadow on the face, the star itself. */
function raised(a, points, on, cy = 57, options) {
  return { cast: contact(a, [a.keep(poly(points))], [on], 1.7, 2.7, 0.7), svg: star(a, points, [64, cy], options) };
}

/** Expert's star: four long points of two planes each, and the same star once more, small and raised, at the centre. */
function spark(a, on) {
  const points = [
    [64, 34.5],
    [69.4, 51.6],
    [81.2, 57],
    [69.4, 62.4],
    [64, 79.5],
    [58.6, 62.4],
    [46.8, 57],
    [58.6, 51.6],
  ];
  const boss = points.map(([x, y]) => [r1(64 + (x - 64) * 0.5), r1(57 + (y - 57) * 0.46)]);
  const main = star(a, points, [64, 57], { shares: [38, 8, 50, 42, 12, 28, 0, 0] });
  const centre = star(a, boss, [64, 57], { shares: [56, 0, 70, 60, 4, 44, 0, 18] });
  return {
    cast: contact(a, [a.keep(poly(points))], [on], 1.7, 2.7, 0.7),
    svg: main + contact(a, [a.keep(poly(boss))], [a.keep(poly(points))], 0.7, 1.2, 0.5) + centre,
  };
}

function expert(a) {
  const shield = a.keep(SHIELD);
  const w = wings(a, WINGS.expert);
  const rim = frame(a, SHIELD, { out: 2.3, top: 1.2, inner: 1.7 });
  const mark = spark(a, rim.id);
  const foot = set(a, 64, 96.5, 2.8, 3.8, shield);
  const body =
    w.svg +
    shade(seat(a, shield, w.ids) + onPage(a, [shield])) +
    part('shield', rim.svg + enamel(a, rim.inside, rim.id) + step(a, rim.inside)) +
    shade(mark.cast) +
    part('mark', mark.svg) +
    shade(foot.cast) +
    part('foot', foot.svg);
  return `<g transform="translate(0 13)">${body}</g>`;
}

/** A domed rivet. */
const rivet = (a, x, y) =>
  `<circle cx="${x + 0.5}" cy="${y + 0.9}" r="1.9" style="fill:${INK}" opacity=".6"/>` +
  `<circle cx="${x}" cy="${y}" r="1.8" fill="${a.radial(
    x,
    y,
    2.2,
    [
      [0, 'var(--i1)'],
      [0.35, 'var(--t6)'],
      [1, 'var(--t0)'],
    ],
    x - 0.6,
    y - 0.7,
  )}" stroke-width=".6" style="stroke:${INK}"/>`;

/** Candidate Master's gem on the head of the shield, in its setting. */
function crest(a, on) {
  const d = 'M50 17L55 11H73L78 17L73 23H55Z';
  return {
    cast: contact(a, [a.keep(d)], [on], 1.2, 2.4, 0.7),
    svg:
      fill(d, level(0.12)) +
      frame(a, d, { out: 1.5, top: 0.8, inner: 1.2 }).svg +
      stone(a, 64, 14, 9.5, 10.5, { coloured: true }),
  };
}

/**
 * Candidate Master's drop: a pointed plate that grows from behind the shield's point and holds one large triangular
 * stone. The stone sits clear of the shield, with the same border of plate on its two long sides and above it.
 */
function pendant(a, plate) {
  const d = 'M46.5 86L64 95L81.5 86L83 106.8L64 130.6L45 106.8Z';
  const id = a.keep(d);
  const rim = frame(a, d, { out: 1.5, top: 0.9, inner: 1.3 });
  // a triangular stone with softly swelled sides: girdle and table share a centre; a table and three large facets
  const at = (x, y, k = 1) => [r1(64 + x * k), r1(111.9 + y * k)];
  const corners = [
    [-13, -6.4],
    [13, -6.4],
    [0, 10.6],
  ];
  const swell = [
    [0, -6.9],
    [7.3, 2.5],
    [-7.3, 2.5],
  ];
  const g = corners.flatMap((c, i) => [at(...c), at(...swell[i])]);
  const t = corners.map((c) => at(c[0], c[1], 0.46));
  const facet = (i, tone) => fill(poly([g[2 * i], g[2 * i + 1], g[(2 * i + 2) % 6], t[(i + 1) % 3], t[i]]), tone);
  const ridges = t.map((p, i) => `M${g[2 * i][0]} ${g[2 * i][1]}L${p[0]} ${p[1]}`).join('');
  const gem =
    line(poly(g), INK, 2.6) +
    facet(0, 'var(--i2)') +
    facet(1, 'var(--t0)') +
    facet(2, 'var(--t5)') +
    fill(
      poly(t),
      a.grad(t[0][0], t[0][1], t[1][0], t[2][1], [
        [0, 'var(--t4)'],
        [1, 'var(--t2)'],
      ]),
    ) +
    line(ridges + poly(t), 'var(--t6)', 0.45) +
    (a.dark
      ? fill(
          poly(g),
          a.radial(68, 115, 11, [
            [0, 'var(--t7)', 0.4],
            [1, 'var(--t6)', 0],
          ]),
        )
      : '');
  return {
    cast: contact(a, [plate], [id], 0.8, 2.2, 0.65),
    svg:
      onPage(a, [id]) +
      fill(
        d,
        a.grad(50, 92, 78, 124, [
          [0, 'var(--t2)'],
          [1, 'var(--t0)'],
        ]),
      ) +
      rim.svg +
      gem,
  };
}

function candidate(a) {
  const shield = a.keep(SHIELD);
  const plate = a.keep(PLATE);
  const w = wings(a, WINGS['candidate-master']);
  const back = frame(a, PLATE, { out: 2, top: 1.1, inner: 1.3, dim: 0.14, steps: 5 });
  const rim = frame(a, SHIELD, { out: 2.3, top: 1.2, inner: 1.7 });
  const points = Array.from({ length: 16 }, (_, i) => {
    const t = (i * Math.PI) / 8;
    const radius = i % 2 ? 7 : i % 4 ? 13 : 21;
    return [64 + radius * Math.sin(t), 57 - radius * Math.cos(t)];
  });
  const mark = raised(a, points, rim.id);
  const gem = crest(a, shield);
  const foot = pendant(a, plate);
  const body =
    w.svg +
    shade(seat(a, plate, w.ids) + onPage(a, [plate])) +
    part('foot', foot.svg) +
    shade(foot.cast) +
    part(
      'plate',
      fill(
        PLATE,
        a.grad(36, 20, 92, 100, [
          [0, 'var(--t2)'],
          [1, 'var(--t0)'],
        ]),
      ) +
        back.svg +
        [
          [37.6, 31],
          [90.4, 31],
          [37.6, 57],
          [90.4, 57],
        ]
          .map(([x, y]) => rivet(a, x, y))
          .join(''),
    ) +
    shade(contact(a, [shield], [plate], 1.8, 2.6, 0.85)) +
    part('shield', rim.svg + enamel(a, rim.inside, rim.id)) +
    shade(mark.cast) +
    part('mark', mark.svg + stone(a, 64, 57, 6, 6, { coloured: true })) +
    shade(gem.cast) +
    part('crown', gem.svg);
  return `<g transform="matrix(.94 0 0 .94 3.84 4)">${body}</g>`;
}

/** Engraved stripes as bevelled bars; the inner facets of each bar leave a dark groove along it. */
function stripeBars(a, tops) {
  const bars = tops.map(
    (y) => `M40 ${r1(y)}L64 ${r1(y + 10)}L88 ${r1(y)}V${r1(y + 8.4)}L64 ${r1(y + 18.4)}L40 ${r1(y + 8.4)}Z`,
  );
  const ids = bars.map((d) => a.keep(d));
  return {
    ids,
    svg:
      onPage(a, ids) +
      bars.map((d) => fill(d, level(0.2)) + frame(a, d, { out: 1.5, top: 1, inner: 1.3 }).svg).join(''),
  };
}

const FIELD = (lift) => `oklch(from var(--c) calc(l + ${lift}) calc(c * 1.12) h)`;

/** The shield with its raised field: four bevels from the frame up to an inner panel of enamel. */
function fieldShield(a, rim, { light = false } = {}) {
  const facet = (d, v) => fill(d, level(v));
  return (
    rim.svg +
    `<g clip-path="${a.clip([rim.id])}">` +
    facet('M42 25H86L80.5 31H47.5Z', light ? 0.8 : 0.74) +
    facet('M42 25L47.5 31V60C47.5 71.5 54 79.8 64 87V95C50 88 40 76 40 60Z', light ? 0.68 : 0.56) +
    facet('M86 25L80.5 31V60C80.5 71.5 74 79.8 64 87V95C78 88 88 76 88 60Z', light ? 0.42 : 0.14) +
    line('M44 27L47.5 31M84 27L80.5 31M64 87V94', INK, 0.8) +
    '</g>' +
    enamel(a, PANEL) +
    // Specialist's field is the lighter one, so that the dark setting and the frame stand off it
    (light
      ? fill(
          PANEL,
          a.grad(48, 31, 80, 87, [
            [0, FIELD(0.11)],
            [0.45, FIELD(0.06)],
            [1, FIELD(0)],
          ]),
        )
      : '') +
    line(PANEL, INK, 0.9) +
    line('M48.6 60V32.1H78', 'var(--t6)', 0.5)
  );
}

/** Specialist's cut emerald: two bevelled stripes, the shield with its raised field, the stone in its bezel. */
function specialist(a) {
  const shield = a.keep(SHIELD);
  const rim = frame(a, SHIELD, { out: 2.3, top: 1.2, inner: 1.7, dim: 0.4 });
  const stripes = stripeBars(a, [100.2, 112.8]);
  const bezel = poly(octagon(64, 57, 15.8, 22, 8.3));
  const bezelCast = contact(a, [a.keep(bezel)], [a.keep(PANEL)], 1.7, 2.7, 0.75);
  const mount = frame(a, bezel, { out: 1.2, top: 0.6, inner: 0.9, dim: 0.46 });
  const foot = set(a, 64, 97, 2.9, 3.8, shield);
  const body =
    part('stripes', stripes.svg) +
    shade(contact(a, [shield], stripes.ids, 1.4, 2.4, 0.7) + onPage(a, [shield])) +
    part('shield', fieldShield(a, rim, { light: true })) +
    shade(bezelCast) +
    part('mark', fill(bezel, INK) + mount.svg + stepCut(a, 64, 57, 12.2, 18.2, 6.4)) +
    shade(foot.cast) +
    part('foot', foot.svg);
  return `<g transform="translate(0 -9)">${body}</g>`;
}

/** Pupil: one stripe, the field, one white stone. */
function pupil(a) {
  const shield = a.keep(SHIELD);
  const rim = frame(a, SHIELD, { out: 2.3, top: 1.2, inner: 1.7 });
  const stripes = stripeBars(a, [94.4]);
  const gem = poly(lozenge(64, 57, 10.5, 15.5));
  const body =
    part('stripes', stripes.svg) +
    shade(contact(a, [shield], stripes.ids, 1.4, 2.4, 0.7) + onPage(a, [shield])) +
    part('shield', fieldShield(a, rim)) +
    shade(contact(a, [a.keep(gem)], [a.keep(PANEL)], 1.7, 2.7, 0.75)) +
    part('mark', stone(a, 64, 57, 10.5, 15.5, { inside: true }));
  return `<g transform="translate(0 -3)">${body}</g>`;
}

/** A line cut into the face: a dark cut with a lit lower lip. */
const engrave = (d, width = 0.9) =>
  line(d, INK, width, ' opacity=".8"') +
  `<g transform="translate(.45 .65)">${line(d, 'var(--t6)', width * 0.5, ' opacity=".85"')}</g>`;

/** Newbie: the shield, one engraved line, one faceted diamond. */
function newbie(a) {
  const shield = a.keep(SHIELD);
  const rim = frame(a, SHIELD, { out: 2.3, top: 1.2, inner: 1.7 });
  const mark = raised(a, lozenge(64, 57, 10, 14.3), rim.id);
  return (
    shade(onPage(a, [shield])) +
    part('shield', rim.svg + enamel(a, rim.inside, rim.id) + engrave(ENGRAVED)) +
    shade(mark.cast) +
    part('mark', mark.svg)
  );
}

/* ---------- the masters ---------- */

/** The crown: faceted points, lit on their left and shaded on their right, on a bevelled band set with stones. */
const CROWNS = {
  3: {
    body: 'M47 17L39.5 -2L55 10.5L64 -6L73 10.5L88.5 -2L81 17Z',
    lit: 'M64 -6L55 10.5L64 14ZM39.5 -2L47 17L50 14ZM88.5 -2L73 10.5L76 13Z',
    dim: 'M64 -6L73 10.5L64 14ZM88.5 -2L81 17L76 13ZM39.5 -2L55 10.5L50 14Z',
    line: 'M47 12.5L43 3L55.4 12.6L64 -1.5L72.6 12.6L85 3L81 12.5',
    band: 'M46 14.5H82L84.5 17L82.5 26H45.5L43.5 17Z',
    stones: [
      [64, 18.2, 3, 3],
      [53.5, 18.2, 2.3, 2.6],
      [74.5, 18.2, 2.3, 2.6],
    ],
  },
  5: {
    body: 'M45 17L36 0L48.5 10L52 -2.5L58.5 11L64 -8.5L69.5 11L76 -2.5L79.5 10L92 0L83 17Z',
    lit: 'M64 -8.5L58.5 11L64 14ZM52 -2.5L48.5 10L53 13ZM36 0L45 17L45 13ZM76 -2.5L69.5 11L74 13ZM92 0L79.5 10L80 12Z',
    dim: 'M64 -8.5L69.5 11L64 14ZM76 -2.5L79.5 10L74 13ZM92 0L83 17L80 12ZM52 -2.5L58.5 11L53 13ZM36 0L48.5 10L45 13Z',
    line: 'M44.8 12.4L39.8 3.6L49 12L52.2 1.4L58.8 12.8L64 -4.2L69.2 12.8L75.8 1.4L79 12L88.2 3.6L83.2 12.4',
    band: 'M44 14.5H84L86.5 17L84 26H44L41.5 17Z',
    stones: [
      [64, 18.2, 2.7, 3],
      [56, 18.2, 2, 2.6],
      [72, 18.2, 2, 2.6],
      [48.6, 18.2, 1.7, 2.3],
      [79.4, 18.2, 1.7, 2.3],
      [64, 4.4, 1.9, 4],
      [52.6, 6.6, 1.2, 2.5],
      [75.4, 6.6, 1.2, 2.5],
    ],
  },
};

function crownPart(a, points) {
  const c = CROWNS[points];
  const id = a.keep(c.body);
  const band = frame(a, c.band, { out: 1.2, top: 0.6, inner: 1.1 });
  return {
    ids: [id, a.keep(c.band)],
    svg:
      onPage(a, [id]) +
      fill(
        c.body,
        a.grad(44, -8, 84, 20, [
          [0, 'var(--t5)'],
          [0.5, 'var(--c)'],
          [1, 'var(--t1)'],
        ]),
        ` stroke-width="1.8" stroke-linejoin="miter" style="stroke:${INK}"`,
      ) +
      fill(c.lit, level(0.84)) +
      fill(c.dim, level(0.17)) +
      line(
        c.line,
        a.grad(40, 0, 90, 14, [
          [0, 'var(--t7)'],
          [0.5, 'var(--t6)'],
          [1, 'var(--t4)'],
        ]),
        0.8,
      ) +
      fill(c.band, level(0.14)) +
      band.svg +
      c.stones.map(([x, y, w, h]) => stone(a, x, y, w, h, { tiny: w < 2.7 })).join(''),
  };
}

/** The second plate of the masters, a stone at each of its four corners. */
function jewelPlate(a) {
  const back = frame(a, PLATE, { out: 2, top: 1.1, inner: 1.3, dim: 0.14, steps: 5 });
  return (
    fill(
      PLATE,
      a.grad(36, 20, 92, 100, [
        [0, 'var(--t2)'],
        [1, 'var(--t0)'],
      ]),
    ) +
    back.svg +
    [
      [36.9, 31],
      [91.1, 31],
      [36.9, 57],
      [91.1, 57],
    ]
      .map(([x, y]) => stone(a, x, y, 2.1, 3.6, { tiny: true }))
      .join('')
  );
}

/** Fine sunrays raised on the face behind the star: tapered, lit on one side. */
function sunrays(rays) {
  const at = (deg, radius) => {
    const t = (deg * Math.PI) / 180;
    return [64 + radius * Math.sin(t), 60 - radius * Math.cos(t)];
  };
  const list = [36, 108, 180, 252, 324].map((d) => [d, 11, 22, 4.6]);
  if (rays > 1)
    for (const d of [36, 108, 180, 252, 324]) for (const side of [-14, 14]) list.push([d + side, 13, 20.5, 2.8]);
  const whole = list.map(([d, from, to, w]) => poly([at(d - w, from), at(d, to), at(d + w, from)])).join('');
  const half = list.map(([d, from, to, w]) => poly([at(d - w, from), at(d, to), at(d, from)])).join('');
  return fill(whole, 'var(--t1)', ` stroke-width=".7" style="fill:var(--t1);stroke:${INK}"`) + fill(half, 'var(--t6)');
}

/** The faceted star of the masters with a stone at its heart; a second star behind it from Grandmaster. */
function richStar(a, level_, on, legendary) {
  const ring = (radius) =>
    Array.from({ length: 10 }, (_, i) => {
      const t = (Math.PI / 5) * i;
      return [64 + radius(i) * Math.sin(t), 60 - radius(i) * Math.cos(t)];
    });
  const behind =
    level_ > 1
      ? star(
          a,
          ring((i) => (i % 2 ? 15.4 : 5.4)),
          [64, 60],
          { metal: legendary },
        )
      : '';
  const front = raised(
    a,
    ring((i) => (i % 2 ? 8.2 : 18.6)),
    on,
    60,
    { metal: legendary },
  );
  return { cast: front.cast, svg: behind + front.svg + stone(a, 64, 60, 5.2, 5.2, { coloured: true }) };
}

/** The ribbon clasp of Master and Grandmaster: two swallow tails, a bevelled band, three stones. */
function footBand(a) {
  const tails = 'M55 107L45 118L53 117L56 123L64 110ZM73 107L83 118L75 117L72 123L64 110Z';
  const d = 'M49 98.5H79L84 105L79 111.5H49L44 105Z';
  const id = a.keep(d);
  return {
    ids: [id, a.keep(tails)],
    svg:
      fill(
        tails,
        a.grad(45, 108, 80, 124, [
          [0, 'var(--c)'],
          [1, 'var(--t0)'],
        ]),
        ` stroke-width="1.6" style="stroke:${INK}"`,
      ) +
      line('M54 108.5L47 116.6L53.6 115.8M74 108.5L81 116.6L74.4 115.8', 'var(--t6)', 0.6) +
      fill(d, level(0.14)) +
      frame(a, d, { out: 1.5, top: 1, inner: 1.4 }).svg +
      stone(a, 64, 105, 4.4, 4.4) +
      stone(a, 53.5, 105, 2.6, 3) +
      stone(a, 74.5, 105, 2.6, 3),
  };
}

/** The wreath of the International titles: leaves on a true circle, each lit on its left half, tied with a stone. */
function wreathPart(a) {
  const [R, cy, first, gap, nodes, over, length, inner, turn] = [45, 68, 22, 19, 3, 10, 19.5, 14, 2];
  const leaf = a.keep('M0 0C-10 -5 -10 -18 0 -26C10 -18 10 -5 0 0Z');
  const half = a.keep('M0 -1C8.4 -6 8.4 -17 0 -24.6Z');
  const rib = a.keep('M0 -3V-21');
  const light = a.grad(-9, -20, 4, -2, [
    [0, 'var(--t6)'],
    [0.5, 'var(--t4)'],
    [1, 'var(--t2)'],
  ]);
  const dim = a.grad(0, -22, 9, -4, [
    [0, 'var(--t2)'],
    [1, 'var(--t0)'],
  ]);
  const at = (deg, side) => {
    const t = (deg * Math.PI) / 180;
    return [r1(64 - side * R * Math.sin(t)), r1(cy + R * Math.cos(t))];
  };
  const lay = ([x, y], deg, size) =>
    `<g transform="translate(${x} ${y}) rotate(${r1(deg)}) scale(${Math.round((size / 26) * 100) / 100})">` +
    `<use href="#${leaf}" stroke-width="2.2" fill="${light}" style="stroke:${INK}"/><use href="#${half}" fill="${dim}"/>` +
    `<use href="#${rib}" fill="none" stroke-width="1.3" style="stroke:var(--t6)"/></g>`;
  const top = first + gap * (nodes - 1) + over;
  let svg = '';
  for (const side of [1, -1]) {
    const [sx, sy] = at(0, side);
    const [ex, ey] = at(top, side);
    const stem = `M${sx} ${sy}C${r1(64 - side * R * Math.tan((top * Math.PI) / 720) * 1.33)} ${r1(cy + R)} ${r1(ex + side * R * Math.tan((top * Math.PI) / 720) * 1.33 * Math.cos((top * Math.PI) / 180))} ${r1(ey + R * Math.tan((top * Math.PI) / 720) * 1.33 * Math.sin((top * Math.PI) / 180))} ${ex} ${ey}`;
    svg += line(stem, INK, 7) + line(stem, 'var(--c)', 4) + line(stem, 'var(--t6)', 1);
    for (let i = 0; i < nodes; i++) {
      const t = first + gap * i;
      svg += lay(at(t, side), side * (t - 90 - 37), length) + lay(at(t, side), side * (t - 90 + 36), inner);
    }
    svg += lay([ex, ey], side * (top - 90 - turn), length - 1);
  }
  const knot = 'M55 107H73L76 113L73 119H55L52 113Z';
  return (
    svg + fill(knot, level(0.14)) + frame(a, knot, { out: 1.3, top: 0.8, inner: 1.2 }).svg + stone(a, 64, 113, 4.5, 4.5)
  );
}

/** Legendary's ring: a round bar, lit from the upper left, set with stones and closed below by one set stone. */
function ringPart(a) {
  const circle = (radius) =>
    `M${64 - radius} 62a${radius} ${radius} 0 1 0 ${2 * radius} 0a${radius} ${radius} 0 1 0 ${-2 * radius} 0Z`;
  const at = (deg) => {
    const t = (deg * Math.PI) / 180;
    return [r1(64 + 59 * Math.sin(t)), r1(62 - 59 * Math.cos(t))];
  };
  const stroke = (radius, paint, width) =>
    `<circle cx="64" cy="62" r="${radius}" fill="none" stroke-width="${width}"${paint.startsWith('url') ? ` stroke="${paint}"` : ` style="stroke:${paint}"`}/>`;
  const boss = (r_, paint) =>
    `<circle cx="64" cy="120.5" r="${r_}" fill="${paint}" stroke-width="1.4" style="stroke:${INK}"/>`;
  return (
    stroke(59, INK, 8.4) +
    stroke(
      59,
      a.grad(22, 20, 106, 104, [
        [0, 'var(--t3)'],
        [0.5, 'var(--t2)'],
        [1, 'var(--t0)'],
      ]),
      5.8,
    ) +
    stroke(57.3, INK, 0.9) +
    stroke(
      60.3,
      a.grad(22, 20, 106, 104, [
        [0, 'var(--t5)', 1],
        [0.45, 'var(--t4)', 0.7],
        [1, 'var(--t3)', 0.25],
      ]),
      1.1,
    ) +
    [132, 156, 204, 228].map((deg) => stone(a, ...at(deg), 3, 3, { tiny: true })).join('') +
    boss(
      6.8,
      a.radial(
        64,
        120.5,
        8,
        [
          [0, 'var(--t4)'],
          [0.6, 'var(--t2)'],
          [1, 'var(--t0)'],
        ],
        61.6,
        118,
      ),
    ) +
    stone(a, 64, 120.5, 2.8, 3.6)
  );
}

/** The dark gap between Legendary's ring and whatever stands on it: the shapes' outlines, seen only on the ring. */
function ringGap(a, ids) {
  const k = 0.5523;
  const turn = (radius, way) => {
    const p = (x, y) => `${r1(64 + x * radius * way)} ${r1(62 + y * radius)}`;
    return `M${p(0, -1)}C${p(k, -1)} ${p(1, -k)} ${p(1, 0)}C${p(1, k)} ${p(k, 1)} ${p(0, 1)}C${p(-k, 1)} ${p(-1, k)} ${p(-1, 0)}C${p(-1, -k)} ${p(-k, -1)} ${p(0, -1)}Z`;
  };
  // two circles wound against each other: the clip is the ring's own band
  const band = a.clip([a.keep(turn(63.5, 1) + turn(54.5, -1))]);
  return `<g clip-path="${band}"><g transform="translate(0 4)" fill="none" stroke-width="${a.dark ? 5 : 2.8}" style="stroke:${INK}">${ids.map(ref).join('')}</g></g>`;
}

/** Master and above, from the back: ring, wings, wreath, plate, crown; then the shield, its star and its foot. */
const great =
  (rank, { crown, rays, stars, wreath = false, legendary = false }) =>
  (a) => {
    const shield = a.keep(SHIELD);
    const plate = a.keep(PLATE);
    const w = wings(a, WINGS[rank], { covertBarbs: false, longBarbs: WINGS[rank].long.length > 4 ? 7.6 : 6.6 });
    const rim = frame(a, SHIELD, { out: 2.3, top: 1.2, inner: 1.7 });
    const top = crownPart(a, crown);
    const mark = richStar(a, stars, rim.id, legendary);
    const scaled = (body) => (legendary ? `<g transform="matrix(1.05 0 0 1.05 -3.2 -3)">${body}</g>` : body);
    const blackwork = legendary ? step(a, rim.inside, { inset: 1.2, width: 1 }) : '';
    const foot = !wreath && !legendary ? footBand(a) : null;
    const body =
      w.svg +
      (wreath ? part('wreath', wreathPart(a)) : '') +
      shade(seat(a, plate, w.ids) + onPage(a, [plate])) +
      part('plate', jewelPlate(a)) +
      part('crown', top.svg) +
      shade(contact(a, [shield], [plate, ...top.ids], 1.8, 2.6, 0.85)) +
      part(
        'shield',
        rim.svg + enamel(a, rim.inside, rim.id, { black: legendary }) + (rays ? sunrays(rays) : '') + blackwork,
      ) +
      shade(scaled(mark.cast)) +
      part('mark', scaled(mark.svg)) +
      (foot
        ? shade(contact(a, foot.ids, [shield], 1.3, 2.4, 0.65) + onPage(a, foot.ids)) + part('foot', foot.svg)
        : '');
    return legendary
      ? `<g transform="matrix(.93 0 0 .93 4.5 7.6)">${part('ring', ringPart(a))}${shade(ringGap(a, w.ids))}<g transform="translate(0 4)">${body}</g></g>`
      : `<g transform="matrix(.925 0 0 .925 4.8 11.6)">${body}</g>`;
  };

// on a dark page every drawing is vivid: the middle of each face and feather is the rank's own colour. Violet and cyan
// are given here, for the page may still hand down its light-page values
// warm ranks: lights turn toward yellow, shades toward red
const ORANGE = { token: 'orange', shadeHue: -16, lights: [0.045, 0.095, 0.15], lightHue: [5, 10, 14] };
const RED = {
  token: 'red',
  shadeHue: -3,
  // the lit tones are given outright: a lifted red is clipped toward orange
  tones: { '--t4': '#ff2a20', '--t5': '#ff4a3d', '--t6': '#ff7a70', '--t7': '#ff9a92' },
  dark: { base: '#ff0000' },
};
const PIECES = {
  newbie: { token: 'gray', piece: newbie },
  pupil: { token: 'green', piece: pupil, small: pupilStep, shadeHue: 4 },
  specialist: {
    token: 'cyan',
    piece: specialist,
    small: cutEmerald,
    // saturated and a little bluer than the page's token; the lifted tones are held back, so mint stays on the edges
    base: 'oklch(from var(--oc-emblem-cyan) calc(l - .015) calc(c * 1.22) calc(h + 8))',
    shadeHue: 6,
    lights: [0.025, 0.065, 0.17],
    dark: { base: '#03a89e', shadeHue: 4, lights: [0.05, 0.1, 0.18] },
  },
  expert: { token: 'blue', piece: expert },
  'candidate-master': { token: 'violet', piece: candidate, shadeHue: -10, dark: { base: '#b413c4' } },
  master: { ...ORANGE, piece: great('master', { crown: 3, rays: 1, stars: 1 }) },
  'international-master': {
    ...ORANGE,
    piece: great('international-master', { crown: 3, rays: 1, stars: 1, wreath: true }),
  },
  grandmaster: { ...RED, piece: great('grandmaster', { crown: 5, rays: 2, stars: 2 }) },
  'international-grandmaster': {
    ...RED,
    piece: great('international-grandmaster', { crown: 5, rays: 2, stars: 2, wreath: true }),
  },
  'legendary-grandmaster': {
    ...RED,
    piece: great('legendary-grandmaster', { crown: 5, rays: 0, stars: 2, legendary: true }),
  },
};

export function draw(rank, size, { theme = 'light' } = {}) {
  const entry = PIECES[rank];
  if (!entry || size < 64) return (entry?.small ?? flat)(rank, size);
  const { token, piece, small, dark, ...look } = entry;
  const a = studio({ token, size, theme, ...look, ...(theme === 'dark' ? { vivid: true, ...dark } : {}) });
  const body = piece(a);
  return a.wrap(body);
}
