// Three ideas for Specialist, and one step more for Pupil, in the family's hand: the same shield and engraved stripes,
// no wings, no crown, no wreath, no second frame.
import { atelier, fill, formOf, miniForm, part, path, r1, shield, stroke } from './workshop.mjs';
import { chevrons } from './parts.mjs';

/** Very light mint and mid mint of the rank's own hue, for the faces of a cut stone. */
const MINT = 'color-mix(in oklab,var(--c) 22%,var(--w))';
const PALE = 'color-mix(in oklab,var(--c) 58%,var(--w))';

const lozenge = (x, y, w, h) => `M${x} ${r1(y - h)}L${r1(x + w)} ${y}L${x} ${r1(y + h)}L${r1(x - w)} ${y}Z`;
const lower = (body, y) => `<g transform="translate(0 ${y})">${body}</g>`;

/* ---------- the cut field: a bevelled panel inside the shield ---------- */

const PANEL = 'M47.5 31H80.5V60C80.5 71.5 74 79.8 64 87C54 79.8 47.5 71.5 47.5 60Z';

/** Bevels lit from the upper left, one mitre line at each head corner and at the point, then the flat field. */
function cutField(a, form, deep) {
  const field = deep
    ? a.gradient(
        'p',
        [
          [0, 'var(--s)'],
          [0.45, 'var(--s)'],
          [1, 'var(--d)'],
        ],
        0.3,
        1,
      )
    : a.gradient(
        'p',
        [
          [0, 'var(--c)'],
          [0.7, 'var(--c)'],
          [1, 'var(--s)'],
        ],
        0.3,
        1,
      );
  if (form !== 'full') return deep ? part(PANEL, field, 1.8) : '';
  return (
    fill('M44.5 27H83.5L80.5 31H47.5Z', 'var(--h)') +
    fill('M44.5 27L47.5 31V60C47.5 71.5 54 79.8 64 87V92C51.5 84.5 43 74 43 60V28.5Z', 'var(--m)') +
    fill('M83.5 27L80.5 31V60C80.5 71.5 74 79.8 64 87V92C76.5 84.5 85 74 85 60V28.5Z', 'var(--s)') +
    part(PANEL, field, 1.2) +
    stroke('M44.8 27.6L47.5 31M83.2 27.6L80.5 31M64 87V91.6', 'var(--d)', 0.9) +
    stroke('M48.9 60V32.4H79.1', 'var(--h)', 0.8)
  );
}

/* ---------- stones ---------- */

/** The eight corners of a cut stone: top edge first, then clockwise. */
const corners = (cy, w, h, c) =>
  [
    [64 - w + c, cy - h],
    [64 + w - c, cy - h],
    [64 + w, cy - h + c],
    [64 + w, cy + h - c],
    [64 + w - c, cy + h],
    [64 - w + c, cy + h],
    [64 - w, cy + h - c],
    [64 - w, cy - h + c],
  ].map(([x, y]) => `${r1(x)} ${r1(y)}`);
const outline = (p) => `M${p.join('L')}Z`;
/** One step of the cut: the eight faces between two octagons, faces of one paint joined. */
function step(outer, inner, paints) {
  const faces = new Map();
  paints.forEach((paint, i) => {
    const j = (i + 1) % 8;
    faces.set(paint, `${faces.get(paint) ?? ''}M${outer[i]}L${outer[j]}L${inner[j]}L${inner[i]}Z`);
  });
  return [...faces].map(([paint, d]) => fill(d, paint)).join('');
}

/** The emerald: a step cut in a metal bezel. The inner step turns the light back, so the stone glows from inside. */
function emerald(a, form, cy, k = 1) {
  const full = form === 'full';
  const oct = (w, h, c) => corners(cy, w * k, h * k, c * k);
  const bezel = part(outline(oct(14.6, 20.6, 7.6)), a.metal, full ? 1.8 : 3.2);
  const stone = oct(11.8, 17.8, 6.2);
  const table = oct(5.4, 10, 2.8);
  if (!full)
    return (
      bezel +
      fill(outline(stone), MINT) +
      fill(
        `M${stone[2]}L${stone[3]}L${stone[4]}L${stone[5]}L${table[5]}L${table[4]}L${table[3]}L${table[2]}Z`,
        'var(--c)',
      ) +
      fill(outline(table), PALE)
    );
  const mid = oct(8.6, 14, 4.4);
  return (
    path(outline(oct(14.6, 20.6, 7.6)), 'fill:var(--d);opacity:.5;transform:translate(1px,2px)') +
    bezel +
    part(outline(stone), 'var(--c)', 1.2) +
    step(stone, mid, [MINT, 'var(--h)', 'var(--c)', 'var(--s)', 'var(--s)', 'var(--c)', PALE, 'var(--w)']) +
    step(mid, table, ['var(--c)', 'var(--s)', 'var(--h)', MINT, 'var(--w)', PALE, 'var(--h)', 'var(--c)']) +
    fill(
      outline(table),
      a.gradient(
        't',
        [
          [0, 'var(--c)'],
          [0.5, 'var(--h)'],
          [1, MINT],
        ],
        1,
        1,
      ),
    ) +
    stroke(
      [1, 3, 5, 7].map((i) => `M${stone[i]}L${table[i]}`).join('') + outline(mid),
      'var(--w)',
      0.45,
      ';opacity:.8',
    ) +
    fill(`M${r1(60.2)} ${r1(cy - 7)}L${r1(64.4)} ${r1(cy - 7.4)}L${r1(60.2)} ${r1(cy)}Z`, 'var(--w)')
  );
}

