// TOURIST night wing with depth, for large sizes: blackened cool steel with real planes, red bevels, red light only in
// a thin corona round the eclipse. One light from the upper left, so the two wings are drawn separately. No filters.
// Every part is its own group (data-part), so a scene can move them one by one; what one part casts on another sits in
// a group of its own (data-part="shade"). Below 96 px the flat night wing of tourist.mjs is drawn.
import { draw as flat } from './tourist.mjs';
import { r1, SHIELD } from './workshop.mjs';
import { studio as workshop, frame, contact, flatten, offset } from './depth-workshop.mjs';

// cool steel n0..n5 as lightness, made from the page's light colour; t0..t7 are the kit's metal tones for the frame
const COOL = { dark: [0.14, 0.2, 0.27, 0.41, 0.54, 0.74], light: [0.08, 0.13, 0.2, 0.31, 0.47, 0.78] };
const METAL = { dark: [0, 4, 9, 15, 23, 34, 52, 78], light: [0, 1, 2, 5, 9, 17, 36, 72] };
const RED = [16, 28, 42, 60, 80, 100];
const grey = (p) => `color-mix(in oklab,var(--w) ${p}%,var(--k))`;

function studio(size, theme) {
  const a = workshop({ token: 'red', size, theme });
  const paints = [
    ...COOL[theme].map((l, i) => `--n${i}:oklch(from var(--w) ${l} 0.014 264)`),
    ...METAL[theme].map((p, i) => `--t${i}:${grey(p)}`),
    '--ink:var(--k)',
    ...RED.map((p, i) => `--e${i}:color-mix(in oklab,var(--c) ${p}%,var(--k))`),
    '--h1:color-mix(in oklab,var(--w) 38%,var(--c))',
    '--h2:color-mix(in oklab,var(--w) 84%,var(--c))',
  ].join(';');
  const tint = (list) => list.map(([o, c, op]) => [o, `var(--${c})`, op]);
  const wrap = a.wrap;
  return Object.assign(a, {
    linear: (p, q, list) => a.grad(...p, ...q, tint(list)),
    glow: (cx, cy, radius, list) => a.radial(cx, cy, radius, tint(list)),
    finish: (body) =>
      wrap(`<g transform="matrix(.9 0 0 .9 6.4 5.6)">${body}</g>`).replace(
        /(<svg [^>]*style="[^"]*)"/,
        `$1;${paints}"`,
      ),
  });
}

const part = (name, body, extra = '') => `<g data-part="${name}"${extra}>${body}</g>`;
const path = (d, a) => `<path d="${d}" ${a}/>`;
const fill = (d, f, extra = '') => `<path d="${d}" style="fill:${f}${extra}"/>`;
const line = (d, c, w, extra = '') => `<path d="${d}" style="fill:none;stroke:${c};stroke-width:${w}${extra}"/>`;
const poly = (points) => `M${points.map((p) => p.map(r1).join(' ')).join('L')}Z`;
/** A circle in cubic curves (the kit's path slimming knows no arcs). */
function circle(cx, cy, r) {
  const k = r * 0.5523;
  const p = (dx, dy) => `${r1(cx + dx)} ${r1(cy + dy)}`;
  return `M${p(-r, 0)}C${p(-r, -k)} ${p(-k, -r)} ${p(0, -r)}C${p(k, -r)} ${p(r, -k)} ${p(r, 0)}C${p(r, k)} ${p(k, r)} ${p(0, r)}C${p(-k, r)} ${p(-r, k)} ${p(-r, 0)}Z`;
}

/* ---------- wings ---------- */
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

