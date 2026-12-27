import { type Children, el, svg } from '@/core/dom/create-element';
import { dayKey } from '@/platforms/codeforces/activity-days';

import { dayTip } from '../activity-heatmap';
import { boxPath, circlePath, markOf, path, PREVIEW, previewOf, round, steady } from './drawing';
import type { ActivityRange } from './looks';
import { type Drawing, isNarrow, type Place, svgLook } from './svg-look';

interface Day {
  readonly date: Date;
  readonly level: number;
}

const TIP_DAY = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short' });
const daysText = (days: number): string => `${String(days)} ${days === 1 ? 'day' : 'days'}`;

function daysOf({ days, from, to }: ActivityRange): Day[] {
  const all: Day[] = [];
  for (let date = from; date <= to; date = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1))
    all.push({ date, level: days.get(dayKey(date)) ?? 0 });
  return all;
}

const text = (className: string, x: number, y: number, content: string, anchor = 'middle'): SVGTextElement =>
  svg('text', { class: className, x: round(x), y: round(y), 'text-anchor': anchor }, content);

const sentence = (content: string): HTMLElement => el('span', { class: 'oc-activity-sentence' }, content);

/** The names of the months under a row, each at its first day, where there is room for it. */
function monthNames(days: readonly Day[], from: number, to: number, xOf: (day: number) => number, y: number): Children {
  const names: SVGTextElement[] = [];
  let free = -Infinity;
  const end = xOf(to + 1);
  for (let day = from; day <= to; day++) {
    const date = days[day]?.date;
    const x = xOf(day);
    if (date?.getDate() !== 1 || x < free || x + 22 > end) continue;
    names.push(text('oc-activity-label', x, y, MONTH.format(date), 'start'));
    free = x + 32;
  }
  return names;
}

interface Run {
  readonly start: number;
  readonly length: number;
}

function runsOf(days: readonly Day[]): Run[] {
  const runs: { start: number; length: number }[] = [];
  days.forEach(({ level }, day) => {
    if (!level) return;
    const last = runs.at(-1);
    if (last && last.start + last.length === day) last.length++;
    else runs.push({ start: day, length: 1 });
  });
  return runs;
}

