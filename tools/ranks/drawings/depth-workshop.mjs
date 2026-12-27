// Depth tools: polished metal, curved enamel, feathers, stones, a raised star and contact shadows. One light, from the
// top left. No filter and no mask: every effect is a shape with a gradient or a clip path.

let serial = 0;
const r = (v) => Math.round(v * 10) / 10;
const pt = (p) => `${r(p[0])} ${r(p[1])}`;
export const poly = (pts) => `M${pts.map(pt).join('L')}Z`;
const LIGHT = [-0.55, -0.83]; // unit vector toward the light
const MIRROR = 'matrix(-1 0 0 1 128 0)';
// a kept shape is an id, or { p: id, m: true } for the same shape seen in the mirror
export const ref = (e) => (e.m ? `<use href="#${e.p}" transform="${MIRROR}"/>` : `<use href="#${e}"/>`);
const INK = 'var(--ink)';
const WHITE = 'var(--w)';

const once = (svg) =>
  svg.replace(/<[a-zA-Z][^<>]*>/g, (tag) => {
    const seen = new Set();
    return tag.replace(/\s([\w:-]+)="[^"]*"/g, (all, name) => (seen.has(name) ? '' : (seen.add(name), all)));
  });

/** One drawing: unique ids, the tones of its rank colour, gradients, clips and the svg root. */
export function studio({
  token,
  size,
  theme = 'light',
  base,
  shadeHue = 0,
  sink,
  lights = [0.07, 0.15, 0.23],
  lightHue = [-2, -3, -4],
  vivid = false,
  tones = {},
}) {
  // base: another --c made from the token; shadeHue: the turn of the deep tones; sink: how far dark-page metal drops
  const id = `dk${++serial}`;
  const dark = theme === 'dark';
  const defs = [];
  let count = 0;
  const shared = {};
  const tone = (l, c = 1, h = 0) => `oklch(from var(--c) calc(l + ${l}) calc(c * ${c}) calc(h + ${h}))`;
  const mix = (share) => `color-mix(in oklab,var(--c) ${share}%,var(--w))`;
  const d = dark && !vivid ? (sink ?? -0.1) : 0; // metal sits deeper on a dark page, unless the drawing is vivid
  const paints = {
    '--c': base ?? `var(--oc-emblem-${token})`,
    '--w': 'var(--oc-emblem-light,#fff)',
    '--k': 'var(--oc-emblem-deep,#000)',
    '--ink': 'color-mix(in oklab,var(--c) 22%,var(--k))',
    '--t0': tone(-0.27 + d, 1, shadeHue),
    '--t1': tone(-0.18 + d, 1, shadeHue * 0.7),
    '--t2': tone(-0.09 + d, 1, shadeHue * 0.4),
    '--t3': dark && !vivid ? tone(d) : 'var(--c)',
    '--t4': tone(lights[0] + d, vivid ? 1.06 : 0.98, lightHue[0]),
    '--t5': tone(lights[1] + d, vivid ? 1.06 : 0.92, lightHue[1]),
    '--t6': tone(lights[2] + d / 3, vivid ? 1.02 : 0.86, lightHue[2]),
    '--t7': vivid ? tone(lights[2] + 0.07, 1, lightHue[2] - 1) : mix(56),
    '--i1': mix(10),
    '--i2': mix(30),
    '--i3': mix(56),
  };
  const next = (kind) => `${id}${kind}${(count++).toString(36)}`;
  const stops = (list) =>
    list
      .map(
        ([o, c, op]) =>
          `<stop offset="${String(o).replace(/^0\./, '.')}" style="stop-color:${c}${op === undefined ? '' : `;stop-opacity:${op}`}"/>`,
      )
      .join('');
  return {
    id,
    dark,
    vivid,
    /** linear gradient in drawing units, from (x1,y1) to (x2,y2) */
    grad(x1, y1, x2, y2, list) {
      const g = next('g');
      const at = `x1="${r(x1)}" y1="${r(y1)}" x2="${r(x2)}" y2="${r(y2)}"`;
      const body = stops(list);
      defs.push(
        shared[body]
          ? `<linearGradient id="${g}" href="#${shared[body]}" ${at}/>`
          : `<linearGradient id="${(shared[body] = g)}" gradientUnits="userSpaceOnUse" ${at}>${body}</linearGradient>`,
      );
      return `url(#${g})`;
    },
    /** a gradient made once and used by many parts */
    once(name, make) {
      return (shared[name] ??= make());
    },
    /** radial gradient in drawing units, with an optional focus point */
    radial(cx, cy, radius, list, fx = cx, fy = cy) {
      const g = next('r');
      defs.push(
        `<radialGradient id="${g}" gradientUnits="userSpaceOnUse" cx="${r(cx)}" cy="${r(cy)}" r="${r(radius)}" fx="${r(fx)}" fy="${r(fy)}">${stops(list)}</radialGradient>`,
      );
      return `url(#${g})`;
    },
    /** stores a path once; draw it again with use(), or clip with it */
    keep(path) {
      const p = next('p');
      defs.push(`<path id="${p}" d="${path}"/>`);
      return p;
    },
    /** clip path made of kept paths (their union) */
    clip(ids) {
      const c = next('c');
      defs.push(`<clipPath id="${c}">${ids.map(ref).join('')}</clipPath>`);
      return `url(#${c})`;
    },
    wrap(body) {
      const used = defs.join('') + body;
      const style = [...Object.entries({ ...paints, ...tones }), ...ramp().filter(([k]) => used.includes(`var(${k})`))]
        .map(([k, v]) => `${k}:${v}`)
        .join(';');
      return once(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="${size}" height="${size}" overflow="visible" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round" style="${style}"><defs>${defs.join('')}</defs>${body}</svg>`.replace(
          / d="([^"]+)"/g,
          (_, d) => ` d="${slim(d)}"`,
        ),
      );
    },
  };
}