/** The outline of the flat wing's feather: u from root to tip, v across it (below 0 the upper edge); side 1 mirrors. */
function featherShape([rootY, tipX, tipY], width, side) {
  const rootX = 46;
  const len = Math.hypot(tipX - rootX, tipY - rootY);
  const cos = (tipX - rootX) / len;
  const sin = (tipY - rootY) / len;
  const at = (u, v) => {
    const across = v * width + width * 1.2 * u * (1 - u);
    const x = rootX + u * len * cos + across * sin;
    return [side > 0 ? 128 - x : x, rootY + u * len * sin - across * cos];
  };
  const P = (u, v) => at(u, v).map(r1).join(' ');
  const blade = `M${P(0, -0.5)}C${P(0.36, -0.6)} ${P(0.76, -0.54)} ${P(1.07, -0.27)}C${P(0.98, 0)} ${P(0.82, 0.3)} ${P(0.62, 0.44)}C${P(0.42, 0.56)} ${P(0.2, 0.52)} ${P(0, 0.5)}Z`;
  return { at, P, side, width, blade };
}

/** One feather: a lit steel plane, a shaft, an even fan of cut barbs, and a broad red bevel on the upper edge. */
function feather(a, f, covert, bold, loud) {
  const { at, P, side, width } = f;
  const right = side > 0;
  const id = a.keep(f.blade);
  const axis = [at(0, 0), at(1.05, -0.25)];
  const across = [at(0.5, -0.55), at(0.5, 0.56)];
  const shout = loud && !covert;
  const [high, low] = shout ? [right ? 'n4' : 'n5', 'n3'] : [right ? 'n3' : 'n4', 'n2'];
  const body = a.linear(
    ...across,
    right
      ? [
          [0, high],
          [0.25, high],
          [0.5, low],
          [0.57, 'n1'],
          [1, 'n0'],
        ]
      : [
          [0, high],
          [0.25, high],
          [0.5, low],
          [0.57, 'n1'],
          [0.9, 'n1'],
          [1, 'n2'],
        ],
  );
  // the fan: the same step and the same curve on every feather, on both sides of the shaft
  const step = covert ? 0.115 : 0.088;
  let cut = '';
  let catchLight = '';
  for (let u = 0.12; u < 0.76; u += step) {
    for (const [from, bend, to] of [
      [0.03, 0.24, 0.68],
      [-0.14, -0.27, -0.64],
    ]) {
      cut += `M${P(u, from)}Q${P(u + 0.1, bend)} ${P(u + 0.17, to)}`;
      catchLight += `M${P(u + 0.022, from)}Q${P(u + 0.122, bend)} ${P(u + 0.192, to)}`;
    }
  }
  const k = ((covert ? 4.2 : 5.2) * bold * (shout ? 1.6 : 1)) / width;
  const edge = `M${P(0, -0.5)}C${P(0.36, -0.6)} ${P(0.76, -0.54)} ${P(1.07, -0.27)}`;
  const inner = (d) => `M${P(0, -0.5 + d)}C${P(0.36, -0.6 + d)} ${P(0.76, -0.54 + d)} ${P(1.07, -0.27)}`;
  const bevel = `${edge}C${P(0.76, -0.54 + k)} ${P(0.36, -0.6 + k)} ${P(0, -0.5 + k)}Z`;
  const red = shout
    ? 'var(--c)'
    : a.linear(
        ...axis,
        right
          ? [
              [0, 'e5'],
              [0.6, 'c'],
              [1, 'e4'],
            ]
          : [
              [0, 'c'],
              [0.7, 'c'],
              [1, 'e5'],
            ],
      );
  const shaft = `M${P(0.02, -0.06)}C${P(0.34, -0.08)} ${P(0.7, -0.18)} ${P(1.02, -0.27)}`;
  return {
    id,
    svg:
      path(
        f.blade,
        `style="fill:${body};stroke:${shout ? 'var(--c)' : a.dark ? 'var(--e3)' : 'var(--k)'};stroke-width:${r1((a.dark ? 1.8 : 1.3) * bold)};paint-order:stroke"`,
      ) +
      `<g clip-path="${a.clip([id])}">${line(cut, 'var(--n0)', 0.6)}${line(catchLight, right ? 'var(--n3)' : 'var(--n4)', 0.32)}</g>` +
      line(shaft, 'var(--n0)', 1.2) +
      `<g transform="translate(0 -.6)">${line(shaft, right ? 'var(--n4)' : 'var(--n5)', 0.45)}</g>` +
      // the steel edge under the bevel, then the groove that parts them
      line(inner(k * 0.75 + 0.07), right ? 'var(--n4)' : 'var(--n5)', 0.5, ';opacity:.8') +
      fill(bevel, red) +
      line(inner(k * 0.75), 'var(--n0)', 0.7) +
      (a.dark
        ? line(
            `M${P(1, -0.23)}C${P(0.92, 0)} ${P(0.79, 0.23)} ${P(0.6, 0.36)}C${P(0.42, 0.46)} ${P(0.22, 0.43)} ${P(0.08, 0.42)}`,
            right ? 'var(--n4)' : 'var(--n5)',
            0.7,
          )
        : '') +
      // the lowest feathers are the darkest: red light runs under them too
      (loud && at(0, 0)[1] >= 64
        ? line(
            `M${P(1.07, -0.27)}C${P(0.96, 0)} ${P(0.82, 0.28)} ${P(0.62, 0.43)}C${P(0.42, 0.56)} ${P(0.2, 0.52)} ${P(0.04, 0.5)}`,
            'var(--c)',
            1.3,
          )
        : '') +
      // one short bright edge where the bevel meets the light
      line(
        `M${P(0.5, -0.565)}C${P(0.62, -0.565)} ${P(0.74, -0.53)} ${P(0.86, -0.46)}`,
        right ? 'var(--h1)' : 'var(--h2)',
        right ? 0.45 : 0.7,
      ),
  };
}