interface Seed {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly day: number;
  readonly run: Run;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** A run of a week or more has its seeds in the spiral of a sunflower; a shorter one is a small spray. */
const HEAD_FROM = 7;
const headRadius = (length: number, seed: number): number =>
  length === 1 ? seed * 0.8 : length < HEAD_FROM ? seed * 2.5 : seed * Math.sqrt(length) + 1;

interface Flower {
  readonly foot: number;
  readonly ground: number;
  readonly rise: number;
  readonly lean: number;
  readonly seed: number;
  readonly leaf: number;
  readonly min: number;
  readonly max: number;
}

/** One run as a flower: a stem from the ground, one leaf for each full week and one seed for each day. */
function flower(run: Run, levelOf: (day: number) => number, place: Flower) {
  const { foot, ground, rise, seed } = place;
  const { length, start } = run;
  const r = headRadius(length, seed);
  const cx = Math.min(place.max - r - 2, Math.max(place.min + r + 2, foot + place.lean));
  const cy = ground - rise;
  const bend = (t: number): [number, number] => [
    foot * (1 - t) ** 2 + 2 * foot * t * (1 - t) + cx * t * t,
    ground * (1 - t) ** 2 + 2 * (ground - rise * 0.55) * t * (1 - t) + cy * t * t,
  ];
  const stem = `M${round(foot)} ${round(ground)}Q${round(foot)} ${round(ground - rise * 0.55)} ${round(cx)} ${round(cy)}`;
  const weeks = Math.floor(length / 7);
  const room = Math.max(0.2, (rise - r - 3) / rise);
  let leaves = '';
  for (let week = 0; week < weeks; week++) {
    const [x, y] = bend(room * (0.14 + (0.8 * (week + 0.5)) / weeks));
    const side = (week % 2 ? 1 : -1) * place.leaf;
    const up = place.leaf;
    leaves += `M${round(x)} ${round(y)}q${round(side * 0.25)} ${round(-up * 0.75)} ${round(side)} ${round(-up * 0.72)}q${round(-side * 0.2)} ${round(up * 0.72)} ${round(-side)} ${round(up * 0.72)}Z`;
  }
  let twigs = '';
  const seeds = Array.from({ length }, (_, at): Seed => {
    const day = start + at;
    if (length === 1) return { x: cx, y: cy, r: seed * 0.76, day, run };
    let x: number;
    let y: number;
    if (length < HEAD_FROM) {
      const spread = length === 2 ? 0.85 : length === 3 ? 0.72 : 2.5 / (length - 1);
      const turn = (at - (length - 1) / 2) * spread;
      const reach = seed * (at % 2 ? 2.35 : 1.75);
      x = cx + Math.sin(turn) * reach;
      y = cy - Math.cos(turn) * reach;
      twigs += `M${round(cx)} ${round(cy)}Q${round(cx + Math.sin(turn) * reach * 0.35)} ${round(cy - reach * 0.55)} ${round(x)} ${round(y)}`;
    } else {
      const turn = at * GOLDEN_ANGLE + start;
      const reach = seed * Math.sqrt(at + 0.5);
      x = cx + reach * Math.cos(turn);
      y = cy + reach * Math.sin(turn);
      twigs += `M${round(cx)} ${round(cy)}L${round(x)} ${round(y)}`;
    }
    return { x, y, r: seed * (0.34 + 0.06 * levelOf(day)), day, run };
  });
  return { stem, leaves, twigs, seeds, top: cy - r, cx };
}

const LINE_LEVELS = [1, 2, 3, 4];
const seedPaths = (seeds: readonly Seed[], levelOf: (day: number) => number): Children =>
  LINE_LEVELS.map((level) =>
    path(
      `oc-activity-line-${String(level)}`,
      seeds
        .filter(({ day }) => levelOf(day) === level)
        .map(({ x, y, r }) => circlePath(x, y, r))
        .join(''),
    ),
  );

function drawMeadow(range: ActivityRange, width: number): Drawing {
  const days = daysOf(range);
  const levelOf = (day: number): number => days[day]?.level ?? 0;
  const runs = runsOf(days);
  const longest = Math.max(0, ...runs.map(({ length }) => length));
  const narrow = isNarrow(width);
  const half = Math.ceil(days.length / 2);
  const rows: [number, number][] = narrow
    ? [
        [0, half - 1],
        [half, days.length - 1],
      ]
    : [[0, days.length - 1]];
  // A very long run gets smaller seeds and a shorter stem, so its flower stays within the height of a row.
  const highest = narrow ? 118 : 230;
  let scale = 1;
  let seed = 0;
  let riseOf: (run: Run) => number;
  const roomFor = (run: Run): number => riseOf(run) + headRadius(run.length, seed) + (run.length === longest ? 22 : 6);
  do {
    const reach = (narrow ? (longest > 45 ? 4 : 6) : longest > 45 ? 8.6 : 14) * scale;
    seed = (longest > 45 ? 3.6 : longest > 14 ? 4.2 : 4.8) * (narrow ? 0.72 : 1) * scale;
    riseOf = ({ start, length }) =>
      (narrow ? 7 : 10) +
      (length < HEAD_FROM ? 0 : headRadius(length, seed)) +
      Math.sqrt(length) * reach +
      steady(start, 21) * (narrow ? 8 : 20);
    scale *= 0.95;
  } while (Math.max(0, ...runs.map(roomFor)) > highest);
  const children: Children[] = [];
  const seeds: Seed[] = [];
  let top = 0;
  for (const [from, to] of rows) {
    const mine = runs.filter(({ start, length }) => {
      const middle = start + (length - 1) / 2;
      return middle >= from && middle < to + 1;
    });
    const ground = top + Math.max(narrow ? 44 : 92, ...mine.map(roomFor));
    const xOf = (day: number): number => 6 + ((day - from + 0.5) * (width - 12)) / (to - from + 1);
    let isNamed = false;
    const flowers = mine.map((run) => {
      const rise = riseOf(run);
      const drawn = flower(run, levelOf, {
        foot: xOf(run.start + (run.length - 1) / 2),
        ground,
        rise,
        lean: (steady(run.start, 22) - 0.5) * Math.min(16, rise * 0.24),
        seed,
        leaf: (narrow ? 6 : 9) + Math.min(4, Math.floor(run.length / 7) * 0.4),
        min: 0,
        max: width,
      });
      seeds.push(...drawn.seeds);
      const isLongest = !isNamed && run.length === longest && longest > 1;
      isNamed ||= isLongest;
      const name = isLongest
        ? text('oc-activity-number', Math.min(width - 26, Math.max(26, drawn.cx)), drawn.top - 8, daysText(run.length))
        : null;
      return { ...drawn, name };
    });
    children.push(
      path('oc-activity-stem', flowers.map(({ stem }) => stem).join('')),
      path('oc-activity-twig', flowers.map(({ twigs }) => twigs).join('')),
      path('oc-activity-line-1', flowers.map(({ leaves }) => leaves).join('')),
      seedPaths(
        flowers.flatMap((one) => one.seeds),
        levelOf,
      ),
      path('oc-activity-ground', `M0 ${round(ground + 0.5)}H${round(width)}`),
      monthNames(days, from, to, xOf, ground + 17),
      flowers.map(({ name }) => name),
    );
    top = ground + (narrow ? 28 : 22);
  }
  return {
    height: Math.ceil(top),
    children,
    active: seeds.length,
    at(x, y) {
      let best: Seed | null = null;
      let distance = 100;
      for (const one of seeds) {
        const now = (one.x - x) ** 2 + (one.y - y) ** 2;
        if (now >= distance) continue;
        distance = now;
        best = one;
      }
      const day = best && days[best.day];
      if (!best || !day) return null;
      const { start, length } = best.run;
      const place = length > 1 ? `, day ${String(best.day - start + 1)} of ${String(length)} in a row` : '';
      return { text: dayTip(day.date, day.level) + place, outline: circlePath(best.x, best.y, best.r + 1.5) };
    },
  };
}

/** A few flowers for the button and the preview. */
function bunch(
  lengths: readonly number[],
  place: (at: number) => Omit<Flower, 'min' | 'max'>,
  width: number,
): Children {
  const levelOf = (day: number): number => 1 + Math.floor(steady(day, 1) * 3.99);
  let start = 0;
  const flowers = lengths.map((length, at) => {
    start += 31;
    return flower({ start, length }, levelOf, { ...place(at), min: 0, max: width });
  });
  return [
    path('oc-activity-stem', flowers.map(({ stem }) => stem).join('')),
    path('oc-activity-twig', flowers.map(({ twigs }) => twigs).join('')),
    path('oc-activity-line-1', flowers.map(({ leaves }) => leaves).join('')),
    seedPaths(
      flowers.flatMap(({ seeds }) => seeds),
      levelOf,
    ),
  ];
}

export const meadow = svgLook({
  draw: drawMeadow,
  key: () => sentence('One flower is one run. One seed is one day. One leaf is one full week.'),
  mark: () =>
    markOf([
      path('oc-activity-stem', 'M7 14Q7 9 7 6'),
      path('oc-activity-line-2', 'M7 12.6q1 -3.6 4.6 -3.4q-0.8 3.4 -4.6 3.4Z'),
      path(
        'oc-activity-line-4',
        [0, 1, 2, 3, 4, 5]
          .map((at) => circlePath(7 + 3 * Math.cos((at * Math.PI) / 3), 4.6 + 3 * Math.sin((at * Math.PI) / 3), 1.4))
          .join('') + circlePath(7, 4.6, 1.2),
      ),
    ]),
  preview() {
    const ground = PREVIEW.height - 5;
    const lengths = [2, 9, 1, 4, 26, 1, 3, 13];
    const rises = [16, 28, 11, 21, 36, 13, 18, 30];
    return previewOf([
      bunch(
        lengths,
        (at) => ({
          foot: 9 + at * 18.8,
          ground,
          rise: rises[at] ?? 14,
          lean: (steady(at, 22) - 0.5) * 5,
          seed: 2.6,
          leaf: 6,
        }),
        PREVIEW.width,
      ),
      path('oc-activity-ground', `M4 ${round(ground + 0.5)}H${round(PREVIEW.width - 4)}`),
    ]);
  },
});

const BLOCK = 19;
const BLOCK_GAP = 3;
/** A row has numbers while its blocks are wider than this. */
const NUMBER_FROM = 20;

/** Only a full block has the strongest shade, so a stretch without a gap can be seen at every size. */
const shadeOf = (active: number, days: number): number =>
  active === 0 ? 0 : active === days ? 4 : active >= days * 0.75 ? 3 : active >= days * 0.4 ? 2 : 1;

interface Block {
  readonly from: number;
  readonly to: number;
  readonly active: number;
  readonly x: number;
  readonly width: number;
  readonly y: number;
}

/** The year, its halves, the halves of those and so on for `depth` rows, and one last row with every day. */
function blocksOf(levels: readonly number[], width: number, depth: number, height: number, gap: number): Block[] {
  const sums = [0];
  for (const level of levels) sums.push((sums.at(-1) ?? 0) + (level ? 1 : 0));
  const xOf = (day: number): number => (day * width) / levels.length;
  const blocks: Block[] = [];
  const add = (from: number, to: number, row: number): void => {
    const active = (sums[to + 1] ?? 0) - (sums[from] ?? 0);
    blocks.push({ from, to, active, x: xOf(from), width: xOf(to + 1) - xOf(from), y: row * (height + gap) });
  };
  const split = (from: number, to: number, row: number): void => {
    add(from, to, row);
    if (from === to || row === depth - 1) return;
    const middle = Math.floor((from + to) / 2);
    split(from, middle, row + 1);
    split(middle + 1, to, row + 1);
  };
  split(0, levels.length - 1, 0);
  levels.forEach((_, day) => {
    add(day, day, depth);
  });
  return blocks;
}

const airOf = (width: number): number => (width > 14 ? 2 : width > 4 ? 1.2 : width > 1.6 ? 0.5 : 0);
const blockPath = ({ x, y, width }: Block, height: number): string => {
  const air = airOf(width);
  return boxPath(x + air / 2, y, Math.max(0.6, width - air), height, 4);
};
const blockPaths = (blocks: readonly Block[], height: number): Children =>
  [0, 1, 2, 3, 4].map((shade) =>
    path(
      `oc-activity-fill-${String(shade)}`,
      blocks
        .filter(({ active, from, to }) => shadeOf(active, to - from + 1) === shade)
        .map((block) => blockPath(block, height))
        .join(''),
    ),
  );

function drawSegmentTree(range: ActivityRange, width: number): Drawing {
  const days = daysOf(range);
  const depth = isNarrow(width) ? 6 : 8;
  const blocks = blocksOf(
    days.map(({ level }) => level),
    width,
    depth,
    BLOCK,
    BLOCK_GAP,
  );
  const lastRow = depth * (BLOCK + BLOCK_GAP);
  const bottom = lastRow + BLOCK + BLOCK_GAP;
  const xOf = (day: number): number => (day * width) / days.length;
  const numbers = blocks.map((block) => {
    const { from, to, active, x, y } = block;
    if (!active || y === lastRow || width / 2 ** (y / (BLOCK + BLOCK_GAP)) <= NUMBER_FROM) return null;
    const shade = shadeOf(active, to - from + 1);
    return text(
      `oc-activity-block-number oc-activity-block-number--${String(shade)}`,
      x + block.width / 2,
      y + 13.5,
      String(active),
    );
  });
  return {
    height: bottom + 18,
    children: [blockPaths(blocks, BLOCK), numbers, monthNames(days, 0, days.length - 1, xOf, bottom + 13)],
    active: blocks.filter(({ y, active }) => y === lastRow && active).length,
    at(x, y) {
      const row = Math.floor(y / (BLOCK + BLOCK_GAP)) * (BLOCK + BLOCK_GAP);
      const block = blocks.find((one) => one.y === row && x >= one.x && x < one.x + one.width);
      const first = block && days[block.from];
      const last = block && days[block.to];
      if (!first || !last) return null;
      const outline = blockPath(block, BLOCK);
      if (block.from === block.to) return { text: dayTip(first.date, first.level), outline };
      const stretch = `${TIP_DAY.format(first.date)} to ${TIP_DAY.format(last.date)}`;
      return { text: `${stretch}, ${String(block.active)} of ${daysText(block.to - block.from + 1)} active`, outline };
    },
  };
}

export const segmentTree = svgLook({
  draw: drawSegmentTree,
  key: () => sentence('A block is solid when every day under it is active.'),
  mark: () =>
    markOf([
      path('oc-activity-fill-2', boxPath(0, 0.5, 14, 3.6, 1.2)),
      path('oc-activity-fill-4', boxPath(0, 5.2, 6.5, 3.6, 1.2) + boxPath(0, 9.9, 2.8, 3.6, 1.2)),
      path('oc-activity-fill-1', boxPath(7.5, 5.2, 6.5, 3.6, 1.2)),
      path('oc-activity-fill-4', boxPath(3.7, 9.9, 2.8, 3.6, 1.2) + boxPath(7.5, 9.9, 2.8, 3.6, 1.2)),
      path('oc-activity-fill-0', boxPath(11.2, 9.9, 2.8, 3.6, 1.2)),
    ]),
  preview() {
    const levels = Array.from({ length: 32 }, (_, day) => (day > 7 && day < 16 ? 1 : steady(day, 43) < 0.55 ? 1 : 0));
    const inset = 7;
    const blocks = blocksOf(levels, PREVIEW.width - 2 * inset, 4, 9.6, 2);
    return previewOf(
      blockPaths(
        blocks.map((block) => ({ ...block, x: block.x + inset, y: block.y + 3.5 })),
        9.6,
      ),
    );
  },
});

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WIRE = 27;
const FRAME_TOP = 6;

/** A bead of an abacus: wide in the middle, narrow at the wire holes. */
function beadPath(x: number, y: number, width: number, height: number): string {
  const slope = width * 0.3;
  const flat = 3;
  return `M${round(x)} ${round(y - flat)}L${round(x + slope)} ${round(y - height / 2)}H${round(x + width - slope)}L${round(x + width)} ${round(y - flat)}V${round(y + flat)}L${round(x + width - slope)} ${round(y + height / 2)}H${round(x + slope)}L${round(x)} ${round(y + flat)}Z`;
}

const rodPath = (x: number, top: number, bottom: number): string => `M${round(x)} ${round(top)}V${round(bottom)}`;

function drawAbacus(range: ActivityRange, width: number): Drawing {
  const days = daysOf(range);
  const narrow = isNarrow(width);
  const left = narrow ? 34 : 44;
  const start = left + 6;
  const end = width - 6;
  const wires = WEEKDAYS.map((name, weekday) => {
    const mine = days.map((day, at) => ({ ...day, at })).filter(({ date }) => date.getDay() === weekday);
    return { name, on: mine.filter(({ level }) => level), off: mine.filter(({ level }) => !level) };
  });
  const beadsPerWire = Math.max(...wires.map(({ on, off }) => on.length + off.length));
  const pitch = (end - start - (narrow ? 34 : 70)) / beadsPerWire;
  const beadWidth = pitch - (narrow ? 0.7 : 1.2);
  const beadHeight = narrow ? 17 : 19;
  const beads = wires.flatMap(({ on, off }, wire) => {
    const y = FRAME_TOP + (wire + 0.5) * WIRE;
    return [
      ...on.map(({ at, level }, place) => ({ x: start + place * pitch, y, at, level })),
      ...off.map(({ at }, place) => ({ x: end - (off.length - place) * pitch, y, at, level: 0 })),
    ];
  });
  const height = FRAME_TOP + WEEKDAYS.length * WIRE + 6;
  const wireOf = (wire: number): number => FRAME_TOP + (wire + 0.5) * WIRE;
  return {
    height,
    children: [
      path(
        'oc-activity-ground',
        wires.map((_, wire) => `M${round(start)} ${round(wireOf(wire))}H${round(end)}`).join(''),
      ),
      path(
        'oc-activity-post',
        rodPath(left + 3, FRAME_TOP - 3, height - 3) + rodPath(width - 3, FRAME_TOP - 3, height - 3),
      ),
      [0, ...LINE_LEVELS].map((level) =>
        path(
          level ? `oc-activity-line-${String(level)}` : 'oc-activity-fill-0',
          beads
            .filter((bead) => bead.level === level)
            .map(({ x, y }) => beadPath(x, y, beadWidth, beadHeight))
            .join(''),
        ),
      ),
      wires.map(({ name, on }, wire) => {
        const y = wireOf(wire);
        const x = start + on.length * pitch + (narrow ? 4 : 9);
        const label = String(on.length);
        return [
          text('oc-activity-label', left - 10, y + 4, name, 'end'),
          svg('rect', {
            class: 'oc-activity-gap',
            x: round(x - 2),
            y: round(y - 7),
            width: label.length * 7 + 5,
            height: 14,
          }),
          text('oc-activity-number', x, y + 4, label, 'start'),
        ];
      }),
    ],
    active: beads.filter(({ level }) => level).length,
    at(x, y): Place | null {
      const bead = beads.find((one) => x >= one.x && x < one.x + pitch && Math.abs(y - one.y) < WIRE / 2);
      const day = bead && days[bead.at];
      if (!day) return null;
      return { text: dayTip(day.date, day.level), outline: beadPath(bead.x, bead.y, beadWidth, beadHeight) };
    },
  };
}

export const abacus = svgLook({
  draw: drawAbacus,
  key: () => sentence('Active days slide to the left. The rest wait on the right.'),
  mark: () =>
    markOf([
      path('oc-activity-ground', 'M0 3.5H14M0 10.5H14'),
      path('oc-activity-line-4', beadPath(0, 3.5, 4, 6.2) + beadPath(4.4, 3.5, 4, 6.2) + beadPath(0, 10.5, 4, 6.2)),
      path('oc-activity-fill-1', beadPath(10, 3.5, 4, 6.2) + beadPath(10, 10.5, 4, 6.2) + beadPath(5.6, 10.5, 4, 6.2)),
    ]),
  preview() {
    const beads = 15;
    const pitch = 7.6;
    const wires = [9, 5, 12, 7];
    const y = (wire: number): number => 9 + wire * 15.4;
    const drawn = wires.flatMap((active, wire) =>
      Array.from({ length: beads }, (_, at) => ({
        level: at < active ? 1 + Math.floor(steady(wire * beads + at, 1) * 3.99) : 0,
        d: beadPath(at < active ? 9 + at * pitch : 141 - (beads - at) * pitch, y(wire), pitch - 0.9, 12),
      })),
    );
    return previewOf([
      path('oc-activity-ground', wires.map((_, wire) => `M9 ${round(y(wire))}H141`).join('')),
      path('oc-activity-post', rodPath(6, 3, 61) + rodPath(144, 3, 61)),
      [0, ...LINE_LEVELS].map((level) =>
        path(
          level ? `oc-activity-line-${String(level)}` : 'oc-activity-fill-0',
          drawn
            .filter((bead) => bead.level === level)
            .map(({ d }) => d)
            .join(''),
        ),
      ),
    ]);
  },
});