/** The same path written with relative commands, to keep the file small. Takes absolute M L H V C Q Z. */
function slim(d) {
  const t = d.match(/[MLHVCQZ]|-?\d*\.?\d+/g);
  const n = (v) => String(v / 10).replace(/^(-?)0\./, '$1.');
  let out = '',
    i = 0,
    cmd = '',
    last = '',
    x = 0,
    y = 0,
    sx = 0,
    sy = 0;
  const put = (letter, values) => {
    let part = letter === last ? '' : letter;
    for (const v of values) {
      const s = n(v);
      const tail = part || out;
      part += s[0] !== '-' && /[\d.]$/.test(tail) ? ` ${s}` : s;
    }
    out += part;
    last = letter === 'm' ? 'l' : letter;
  };
  const num = () => Math.round(Number(t[i++]) * 10);
  while (i < t.length) {
    if (/[A-Z]/.test(t[i])) cmd = t[i++];
    if (cmd === 'Z') {
      out += 'z';
      last = 'z';
      [x, y] = [sx, sy];
      continue;
    }
    if (cmd === 'H') {
      const a = num();
      put('h', [a - x]);
      x = a;
      continue;
    }
    if (cmd === 'V') {
      const a = num();
      put('v', [a - y]);
      y = a;
      continue;
    }
    const count = cmd === 'C' ? 3 : cmd === 'Q' ? 2 : 1;
    const values = [];
    let ex = x,
      ey = y;
    for (let k = 0; k < count; k++) {
      ex = num();
      ey = num();
      values.push(ex - x, ey - y);
    }
    put(cmd.toLowerCase(), values);
    [x, y] = [ex, ey];
    if (cmd === 'M') [sx, sy, cmd] = [x, y, 'L'];
  }
  return out;
}

/** A tone of the rank's metal for a light level from 0 (turned away) to 1 (facing the light): 21 steps, named on the root. */
export const level = (v) => `var(--l${Math.round(Math.max(0, Math.min(1, v)) * 20)})`;
const ramp = () =>
  Array.from({ length: 21 }, (_, n) => {
    const x = (n / 20) * 7;
    const i = Math.min(6, Math.floor(x));
    const p = Math.round((x - i) * 100);
    return [`--l${n}`, `color-mix(in oklab,var(--t${i + 1}) ${p}%,var(--t${i}))`];
  });

export const fill = (d, f, extra = '') =>
  `<path d="${d}" fill="${f.startsWith('url') ? f : 'none'}" ${f.startsWith('url') ? '' : `style="fill:${f}"`}${extra}/>`;
export const line = (d, c, w, extra = '') =>
  c.startsWith('url')
    ? `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"${extra}/>`
    : `<path d="${d}" fill="none" stroke-width="${w}" style="stroke:${c}"${extra}/>`;
/** Draws a kept shape again with a paint. */
const use = (p, paint, extra = '') =>
  paint.startsWith('url')
    ? `<use href="#${p}" fill="${paint}"${extra}/>`
    : `<use href="#${p}" style="fill:${paint}"${extra}/>`;