function wing(a, side, bold, loud) {
  const list = [
    ...[...LONG].reverse().map((spot) => ({ f: featherShape(spot, 13.6, side), covert: false })),
    ...[...COVERTS].reverse().map((spot) => ({ f: featherShape(spot, 11.4, side), covert: true })),
  ];
  const blades = [];
  let out = '';
  for (const { f, covert } of list) {
    const made = feather(a, f, covert, bold, loud);
    if (blades.length) out += part('shade', contact(a, [made.id], [...blades], 1.2, 2.6, 0.62));
    out += part('feather', made.svg, ` data-root="${f.P(0, 0)}"`);
    blades.push(made.id);
  }
  return { svg: part(side < 0 ? 'wing-left' : 'wing-right', out), blades };
}

/* ---------- shield: the kit's steel frame, one red line all round, a deep polished face ---------- */
function shield(a, plate) {
  const metal = frame(a, SHIELD, { out: 2.5, top: 1.7, inner: 2.1, steps: 7 });
  const points = flatten(SHIELD, 7);
  const face = metal.inside;
  const window = a.clip([metal.id]);
  return (
    `<use href="#${plate}" style="fill:var(--k);stroke:${a.dark ? 'var(--e4)' : 'var(--k)'};stroke-width:${a.dark ? 4.2 : 3};paint-order:stroke"/>` +
    metal.svg +
    fill(poly(offset(points, 4.2)) + poly(offset(points, 6.3)), 'var(--k)', ';fill-rule:evenodd') +
    line(poly(offset(points, 5.1)), 'var(--c)', 1.4) +
    fill(
      face,
      a.linear(
        [64, 28],
        [64, 90],
        [
          [0, 'n0'],
          [1, 'k'],
        ],
      ),
    ) +
    // one broad, exact reflection
    `<g clip-path="${window}">${fill(
      'M40 24H73L40 70Z',
      a.linear(
        [46, 28],
        [62, 54],
        [
          [0, 'n3'],
          [1, 'n1'],
        ],
      ),
    )}</g>` +
    line(face, 'var(--k)', 0.9) +
    line('M39.7 44V26.8L42.7 23.8H62', 'var(--h2)', 0.6)
  );
}

