// Studio's engraved parts: crown, stripes and the Legendary glory. Same signatures and paints as core-first-round.
import { fill, r1, stroke } from './workshop.mjs';

/** A struck part: the dark outline with sharp corners, so that points stay points. */
const struck = (d, f, w) =>
  `<path d="${d}" style="fill:${f};stroke:var(--d);stroke-width:${w};stroke-linejoin:miter;stroke-miterlimit:6"/>`;
const lozenge = (x, y, w, h) =>
  `M${r1(x)} ${r1(y - h)}L${r1(x + w)} ${r1(y)}L${r1(x)} ${r1(y + h)}L${r1(x - w)} ${r1(y)}Z`;
const rightHalf = (x, y, w, h) => `M${r1(x)} ${r1(y - h)}L${r1(x + w)} ${r1(y)}L${r1(x)} ${r1(y + h)}Z`;
/** Stones in their dark settings: a white face, the half turned from the light tinted. */
const stones = (list, full) =>
  (full ? fill(list.map(([x, y, w, h]) => lozenge(x, y, w + 1.1, h + 1.3)).join(''), 'var(--d)') : '') +
  fill(list.map(([x, y, w, h]) => lozenge(x, y, w, h)).join(''), 'var(--w)') +
  (full
    ? fill(list.map(([x, y, w, h]) => rightHalf(x, y, w, h)).join(''), 'color-mix(in oklab,var(--c) 34%,var(--w))')
    : '');

/*
 * The crown's band runs down to y 26, behind the head of the shield (top y 22): draw it before shield() and it is seated
 * with no gap. Its points are tall with deep gaps, so it is still a crown at 32 px; the middle one stands highest.
 */
const CROWNS = {
  3: {
    body: 'M47 17L39.5-2L55 10.5L64-6L73 10.5L88.5-2L81 17Z',
    shade: 'M64-6L73 10.5L64 14ZM88.5-2L81 17L76 13ZM39.5-2L55 10.5L50 14Z',
    line: 'M47 12.5L43 3L55.4 12.6L64-1.5L72.6 12.6L85 3L81 12.5',
    band: 'M46 14.5H82L84.5 17L82.5 26H45.5L43.5 17Z',
    stones: [
      [64, 18.4, 3, 2.9],
      [53.5, 18.4, 2.3, 2.5],
      [74.5, 18.4, 2.3, 2.5],
    ],
    ends: [45.8, 82.2],
  },
  5: {
    body: 'M45 17L36 0L48.5 10L52-2.5L58.5 11L64-8.5L69.5 11L76-2.5L79.5 10L92 0L83 17Z',
    shade: 'M64-8.5L69.5 11L64 14ZM76-2.5L79.5 10L74 13ZM92 0L83 17L80 12ZM52-2.5L58.5 11L53 13ZM36 0L48.5 10L45 13Z',
    line: 'M44.8 12.4L39.8 3.6L49 12L52.2 1.4L58.8 12.8L64-4.2L69.2 12.8L75.8 1.4L79 12L88.2 3.6L83.2 12.4',
    band: 'M44 14.5H84L86.5 17L84 26H44L41.5 17Z',
    stones: [
      [64, 18.4, 2.7, 2.9],
      [56, 18.4, 2, 2.5],
      [72, 18.4, 2, 2.5],
      [48.6, 18.4, 1.7, 2.2],
      [79.4, 18.4, 1.7, 2.2],
    ],
    // the crown of five also carries a stone in each of its three tall points
    jewels: [
      [64, 4.4, 1.9, 4],
      [52.6, 6.6, 1.2, 2.5],
      [75.4, 6.6, 1.2, 2.5],
    ],
    ends: [44.2, 83.8],
  },
};

export function crown(a, form, points) {
  const full = form === 'full';
  const c = CROWNS[points];
  if (!full) {
    const wide = c.stones.slice(0, 3).map(([x, y]) => [points === 3 ? x : 64 + (x - 64) * 1.45, y, 2.6, 3]);
    return struck(c.body, a.metal, 3) + struck(c.band, a.metal, 3) + stones(wide, false);
  }
  const [from, to] = c.ends;
  return (
    struck(c.body, a.metal, 1.7) +
    fill(c.shade, 'var(--s)', ';opacity:.6') +
    stroke(c.line, 'var(--h)', 1) +
    struck(c.band, a.metal, 1.7) +
    stroke(`M${from} 16.2H${to}`, 'var(--h)', 0.8) +
    stones([...c.stones, ...(c.jewels ?? [])], true)
  );
}

/**
 * Engraved stripes: each bar is cut by a groove into a double line, both ends are sharp. The first bar's notch
 * stands 5 units clear of the shield's point (y 98), and the bars stand the same distance apart.
 */
export function chevrons(a, form, count) {
  if (!count) return '';
  const full = form === 'full';
  const t = full ? 8.4 : 9.4;
  const step = full ? 12.6 : 13.4;
  const top = full ? 94.4 : 94.6;
  let bars = '';
  let shade = '';
  let groove = '';
  let light = '';
  for (let i = 0; i < count; i++) {
    const y = r1(top + step * i);
    bars += `M40 ${y}L64 ${r1(y + 10)}L88 ${y}V${r1(y + t)}L64 ${r1(y + 10 + t)}L40 ${r1(y + t)}Z`;
    shade += `M64 ${r1(y + 10)}L88 ${y}V${r1(y + t)}L64 ${r1(y + 10 + t)}Z`;
    groove += `M41 ${r1(y + t / 2)}L64 ${r1(y + 10 + t / 2)}L87 ${r1(y + t / 2)}`;
    light += `M41.2 ${r1(y + 1.7)}L64 ${r1(y + 11.3)}L86.8 ${r1(y + 1.7)}M41.2 ${r1(y + t / 2 + 1.5)}L64 ${r1(y + 11.3 + t / 2)}L86.8 ${r1(y + t / 2 + 1.5)}`;
  }
  return (
    struck(bars, a.metal, full ? 1.8 : 3) +
    fill(shade, 'var(--s)', ';opacity:.55') +
    (full
      ? stroke(groove, 'var(--d)', 1.5, ';stroke-linecap:butt;stroke-linejoin:miter') +
        stroke(light, 'var(--h)', 0.9, ';stroke-linecap:butt;stroke-linejoin:miter')
      : '')
  );
}