/** An absolute path (M L H V C Q Z) as a closed list of points. */
export function flatten(d, steps = 14) {
  const t = d.match(/[MLHVCQZ]|-?\d*\.?\d+/g);
  const out = [];
  let i = 0,
    cmd = 'M',
    x = 0,
    y = 0;
  const num = () => Number(t[i++]);
  while (i < t.length) {
    if (/[A-Z]/.test(t[i])) cmd = t[i++];
    if (cmd === 'Z') continue;
    if (cmd === 'M' || cmd === 'L') out.push([(x = num()), (y = num())]);
    else if (cmd === 'H') out.push([(x = num()), y]);
    else if (cmd === 'V') out.push([x, (y = num())]);
    else {
      const c = [[x, y]];
      for (let k = 0; k < (cmd === 'C' ? 3 : 2); k++) c.push([num(), num()]);
      for (let s = 1; s <= steps; s++) {
        let q = c;
        while (q.length > 1)
          q = q
            .slice(1)
            .map((p, j) => [q[j][0] + (p[0] - q[j][0]) * (s / steps), q[j][1] + (p[1] - q[j][1]) * (s / steps)]);
        out.push(q[0]);
      }
      [x, y] = c.at(-1);
    }
  }
  return out.filter((p, k) => {
    const q = out[(k + 1) % out.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05;
  });
}

const inward = (pts) => {
  const area = pts.reduce(
    (s, p, i) => s + p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1],
    0,
  );
  const sign = area > 0 ? 1 : -1;
  return pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [(-(q[1] - p[1]) / len) * sign, ((q[0] - p[0]) / len) * sign];
  });
};

/** The outline moved inward by dist, with mitred corners. */
export function offset(pts, dist) {
  const n = inward(pts);
  return pts.map((p, i) => {
    const a = n[(i + n.length - 1) % n.length];
    const b = n[i];
    const k = dist / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
  });
}

const box = (pts) => {
  const x = pts.map((p) => p[0]);
  const y = pts.map((p) => p[1]);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
};

/** One chamfer between two rings: every side takes the tone of its angle to the light, equal tones share a path. */
function chamfer(outer, inner, normals, flip, lo, hi) {
  const count = outer.length;
  const tones = normals.map((n) => {
    const facing = (n[0] * LIGHT[0] + n[1] * LIGHT[1]) * flip; // normals point inward
    return Math.round((lo + (hi - lo) * (0.5 + 0.5 * facing)) * 14) / 14;
  });
  const buckets = new Map();
  for (let i = 0; i < count;) {
    let j = i + 1;
    while (j < count && tones[j] === tones[i]) j++;
    const run = Array.from({ length: j - i + 1 }, (_, k) => (i + k) % count);
    const d = poly([...run.map((k) => outer[k]), ...run.reverse().map((k) => inner[k])]);
    buckets.set(tones[i], (buckets.get(tones[i]) ?? '') + d);
    i = j;
  }
  return [...buckets]
    .map(([v, d]) => `<path d="${d}" stroke-width=".25" style="fill:${level(v)};stroke:${level(v)}"/>`)
    .join('');
}

/**
 * A bevelled frame of polished metal round any closed outline: outer chamfer, flat top, inner chamfer, thin bright
 * edges where the planes meet, and a dark groove to what lies inside. Returns the svg and the path of the inside.
 */