/* ---------- stones ---------- */
function stone(a, x, y, w, h) {
  const d = (wx, hy) => `M${x} ${r1(y - hy)}L${r1(x + wx)} ${y}L${x} ${r1(y + hy)}L${r1(x - wx)} ${y}Z`;
  const tri = (ax, ay, bx, by) => `M${x} ${y}L${r1(x + ax)} ${r1(y + ay)}L${r1(x + bx)} ${r1(y + by)}Z`;
  const [W, H] = [w + 1.5, h + 1.7];
  return (
    path(d(W, H), `style="fill:var(--k);stroke:var(--k);stroke-width:1.4"`) +
    // the setting, four cut faces
    fill(`M${x} ${r1(y - H)}L${r1(x - W)} ${y}H${r1(x - w)}L${x} ${r1(y - h)}Z`, 'var(--n4)') +
    fill(`M${x} ${r1(y - H)}L${r1(x + W)} ${y}H${r1(x + w)}L${x} ${r1(y - h)}Z`, 'var(--n3)') +
    fill(`M${x} ${r1(y + H)}L${r1(x - W)} ${y}H${r1(x - w)}L${x} ${r1(y + h)}Z`, 'var(--n2)') +
    fill(`M${x} ${r1(y + H)}L${r1(x + W)} ${y}H${r1(x + w)}L${x} ${r1(y + h)}Z`, 'var(--n1)') +
    fill(tri(-w, 0, 0, -h), 'var(--e2)') +
    fill(tri(0, -h, w, 0), 'var(--e3)') +
    fill(tri(0, h, -w, 0), 'var(--e4)') +
    fill(tri(w, 0, 0, h), 'var(--c)') +
    fill(
      d(w * 0.46, h * 0.46),
      a.linear(
        [x - w / 2, y - h / 2],
        [x + w / 2, y + h / 2],
        [
          [0, 'e1'],
          [0.55, 'e5'],
          [1, 'h1'],
        ],
      ),
    ) +
    line(`M${r1(x - W * 0.85)} ${r1(y - H * 0.15)}L${r1(x - W * 0.15)} ${r1(y - H * 0.85)}`, 'var(--h2)', 0.4)
  );
}

/* ---------- eclipse ---------- */
const [EX, EY, EK] = [64, 58, 0.95];
const rayAt = (i, r) => [r1(EX + r * EK * Math.sin((i * Math.PI) / 8)), r1(EY - r * EK * Math.cos((i * Math.PI) / 8))];
const RAYS = Array.from({ length: 16 }, (_, i) => rayAt(i, i % 2 ? 9.5 : i % 4 ? 16 : i % 8 ? 19.5 : 28));
const STAR = `M${RAYS.map((p) => p.join(' ')).join('L')}Z`;

function eclipse(a) {
  const facets = new Map();
  for (let ray = 0; ray < 8; ray++) {
    const tip = ray * 2;
    for (const side of [-1, 1]) {
      const t = (tip * Math.PI) / 8;
      // the face of the ridge looks sideways from the ray
      const l = side * (Math.cos(t) * -0.55 + Math.sin(t) * -0.835);
      const tones = ['e1', 'e2', 'e3', 'e4', 'c', 'h1'];
      const tone = tones[Math.max(0, Math.min(5, Math.round(((l + 1) / 2) * 5)))];
      facets.set(
        tone,
        (facets.get(tone) ?? '') + `M${EX} ${EY}L${RAYS[tip].join(' ')}L${RAYS[(tip + side + 16) % 16].join(' ')}Z`,
      );
    }
  }
  const r = 8.2;
  return (
    // a thin corona that dies quickly, inside the face
    fill(
      circle(EX, EY, 17),
      a.glow(EX, EY, 17, [
        [0.45, 'c', 0.85],
        [0.68, 'c', 0.28],
        [1, 'c', 0],
      ]),
    ) +
    path(STAR, `style="fill:var(--k);stroke:var(--k);stroke-width:2.6"`) +
    [...facets].map(([c, d]) => fill(d, `var(--${c})`)).join('') +
    path(
      circle(EX, EY, r + 1.4),
      `style="fill:var(--k);stroke:${a.linear(
        [EX - r, EY - r],
        [EX + r, EY + r],
        [
          [0, 'h1'],
          [0.35, 'c'],
          [1, 'e3'],
        ],
      )};stroke-width:1.3"`,
    ) +
    fill(circle(EX, EY, r), 'var(--k)') +
    // the one bright light: the diamond ring
    fill(arc(r + 1.4, 1.7, 1.2), 'var(--h2)') +
    fill(arc(r + 1.4, 0.9, 0.5), 'var(--w)')
  );
}