/** A diamond with a table: four bevels, each with its own light. */
function brilliant(a, form, cy, w, h) {
  const full = form === 'full';
  const tw = w * 0.48;
  const th = h * 0.48;
  const all = lozenge(64, cy, w, h);
  if (!full) return part(all, 'var(--w)', 2) + fill(`M64 ${r1(cy - h)}L${r1(64 + w)} ${cy}L64 ${r1(cy + h)}Z`, PALE);
  const face = (from, to, paint) => fill(`M${from}L${to}L64 ${cy}Z`, paint);
  const top = `64 ${r1(cy - h)}`;
  const right = `${r1(64 + w)} ${cy}`;
  const foot = `64 ${r1(cy + h)}`;
  const left = `${r1(64 - w)} ${cy}`;
  return (
    path(all, 'fill:var(--d);opacity:.5;transform:translate(1px,2px)') +
    face(left, top, 'var(--w)') +
    face(top, right, MINT) +
    face(right, foot, 'var(--h)') +
    face(foot, left, PALE) +
    part(
      lozenge(64, cy, r1(tw), r1(th)),
      a.gradient(
        'b',
        [
          [0, MINT],
          [1, 'var(--w)'],
        ],
        1,
        1,
      ),
      0.7,
    ) +
    fill(`M64 ${r1(cy - th)}L${r1(64 + tw)} ${cy}L64 ${r1(cy + th)}Z`, PALE, ';opacity:.7') +
    stroke(all, 'var(--d)', 1)
  );
}

/** A small stone set on the shield's point. */
const pointStone = (a, form) =>
  form === 'full'
    ? part(lozenge(64, 97, 5.6, 6.8), a.metal, 1.6) +
      fill(lozenge(64, 97, 2.8, 3.8), 'var(--w)') +
      fill('M64 93.2L66.8 97L64 100.8Z', PALE)
    : part(lozenge(64, 97, 6.6, 7.6), a.metal, 3) + fill(lozenge(64, 97, 3.4, 4.4), 'var(--w)');

/* ---------- the three ideas ---------- */

/** Up to 28 px: the two stripes of the family under the idea's own stone. */
function mini(size, own) {
  const a = atelier('specialist', size);
  return a.wrap(miniForm(a, 'specialist', { kind: 'diamond', stripes: 2, big: false }).replace(/$/, own));
}
/** A pointed stone, half in shade: a cut emerald with its frame reads as a padlock at this size. */
const miniStone = () => fill('M64 15L78 30L64 45L50 30Z', 'var(--w)') + fill('M64 15L78 30L64 45Z', MINT);

/** (a) The cut emerald: a deep bevelled field, a large step-cut stone, two engraved bars, a stone on the point. */
export function cutEmerald(rank, size) {
  const form = formOf(size);
  if (form === 'mini') return mini(size, miniStone());
  const a = atelier('specialist', size);
  return a.wrap(
    lower(
      lower(chevrons(a, form, 2), 2) +
        shield(a, form) +
        cutField(a, form, true) +
        emerald(a, form, 57) +
        pointStone(a, form),
      -9,
    ),
  );
}

/** Pupil, one step more: a slightly cut field and a better stone over its one stripe. */
export function pupilStep(rank, size) {
  const form = formOf(size);
  const a = atelier('pupil', size);
  if (form === 'mini') return a.wrap(miniForm(a, 'pupil', { kind: 'diamond', stripes: 1, big: false }));
  const full = form === 'full';
  return a.wrap(
    lower(
      chevrons(a, form, 1) +
        shield(a, form) +
        cutField(a, form, false) +
        brilliant(a, form, 57, full ? 10.5 : 12, full ? 15.5 : 17.5),
      -3,
    ),
  );
}