export function frame(a, d, { out = 2.2, top = 1.3, inner = 1.5, dim = 0, steps = 7 } = {}) {
  const p0 = flatten(d, steps);
  const p1 = offset(p0, out);
  const p2 = offset(p0, out + top);
  const p3 = offset(p0, out + top + inner);
  const n = inward(p0);
  const [x0, y0, x1, y1] = box(p0);
  const across = (stops) => a.grad(x0, y0, x0 + (x1 - x0) * 0.75, y1, stops);
  const up = a.vivid ? 0.1 : 0;
  const level_ = (v) => level(v > 0.5 ? v + up : v);
  const flat = across([
    [0, level_(0.92 - dim)],
    [0.17, level_(0.55 - dim)],
    [0.25, dim ? level_(0.9) : a.vivid ? 'var(--t7)' : 'var(--i3)'],
    [0.31, level_(0.5 - dim)],
    [0.57, level_(0.2 - dim)],
    [0.66, level_(0.82 - dim)],
    [0.74, level_(0.26 - dim)],
    [1, level_(0.06)],
  ]);
  const edge = across([
    [0, a.vivid ? 'var(--t7)' : 'var(--i1)', 1],
    [0.4, a.vivid ? 'var(--t6)' : 'var(--i3)', 0.55],
    [0.62, 'var(--t6)', 0.1],
    [0.85, 'var(--t6)', 0.55],
    [1, 'var(--t5)', 0.2],
  ]);
  let bright = '';
  p1.forEach((p, i) => {
    const q = p1[(i + 1) % p1.length];
    if (-(n[i][0] * LIGHT[0] + n[i][1] * LIGHT[1]) < 0.93) return;
    const on = (k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
    bright += `M${pt(on(0.08))}L${pt(on(0.92))}`;
  });
  const inside = a.keep(poly(p3));
  const svg =
    line(d, INK, 1.5) +
    chamfer(p0, p1, n, -1, a.vivid ? 0.02 : 0.04, 0.96 - dim + up) +
    `<path d="${poly(p1)}${poly(p2)}" fill="${flat}" fill-rule="evenodd" stroke="${edge}" stroke-width=".5"/>` +
    chamfer(p2, p3, n, 1, a.vivid ? 0.02 : 0.04, 0.9 - dim + up) +
    `<use href="#${inside}" fill="none" stroke-width="1.6" style="stroke:${INK}"/>` +
    (bright ? line(bright, WHITE, out < 1.2 || a.vivid ? 0.5 : 0.8) : '');
  return { svg, inside: poly(p3), id: inside };
}

/** One fine bevelled step that follows an outline: the edge of a raised inner panel, lit from the top left. */
export function step(a, d, { inset = 1.8, width = 1.4 } = {}) {
  const pts = flatten(d, 10);
  const n = inward(pts);
  const p0 = offset(pts, inset);
  const p1 = offset(pts, inset + width);
  return line(poly(p0), INK, 0.8) + chamfer(p0, p1, n, -1, 0.06, 0.96) + line(poly(p1), INK, 0.45, ' opacity=".6"');
}

/**
 * Curved enamel inside an outline: deepening quietly to the rim, one broad reflection plane whose edge is a single long
 * curve from rim to rim, and the one shadow the frame throws on it from the top left.
 */
export function enamel(a, d, kept, { black = false } = {}) {
  const pts = flatten(d, 16);
  const [x0, y0, x1, y1] = box(pts);
  const w = x1 - x0;
  const h = y1 - y0;
  const X = (u) => r(x0 + u * w);
  const Y = (v) => r(y0 + v * h);
  const id = kept ?? a.keep(d);
  const cut = a.clip([id]);
  const deep = (share) => `color-mix(in oklab,var(--c) ${share}%,var(--k))`;
  const body = a.radial(
    X(a.vivid ? 0.4 : 0.46),
    Y(a.vivid ? 0.38 : 0.44),
    h * (a.vivid ? 0.68 : 0.74),
    a.vivid
      ? [
          [0, 'var(--c)'],
          [0.42, 'var(--c)'],
          [0.68, deep(82)],
          [0.86, deep(66)],
          [1, deep(55)],
        ]
      : [
          [0, 'var(--t3)'],
          [0.46, 'var(--t3)'],
          [0.7, 'var(--t2)'],
          [0.86, 'var(--t1)'],
          [1, 'var(--t0)'],
        ],
  );
  const plane = `M${X(-0.1)} ${Y(-0.1)}H${X(1.1)}V${Y(0.16)}C${X(0.64)} ${Y(0.2)} ${X(0.2)} ${Y(0.38)} ${X(-0.1)} ${Y(0.74)}Z`;
  const shadow = `M0 0H128V128H0Z${poly(pts.map(([x, y]) => [x + 1.5, y + 2.4]))}`;
  const soft = `M${X(-0.1)} ${Y(-0.1)}H${X(1.1)}V${Y(0.3)}C${X(0.8)} ${Y(0.53)} ${X(0.36)} ${Y(0.64)} ${X(-0.1)} ${Y(0.6)}Z`;
  if (black)
    return (
      use(
        id,
        a.radial(X(0.4), Y(0.34), h * 0.7, [
          [0, 'color-mix(in oklab,var(--c) 30%,var(--k))'],
          [0.55, 'color-mix(in oklab,var(--c) 7%,var(--k))'],
          [1, 'var(--k)'],
        ]),
      ) +
      `<g clip-path="${cut}">` +
      fill(
        plane,
        a.grad(X(0), Y(0.55), X(0.9), Y(0.1), [
          [0, 'var(--t4)', 0.3],
          [0.5, 'var(--t3)', 0.18],
          [1, 'var(--t3)', 0.04],
        ]),
      ) +
      fill(
        `M0 ${Y(0.55)}H128V128H0Z`,
        a.grad(0, Y(0.55), 0, Y(1), [
          [0, 'var(--c)', 0],
          [1, 'var(--c)', 0.55],
        ]),
      ) +
      `<path d="${shadow}" fill-rule="evenodd" opacity=".75" style="fill:var(--k)"/>` +
      '</g>'
    );
  return (
    use(id, body) +
    `<g clip-path="${cut}">` +
    fill(
      plane,
      a.grad(
        X(0),
        Y(0.55),
        X(0.9),
        Y(0.1),
        a.vivid
          ? [
              [0, 'var(--t6)', 0.66],
              [0.5, 'var(--t5)', 0.4],
              [1, 'var(--t4)', 0.12],
            ]
          : [
              [0, 'var(--t6)', a.dark ? 0.7 : 0.78],
              [0.5, 'var(--t5)', 0.56],
              [1, 'var(--t4)', 0.3],
            ],
      ),
    ) +
    fill(
      soft,
      a.grad(X(0), Y(0.1), X(0.9), Y(0.5), [
        [0, 'var(--t6)', a.vivid ? 0.3 : 0.34],
        [1, 'var(--t5)', a.vivid ? 0.2 : 0.22],
      ]),
    ) +
    `<path d="${shadow}" fill-rule="evenodd" opacity=".55" style="fill:${INK}"/>` +
    '</g>'
  );
}

/** A soft contact shadow without blur: the caster, moved away from the light in two steps, seen only on the receiver. */
export function contact(a, casters, receivers, dx = 1.4, dy = 2.4, strength = 0.5) {
  const cut = a.clip(receivers);
  const cast = (k, op) =>
    `<g transform="translate(${r(dx * k)} ${r(dy * k)})" opacity="${r(op)}" style="fill:${INK}">${casters.map(ref).join('')}</g>`;
  return `<g clip-path="${cut}">${cast(1.35, strength * 0.55)}${cast(0.6, strength * 0.8)}</g>`;
}

/**
 * The shape of one feather from its root to its tip, on the left of the shield. at(u, v) gives the point u along it and
 * v across it (-0.5 the upper edge, 0.5 the lower), in the coordinates of its own side. feather() draws side 1 from
 * the left shape in the mirror, with the right wing's own light, so both wings share one set of paths.
 */
export function featherShape([rootY, tipX, tipY], width, pointed, side) {
  const rootX = 46;
  const len = Math.hypot(tipX - rootX, tipY - rootY);
  const cos = (tipX - rootX) / len;
  const sin = (tipY - rootY) / len;
  const shape = (mirrored) => {
    const at = (u, v) => {
      const across = v * width + width * 1.2 * u * (1 - u);
      const x = rootX + u * len * cos + across * sin;
      return [mirrored ? 128 - x : x, rootY + u * len * sin - across * cos];
    };
    const P = (u, v) => pt(at(u, v));
    const tip = pointed
      ? `${P(0.76, -0.54)} ${P(1.07, -0.27)}C${P(0.98, 0)} ${P(0.82, 0.3)} ${P(0.62, 0.44)}C${P(0.42, 0.56)} ${P(0.2, 0.52)}`
      : `${P(0.74, -0.56)} ${P(1.03, -0.36)}C${P(1.01, 0.04)} ${P(0.88, 0.38)} ${P(0.68, 0.48)}C${P(0.46, 0.58)} ${P(0.22, 0.52)}`;
    return { at, P, blade: `M${P(0, -0.5)}C${P(0.36, -0.6)} ${tip} ${P(0, 0.5)}Z` };
  };
  return { ...shape(side > 0), left: shape(false), side, width, pointed, len };
}

/**
 * One feather with a rounded body, a raised shaft with a lit and a shaded side, an even fan of engraved barbs, and a lit
 * upper edge. `below` are the blades it lies on (the ids that earlier calls returned): they get its contact shadow.
 * Returns the svg and its own blade.
 */
export function feather(a, f, below = [], { barbs = true } = {}) {
  const { side, pointed } = f;
  const { at, P } = f.left;
  const part = (d) => a.once(d, () => a.keep(d));
  const id = part(f.left.blade);
  const self = side < 0 ? id : { p: id, m: true };
  // the light is not mirrored: the far wing is a little deeper
  const far = side > 0 ? (a.vivid ? 0.03 : 0.1) : 0;
  const up = at(0.5, -0.55);
  const down = at(0.5, 0.56);
  const body = a.grad(
    up[0],
    up[1],
    down[0],
    down[1],
    a.vivid
      ? [
          [0, level(0.62 - far)],
          [0.14, level(0.45 - far)],
          [0.47, level(0.43 - far)],
          [0.57, level(0.24 - far)],
          [0.86, level(0.15 - far)],
          [1, level(0.27 - far)],
        ]
      : [
          [0, level(0.76 - far)],
          [0.22, level(0.64 - far)],
          [0.5, level(0.45 - far)],
          [0.56, level(0.33 - far)],
          [0.86, level(0.2 - far)],
          [1, level(0.32 - far)],
        ],
  );
  // the wing's own run of light, from the root to the tips: occlusion at the roots, then toward or away from the source.
  // Both runs are written for the left wing; the mirror turns the second one over to the right.
  const run = (list) => a.grad(46, 0, -2, 0, list);
  const along = a.once(`along${side}`, () =>
    run(
      a.vivid
        ? [
            [0, INK, 0.34],
            [0.34, INK, 0],
            [1, INK, 0],
          ]
        : side < 0
          ? [
              [0, INK, 0.62],
              [0.36, INK, 0],
              [0.7, WHITE, 0],
              [1, WHITE, 0.07],
            ]
          : [
              [0, INK, 0.55],
              [0.3, INK, 0],
              [0.42, WHITE, 0.1],
              [0.62, INK, 0],
              [1, INK, 0.28],
            ],
    ),
  );
  const edge = a.once(`edge${side}`, () =>
    run(
      a.vivid
        ? [
            [0, 'var(--t6)', 0.6],
            [0.45, 'var(--t7)', 1],
            [0.82, 'var(--t7)', 1],
            [1, WHITE, side < 0 ? 0.9 : 0.7],
          ]
        : [
            [0, 'var(--t5)', 0.1],
            [0.45, 'var(--t7)', side < 0 ? 0.9 : 0.65],
            [0.8, WHITE, side < 0 ? 1 : 0.75],
            [1, 'var(--t7)', 0.6],
          ],
    ),
  );
  const end = pointed ? 0.97 : 0.94;
  const shaftLit = `M${P(0.04, -0.12)}C${P(0.36, -0.16)} ${P(0.66, -0.18)} ${P(end, -0.27)}C${P(0.66, -0.09)} ${P(0.36, -0.03)} ${P(0.04, 0.02)}Z`;
  const shaftShade = `M${P(0.04, 0.02)}C${P(0.36, -0.03)} ${P(0.66, -0.09)} ${P(end, -0.27)}C${P(0.66, 0)} ${P(0.36, 0.08)} ${P(0.04, 0.13)}Z`;
  const shaftV = (u) => 0.02 - 0.19 * u * u - 0.08 * u;
  let cuts = '';
  let lit = '';
  const du = (barbs === true ? 3.5 : barbs) / f.len; // equal steps along the shaft
  const wide = barbs !== true; // fewer, stronger lines that still read at 136 px
  const reach = (wide ? 7.5 : 6) / f.len;
  const belly = (u) => (u < 0.6 ? 0.4 : 1 - u);
  for (let u = 0.15; barbs && u + reach <= 0.9; u += du) {
    for (const vane of [-1, 1]) {
      const v0 = shaftV(u) + (vane < 0 ? -0.1 : 0.12);
      const v1 = vane < 0 ? -0.4 : belly(u + reach);
      const barb = [at(u, v0), at(u + reach * 0.5, v0 + (v1 - v0) * 0.65), at(u + reach, v1)];
      const trace = (dy) => {
        const [p, q, e] = barb.map(([x, y]) => pt([x, y + dy]));
        return `M${p}Q${q} ${e}`;
      };
      cuts += trace(0);
      lit += trace(wide ? 0.85 : 0.55);
    }
  }
  const groove = a.once(`groove${side}`, () =>
    run([
      [0, INK, a.vivid ? 0.55 : 0.85],
      [0.55, INK, a.vivid ? 0.4 : 0.6],
      [1, INK, 0],
    ]),
  );
  const ridge = a.once(`ridge${side}`, () =>
    run(
      a.vivid
        ? [
            [0, 'var(--t5)', 0.7],
            [0.55, 'var(--t5)', 0.5],
            [1, 'var(--t5)', 0],
          ]
        : [
            [0, 'var(--t6)', side < 0 ? 0.9 : 0.65],
            [0.55, 'var(--t6)', side < 0 ? 0.7 : 0.5],
            [1, 'var(--t6)', 0],
          ],
    ),
  );
  const crest = `M${P(0.06, -0.47)}C${P(0.38, -0.54)} ${P(0.72, -0.5)} ${P(pointed ? 1 : 0.97, pointed ? -0.3 : -0.36)}`;
  const stroke = (d, c, w, extra = '') =>
    `<use href="#${part(d)}" fill="none" stroke-width="${w}"${c.startsWith('url') ? ` stroke="${c}"` : ` style="stroke:${c}"`}${extra}/>`;
  const drawn =
    use(id, body, ` stroke-width=".9" style="stroke:${INK}"`) +
    use(id, along) +
    (barbs
      ? `<g clip-path="${a.once(`cut${id}`, () => a.clip([id]))}">${stroke(cuts, groove, wide ? 0.95 : 0.55)}${stroke(lit, ridge, wide ? 0.6 : 0.4)}</g>`
      : '') +
    use(part(shaftShade), level(0.12)) +
    use(part(shaftLit), level(side < 0 ? 0.92 : 0.8)) +
    stroke(crest, edge, a.vivid ? 1.2 : 0.95);
  const svg =
    (below.length ? contact(a, [self], below, 1.2, 2.6, a.vivid ? 0.55 : 0.62) : '') +
    (side < 0 ? drawn : `<g transform="${MIRROR}">${drawn}</g>`);
  return { svg, id: self };
}

/**
 * A cut stone, a lozenge w by h (half sizes): four large girdle facets and a table. The light falls in at the upper
 * left, crosses the stone and comes out at the lower right; one short bright edge where the upper left meets the lamp.
 * `coloured` gives a stone of the rank colour, else a white one.
 */
export function stone(
  a,
  cx,
  cy,
  w,
  h,
  { coloured = false, girdle, table: share = 0.48, lit = false, tiny = false, inside = false } = {},
) {
  if (tiny)
    return (
      fill(
        poly([
          [cx, cy - h],
          [cx + w, cy],
          [cx, cy + h],
          [cx - w, cy],
        ]),
        'var(--i1)',
        ` stroke-width="1" style="fill:var(--i1);stroke:${INK}"`,
      ) +
      fill(
        poly([
          [cx, cy - h],
          [cx + w, cy],
          [cx, cy + h],
        ]),
        'var(--i3)',
      ) +
      fill(
        poly([
          [cx, cy - h],
          [cx, cy],
          [cx - w, cy],
        ]),
        WHITE,
      )
    );
  // girdle: any four corners (top, right, bottom, left) round (cx, cy), for a stone that is not a plain lozenge
  const g = girdle ?? [
    [cx, cy - h],
    [cx + w, cy],
    [cx, cy + h],
    [cx - w, cy],
  ];
  const t = g.map(([x, y]) => [cx + (x - cx) * share, cy + (y - cy) * share]);
  // upper right, lower right (the light leaving), lower left, upper left (the light falling in)
  const tones = coloured
    ? ['var(--t3)', 'var(--t6)', 'var(--t1)', 'var(--t5)']
    : ['var(--i2)', 'var(--w)', 'var(--i3)', 'var(--i1)'];
  const facets = [0, 1, 2, 3].map((i) => fill(poly([g[i], g[(i + 1) % 4], t[(i + 1) % 4], t[i]]), tones[i])).join('');
  const table = a.grad(
    cx - w * 0.45,
    cy - h * 0.45,
    cx + w * 0.4,
    cy + h * 0.4,
    coloured
      ? lit
        ? [
            [0, 'var(--t4)'],
            [1, 'var(--t3)'],
          ]
        : [
            [0, 'var(--t0)'],
            [0.5, 'var(--t3)'],
            [1, 'var(--t7)'],
          ]
      : [
          [0, 'var(--i3)'],
          [0.55, 'var(--i1)'],
          [1, 'var(--w)'],
        ],
  );
  // inside: the bright edge is drawn a little within the facet, clear of the outline
  const on = (k) => {
    const [x, y] = [g[3][0] + (g[0][0] - g[3][0]) * k, g[3][1] + (g[0][1] - g[3][1]) * k];
    return inside ? [x + (cx - x) * 0.16, y + (cy - y) * 0.16] : [x, y];
  };
  return (
    line(poly(g), INK, 1.1) +
    facets +
    fill(poly(t), table) +
    (lit ? line(poly(t), 'var(--t6)', 0.4) : '') +
    (a.dark
      ? fill(
          poly(g),
          a.radial(cx + w * 0.3, cy + h * 0.3, Math.max(w, h) * 0.8, [
            [0, coloured ? 'var(--t7)' : 'var(--w)', 0.6],
            [1, 'var(--t6)', 0],
          ]),
        )
      : '') +
    line(`M${pt(on(inside ? 0.28 : 0.2))}L${pt(on(inside ? 0.72 : 0.8))}`, WHITE, Math.min(0.75, w * 0.12 + 0.2))
  );
}

/** The eight corners of a cut octagon round (cx, cy), half sizes w and h, corners cut by c: top edge first, clockwise. */
export const octagon = (cx, cy, w, h, c) => [
  [cx - w + c, cy - h],
  [cx + w - c, cy - h],
  [cx + w, cy - h + c],
  [cx + w, cy + h - c],
  [cx + w - c, cy + h],
  [cx - w + c, cy + h],
  [cx - w, cy + h - c],
  [cx - w, cy - h + c],
];

/**
 * A step-cut stone (the emerald): two rings of eight step facets and a flat table, every edge hard. Dark facets stand
 * beside near white ones; the lamp shows at the upper left, and it comes out again inside the lower right as two facets
 * of bright colour.
 */
export function stepCut(a, cx, cy, w, h, c) {
  const rings = [
    [1, 1, 1],
    [0.77, 0.83, 0.76],
    [0.6, 0.69, 0.6],
  ].map(([x, y, z]) => octagon(cx, cy, w * x, h * y, c * z));
  const lit = 'oklch(from var(--c) calc(l + .2) calc(c * 1.25) calc(h - 4))';
  const deep = 'color-mix(in oklab,var(--c) 42%,var(--k))';
  // faces clockwise from the top edge: the lamp is at the upper left, the lower right turns away from it
  const tones = [
    ['var(--i1)', 'var(--t4)', 'var(--t1)', deep, 'var(--t0)', 'var(--t2)', 'var(--t6)', 'var(--w)'],
    ['var(--i2)', 'var(--t3)', 'var(--t2)', 'var(--t1)', 'var(--t2)', 'var(--t4)', 'var(--t5)', 'var(--i1)'],
  ];
  const steps = [0, 1]
    .map((n) =>
      tones[n]
        .map((tone, i) => {
          const j = (i + 1) % 8;
          return fill(poly([rings[n][i], rings[n][j], rings[n + 1][j], rings[n + 1][i]]), tone);
        })
        .join(''),
    )
    .join('');
  const t = rings[2];
  // the heart of the stone is a hipped roof: two long faces meet on a ridge, a short one closes each end
  const top = [cx, cy - h * 0.3];
  const low = [cx, cy + h * 0.3];
  const table =
    fill(poly([t[7], t[0], t[1], t[2], top]), 'var(--t4)') +
    fill(poly([t[5], t[6], t[7], top, low]), lit) +
    fill(poly([t[2], t[3], t[4], low, top]), 'var(--t2)') +
    fill(poly([t[4], t[5], low]), 'var(--t5)') +
    line(`M${pt(top)}L${pt(low)}`, 'var(--t7)', 0.45);
  return (
    line(poly(rings[0]), INK, 1.2) +
    steps +
    table +
    line(poly(t), 'var(--i2)', 0.35) +
    line(poly(rings[1]), 'var(--i3)', 0.3)
  );
}

/**
 * A raised star (any closed outline round a centre): one facet for each side of the outline, lit by its angle, sharp
 * ridges, and its shadow on the kept shape beneath it. White metal, lit from inside on a dark page.
 */
export function star(a, pts, [cx, cy], { on, metal = false, shares } = {}) {
  const id = a.keep(poly(pts));
  const facets = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    let n = [q[1] - p[1], -(q[0] - p[0])];
    if (n[0] * ((p[0] + q[0]) / 2 - cx) + n[1] * ((p[1] + q[1]) / 2 - cy) < 0) n = [-n[0], -n[1]];
    const v = 0.5 + 0.5 * ((n[0] * LIGHT[0] + n[1] * LIGHT[1]) / Math.hypot(...n));
    const share = shares ? shares[i] : Math.round(66 * (1 - v) ** 1.2);
    return fill(
      poly([[cx, cy], p, q]),
      metal ? level(0.16 + 0.82 * v) : `color-mix(in oklab,var(--c) ${share}%,var(--w))`,
    );
  });
  const ridges = pts.map((p) => `M${pt([cx, cy])}L${pt([cx + (p[0] - cx) * 0.94, cy + (p[1] - cy) * 0.94])}`).join('');
  return (
    (on ? contact(a, [id], [on], 1.7, 2.7, 0.7) : '') +
    use(id, 'var(--i2)', ` stroke-width="1" style="fill:var(--i2);stroke:${INK}"`) +
    facets.join('') +
    line(ridges, metal ? 'var(--t7)' : WHITE, 0.3, ' opacity=".8"') +
    (a.dark && !metal && !shares
      ? use(
          id,
          a.radial(cx, cy, 17, [
            [0, 'var(--w)', 0.6],
            [0.3, 'var(--w)', 0.12],
            [1, 'var(--t6)', 0],
          ]),
        )
      : '')
  );
}