/** A crescent lying on the circle of radius R round the eclipse: it tapers to nothing at both ends. */
function arc(R, out, into) {
  const at = (i, depth) => {
    const s = i / 16;
    const t = ((160 + 130 * s) * Math.PI) / 180;
    const r = R + depth * Math.sin(Math.PI * s) ** 1.6;
    return [EX + r * Math.cos(t), EY + r * Math.sin(t)];
  };
  return poly([
    ...Array.from({ length: 17 }, (_, i) => at(i, out)),
    ...Array.from({ length: 15 }, (_, i) => at(15 - i, -into)),
  ]);
}

/* ---------- the dagger under the shield ---------- */
const DAGGER = 'M50 82L56 101L53 104L64 129L75 104L72 101L78 82Z';

function dagger(a) {
  return (
    path(DAGGER, `style="fill:var(--k);stroke:var(--k);stroke-width:5"`) +
    line(DAGGER, 'var(--c)', a.dark ? 2.4 : 1.6) +
    // outer bevels, then the two flats that meet on the ridge
    fill('M50 82L56 101L53 104L64 129V122.5L56.6 105L59 102.4L53.8 85Z', 'var(--n4)') +
    fill('M78 82L72 101L75 104L64 129V122.5L71.4 105L69 102.4L74.2 85Z', 'var(--n2)') +
    fill(
      'M53.8 85L59 102.4L56.6 105L64 122.5V85Z',
      a.linear(
        [54, 85],
        [64, 122],
        [
          [0, 'n2'],
          [0.55, 'n3'],
          [1, 'n1'],
        ],
      ),
    ) +
    fill(
      'M74.2 85L69 102.4L71.4 105L64 122.5V85Z',
      a.linear(
        [74, 85],
        [64, 122],
        [
          [0, 'n1'],
          [0.6, 'n2'],
          [1, 'n0'],
        ],
      ),
    ) +
    // the groove that carries red down the middle
    fill('M62.6 92H65.4L64 121Z', 'var(--k)') +
    fill('M63.3 92H64.7L64 117Z', 'var(--c)') +
    line('M50.6 83.6L56.2 101.2', 'var(--n5)', 0.5) +
    stone(a, 64, 103, 2.2, 3.4)
  );
}

/* ---------- burning crown ---------- */
// a tongue of fire that swells low and ends in one clean point; its sides never cross
function flame(x, top, w, lean, foot = 23) {
  const h = foot - top;
  const P = (dx, up) => `${r1(x + dx)} ${r1(foot - h * up)}`;
  return `M${P(-w, 0)}C${P(-w * 1.6, 0.4)} ${P(lean * 0.5 - w * 0.2, 0.64)} ${P(lean, 1)}C${P(lean * 0.5 + w * 0.3, 0.66)} ${P(w * 1.6, 0.42)} ${P(w, 0)}Z`;
}
const FIVE = [
  [44.5, 3, 4.5, -5],
  [83.5, 3, 4.5, 5],
  [53.5, -1, 4.6, -3],
  [74.5, -1, 4.6, 3],
  [64, -4, 6.4, 0],
];
const BAND = 'M40.6 19Q64 14.6 87.4 19L85.6 28.4Q64 25 42.4 28.4Z';

function crown(a, loud) {
  const flames = FIVE.map(([x, top, w, lean], i) => {
    const h = 23 - top;
    const inside = (share, wide, sway) => flame(x, 23 - h * share, w * wide, lean * sway);
    const middle = i === FIVE.length - 1;
    return (
      fill(flame(x, top - 1.8, w + 1.1, lean * 1.08), 'var(--k)') +
      path(
        flame(x, top, w, lean),
        `style="fill:${a.linear(
          [x, 23],
          [x + lean, top],
          [
            [0, 'c'],
            [0.55, 'e4'],
            [1, 'c'],
          ],
        )}"`,
      ) +
      // the half turned from the light
      fill(
        `M${r1(x + lean)} ${top}C${r1(x + lean * 0.5 + w * 0.3)} ${r1(23 - h * 0.66)} ${r1(x + w * 1.6)} ${r1(23 - h * 0.42)} ${r1(x + w)} 23H${x}C${r1(x + w * 0.6)} ${r1(23 - h * 0.4)} ${r1(x + lean * 0.4)} ${r1(23 - h * 0.66)} ${r1(x + lean)} ${top}Z`,
        'var(--e2)',
      ) +
      fill(
        inside(0.72, 0.6, 0.6),
        a.linear(
          [x, loud ? 19 : 23],
          [x, 23 - h * 0.72],
          [
            [0, loud ? 'h2' : 'h1'],
            [0.45, loud ? 'h1' : 'c'],
            [1, loud ? 'c' : 'e5'],
          ],
        ),
      ) +
      (middle
        ? fill(
            inside(0.62, 0.46, 0),
            a.linear(
              [x, 18],
              [x, 7],
              [
                [0, 'w'],
                [0.5, 'h2'],
                [1, 'h1', 0],
              ],
            ),
          )
        : '')
    );
  }).join('');
  const steel = a.linear(
    [41, 18],
    [87, 29],
    [
      [0, 'n3'],
      [0.16, 'n5'],
      [0.3, 'n2'],
      [0.62, 'n1'],
      [0.86, 'n2'],
      [1, 'n0'],
    ],
  );
  return (
    flames +
    path(BAND, `style="fill:var(--k);stroke:var(--k);stroke-width:4.4"`) +
    line(BAND, 'var(--e4)', a.dark ? 2 : 1.2) +
    fill(BAND, steel) +
    fill(
      'M43 21.4Q64 17.8 85 21.4L84.2 26Q64 23 43.8 26Z',
      a.linear(
        [64, 17],
        [64, 26],
        [
          [0, 'e1'],
          [0.4, 'k'],
          [1, 'n0'],
        ],
      ),
    ) +
    line('M43 21.4Q64 17.8 85 21.4', 'var(--k)', 0.7) +
    line('M43.8 26.1Q64 23.1 84.2 26.1', 'var(--n3)', 0.4) +
    line(
      'M40.8 19Q64 14.6 87.2 19',
      a.linear(
        [41, 19],
        [87, 19],
        [
          [0, 'e4'],
          [0.5, 'h1'],
          [1, 'e4'],
        ],
      ),
      0.75,
    ) +
    stone(a, 49.5, 23, 1.5, 2) +
    stone(a, 78.5, 23, 1.5, 2) +
    stone(a, 64, 22, 3.6, 4.6)
  );
}

function large(size, theme) {
  const a = studio(size, theme);
  // dark is one drawing at every large size; light keeps its narrower bevels from 200 px
  const bold = a.dark || size < 200 ? 1.3 : 1;
  const loud = a.dark;
  const [left, right] = [wing(a, -1, bold, loud), wing(a, 1, bold, loud)];
  const plate = a.keep(SHIELD);
  const crest = a.keep(BAND);
  const foot = a.keep(DAGGER);
  return a.finish(
    left.svg +
      right.svg +
      // the shield stands off the wings and the dagger
      part('shade', contact(a, [plate], [...left.blades, ...right.blades, foot], 2.2, 3, 0.8)) +
      part('foot', dagger(a)) +
      part('shield', shield(a, plate) + stone(a, 49.6, 36, 1.7, 2.4) + stone(a, 78.4, 36, 1.7, 2.4)) +
      part('shade', fill(STAR, 'var(--k)', ';opacity:.7;transform:translate(1px,2px)')) +
      part('mark', eclipse(a)) +
      part('shade', contact(a, [crest], [plate], 0.9, 2.8, 0.75)) +
      part('crown', crown(a, loud)),
  );
}

export const draw = (rank, size, { theme = 'dark' } = {}) =>
  size < 96 ? flat(rank, size) : large(size, theme === 'light' ? 'light' : 'dark');
