import { describeContest, NARROW_GRAPH } from './contest-card';
import {
  bestContest,
  formWindow,
  type GraphContest,
  type GraphRank,
  type GraphView,
  milestones,
  minorTicks,
  monthYear,
  rankAt,
  rankBands,
  ratingRange,
  thresholdTicks,
  type TimeAxis,
  timeAxis,
} from './model';
import { type Box, type Dot, isFree, placePeakPill, type Room } from './placement';

const SVG_NS = 'http://www.w3.org/2000/svg';

const EDGES: Readonly<Record<GraphView, { left: number; right: number; top: number; bottom: number }>> = {
  all: { left: 44, right: 0, top: 10, bottom: 26 },
  recent: { left: 44, right: 0, top: 10, bottom: 98 },
};

const BEST_RADIUS = 5;
/** Half the side of the room around the ring of a new rank. */
const RING_ROOM = 7;
const PILL_HEIGHT = 20;
const LABEL_GAP = 14;
const NAMED_BAND = 13;

/** A gap between two contests this long is no line of ratings: it is drawn as dots. Shorter than the width it looks like any other. */
const LONG_BREAK = 180 * 86_400_000;
const BREAK_WIDTH = 24;

/** Room under the plot of the last contests: a gap, the bars, the contest numbers, the two dates. */
const STRIP_GAP = 10;
const STRIP_HEIGHT = 48;

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number>,
  text?: string,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

const group = (className: string, children: readonly Node[]): SVGGElement => {
  const node = svg('g', { class: className });
  node.append(...children);
  return node;
};

const bandFill = (rank: GraphRank): string => `fill: var(--oc-rank-${rank.id}-band)`;

/** The ink that reads on a rank's band: dark, and white on the dark red of a legendary grandmaster. */
const bandInk = (rating: number): string => `--oc-rgraph-own: var(--oc-rank-${rankAt(rating).id}-band-text)`;

/** The kit's rules win over plain inline colors, so a part with a color of its own passes it as this property. */
const bandColor = (rating: number): string => `--oc-rgraph-own: var(--oc-rank-${rankAt(rating).id}-band)`;

const pillWidth = (text: string): number => Math.round(text.length * 6.4) + 18;

/** Everything the parts of one graph share: the contests it shows, their places and the scales. */
interface Scene {
  readonly view: GraphView;
  readonly contests: readonly GraphContest[];
  readonly points: readonly Dot[];
  /** The number of each contest among the rated ones; only the last contests show it. */
  readonly numbers: readonly number[];
  readonly area: Box;
  readonly range: { min: number; max: number };
  readonly y: (rating: number) => number;
  readonly x: (time: number) => number;
  readonly time: TimeAxis;
  readonly narrow: boolean;
  /** Width of one of the last contests. */
  readonly slot: number;
  /** The contest with the highest rating of the whole history, and its index in `contests`, or -1. */
  readonly peak: GraphContest | undefined;
  readonly best: number;
  /** One rated contest: its rating is no peak yet. */
  readonly only: boolean;
}

function layOut(view: GraphView, history: readonly GraphContest[], width: number, height: number): Scene {
  const edges = EDGES[view];
  const area: Box = {
    left: edges.left,
    top: edges.top,
    width: width - edges.left - edges.right,
    height: height - edges.top - edges.bottom,
  };
  const form = view === 'recent' ? formWindow(history) : null;
  const contests = form ? form.shown.map(({ contest }) => contest) : history;
  const peak = history[bestContest(history)];
  const ratings = contests.map((contest) => contest.rating);
  const range = ratingRange(form && peak ? [...ratings, peak.rating] : ratings);
  const y = (rating: number): number =>
    area.top + area.height - ((rating - range.min) / (range.max - range.min)) * area.height;
  const time = timeAxis(contests[0]?.time ?? 0, contests.at(-1)?.time ?? 0, area.width);
  const inset = 10;
  const x = (at: number): number =>
    area.left + inset + ((at - time.from) / Math.max(time.to - time.from, 1)) * (area.width - 2 * inset);
  const slot = area.width / Math.max(form?.slots ?? 1, 1);
  const points = contests.map((contest, i) => ({
    x: form ? area.left + (form.shown[i]?.slot ?? 0) * slot : x(contest.time),
    y: y(contest.rating),
  }));
  return {
    view,
    contests,
    points,
    numbers: form?.shown.map(({ number }) => number) ?? [],
    area,
    narrow: width < NARROW_GRAPH,
    range,
    y,
    x,
    time,
    slot,
    peak,
    best: peak ? contests.indexOf(peak) : -1,
    only: history.filter((contest) => contest.rated).length === 1,
  };
}

const bandRects = ({ area, range, y }: Scene): SVGRectElement[] =>
  rankBands(range.min, range.max).map(({ rank, from, to }) =>
    svg('rect', {
      class: 'oc-rgraph-band',
      x: area.left,
      y: y(to),
      width: area.width,
      height: y(from) - y(to),
      style: bandFill(rank),
    }),
  );

/** The rating line, and apart from it the parts that only bridge a long break of the time axis. */
function linePaths({ view, contests, points }: Scene): { line: string; breaks: string } {
  let line = '';
  let breaks = '';
  points.forEach((point, i) => {
    const before = points[i - 1];
    const at = `${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
    const isBreak =
      view === 'all' &&
      before !== undefined &&
      point.x - before.x >= BREAK_WIDTH &&
      (contests[i]?.time ?? 0) - (contests[i - 1]?.time ?? 0) >= LONG_BREAK;
    if (isBreak) breaks += `M${before.x.toFixed(1)} ${before.y.toFixed(1)}L${at}`;
    line += `${i && !isBreak ? 'L' : 'M'}${at}`;
  });
  return { line, breaks };
}

function lineNodes(scene: Scene): SVGPathElement[] {
  const { line, breaks } = linePaths(scene);
  return [
    ...(breaks
      ? [
          svg('path', { class: 'oc-rgraph-break oc-rgraph-break-casing', d: breaks }),
          svg('path', { class: 'oc-rgraph-break', d: breaks }),
        ]
      : []),
    svg('path', { class: 'oc-rgraph-casing', d: line, pathLength: 1 }),
    svg('path', { class: 'oc-rgraph-line', d: line, pathLength: 1 }),
  ];
}

const across = (scene: Scene, className: string, at: number): SVGLineElement =>
  svg('line', { class: className, x1: scene.area.left, x2: scene.area.left + scene.area.width, y1: at, y2: at });

/** The labels of the rating axis: every threshold with room, and round ratings between far ones. */
function ratingLabels({ range, area }: Scene): { value: number; kind: 'plain' | 'minor' }[] {
  const { min, max } = range;
  const pixels = area.height / (max - min);
  const apart = (values: readonly number[], others: readonly number[], gap: number): number[] => {
    const kept: number[] = [];
    for (const value of values) {
      if ([...others, ...kept].every((other) => Math.abs(other - value) * pixels >= gap)) kept.push(value);
    }
    return kept;
  };
  const thresholds = apart(thresholdTicks(min, max), [], LABEL_GAP);
  const minor = apart(minorTicks(min, max, pixels), thresholds, LABEL_GAP);
  return [
    ...thresholds.map((value) => ({ value, kind: 'plain' as const })),
    ...minor.map((value) => ({ value, kind: 'minor' as const })),
  ];
}

function ratingAxis(scene: Scene): { grid: SVGGElement; labels: SVGElement[] } {
  const { range, area, y } = scene;
  const at = (rating: number): number => Math.round(y(rating)) + 0.5;
  const marks = ratingLabels(scene);
  const thresholds = thresholdTicks(range.min, range.max);
  return {
    grid: group('oc-rgraph-grid', [
      ...marks
        .filter(({ value }) => !thresholds.includes(value))
        .map(({ value }) => across(scene, 'oc-rgraph-minor', at(value))),
      ...thresholds.map((value) => across(scene, 'oc-rgraph-threshold', at(value))),
    ]),
    labels: marks.map(({ value, kind }) =>
      svg(
        'text',
        {
          class: `oc-rgraph-tick oc-rgraph-rating-label${kind === 'plain' ? '' : ` oc-rgraph-tick-${kind}`}`,
          x: area.left - 6,
          y: at(value),
          'text-anchor': 'end',
        },
        String(value),
      ),
    ),
  };
}

/** A label under the plot, moved in from the graph's edges so that no part of it is cut. */
function timeLabel(scene: Scene, x: number, y: number, text: string, className = ''): SVGTextElement {
  const half = text.length * 3.2;
  const right = scene.area.left + scene.area.width - 4;
  const at = Math.min(Math.max(x, scene.area.left + half), right - half);
  return svg('text', { class: `oc-rgraph-tick${className}`, x: at.toFixed(1), y, 'text-anchor': 'middle' }, text);
}

const timeLabels = (scene: Scene): SVGElement[] =>
  scene.time.ticks.map(({ time, label }) =>
    timeLabel(scene, scene.x(time), scene.area.top + scene.area.height + 16, label, ' oc-rgraph-time-label'),
  );

/** "since Jun 2022" for the rank a person has held from then on, else "first reached Jun 2022". */
function reachedText(contests: readonly GraphContest[], index: number): string {
  const first = contests[index];
  if (!first) return '';
  const rank = rankAt(first.rating);
  const isHeld = contests.slice(index).every((contest) => !contest.rated || rankAt(contest.rating) === rank);
  return `${isHeld ? 'since' : 'first reached'} ${monthYear(first)}`;
}

/**
 * The rank names inside the plot, each with the month a person first reached the rank, all on the side where most of
 * them have room. Where the line or a mark needs the room the month gives way, then the name.
 */
function bandNames(scene: Scene, taken: readonly Box[], reached: readonly number[]): SVGElement[] {
  const { area, range, y, points, contests } = scene;
  const room: Room = { area, line: points, taken };
  const dates = new Map(
    scene.narrow ? [] : reached.map((i) => [rankAt(contests[i]?.rating ?? 0), reachedText(contests, i)] as const),
  );
  const bands = rankBands(range.min, range.max).flatMap(({ rank, from, to }) => {
    const top = y(to);
    const height = y(from) - top;
    if (height < NAMED_BAND) return [];
    const tall = 14;
    const tops = height < 38 ? [(height - tall) / 2] : [8, height - tall - 8];
    const date = dates.get(rank) ?? '';
    const spotAt = (isRight: boolean): { box: Box; date: string } | undefined => {
      for (const text of date ? [date, ''] : ['']) {
        const width = rank.title.length * 7.2 + (text ? text.length * 6.6 + 8 : 0);
        const left = isRight ? area.left + area.width - 12 - width : area.left + 12;
        const box = tops
          .map((offset): Box => ({ left, top: top + offset, width, height: tall }))
          .find((one) => isFree(one, room));
        if (box) return { box, date: text };
      }
      return undefined;
    };
    return [{ rank, left: spotAt(false), right: spotAt(true) }];
  });
  const score = (side: 'left' | 'right'): number =>
    bands.reduce((sum, { [side]: spot }) => sum + (spot ? (spot.date ? 3 : 2) : 0), 0);
  const isRightBetter = score('right') > score('left');
  return bands.flatMap(({ rank, left, right }) => {
    const spot = isRightBetter ? (right ?? left) : (left ?? right);
    if (!spot) return [];
    const isRight = spot === right;
    const text = svg(
      'text',
      {
        class: 'oc-rgraph-rank-label',
        x: isRight ? spot.box.left + spot.box.width : spot.box.left,
        y: (spot.box.top + spot.box.height / 2).toFixed(1),
        'text-anchor': isRight ? 'end' : 'start',
        style: `fill: var(--oc-rank-${rank.id}-band-text); stroke: var(--oc-rank-${rank.id}-band)`,
      },
      rank.title,
    );
    if (spot.date) text.append(svg('tspan', { class: 'oc-rgraph-rank-date', dx: 8 }, spot.date));
    return text;
  });
}

function pill(box: Box, text: string, className: string): SVGGElement {
  return group(className, [
    svg('rect', { class: 'oc-rgraph-pill', x: box.left, y: box.top, width: box.width, height: box.height }),
    svg('text', { class: 'oc-rgraph-pill-text', x: box.left + box.width / 2, y: box.top + box.height / 2 }, text),
  ]);
}

/** The line from a pill to the point it speaks of, from the nearest place on the pill inside its round ends. */
function stemLine(box: Box, point: Dot, rating: number): SVGLineElement {
  const x = Math.min(Math.max(point.x, box.left + 9), box.left + box.width - 9);
  const y = Math.min(Math.max(point.y, box.top + 4), box.top + box.height - 4);
  return svg('line', { class: 'oc-rgraph-stem', x1: x, y1: y, x2: point.x, y2: point.y, style: bandInk(rating) });
}

/** The one mark of the highest rating: a pill at its point, or on a dashed line when the peak is older than the window. */
function peakMark(scene: Scene, taken: readonly Box[]): { node: SVGGElement; box: Box } | null {
  const { points, area, peak, only, best, y, narrow } = scene;
  if (!peak || only) return null;
  const text = `Peak ${String(peak.rating)}${narrow ? '' : `, ${monthYear(peak)}`}`;
  const width = pillWidth(text);
  const point = points[best];
  if (!point) {
    const at = Math.round(y(peak.rating)) + 0.5;
    const last = area.left + area.width - width - 8;
    const room: Room = { area, line: points, taken: [] };
    const spots = Array.from({ length: Math.max(1, Math.floor((last - area.left - 8) / 12)) }, (_, i): Box => ({
      left: last - i * 12,
      top: at - PILL_HEIGHT / 2,
      width,
      height: PILL_HEIGHT,
    }));
    const box = spots.find((spot) => isFree(spot, room)) ?? {
      left: last,
      top: at - PILL_HEIGHT - 8,
      width,
      height: PILL_HEIGHT,
    };
    const node = pill(box, text, 'oc-rgraph-best');
    const line = across(scene, 'oc-rgraph-peak-line', at);
    line.setAttribute('style', bandInk(peak.rating));
    node.prepend(line);
    return { node, box };
  }
  const box = placePeakPill(point, BEST_RADIUS, width, PILL_HEIGHT, { area, line: points, taken });
  const node = pill(box, text, 'oc-rgraph-best');
  const stem = stemLine(box, point, peak.rating);
  const reach = Math.hypot(Number(stem.getAttribute('x1')) - point.x, Number(stem.getAttribute('y1')) - point.y);
  if (reach > BEST_RADIUS + 16) node.prepend(stem);
  return { node, box };
}

/** The strip under the last contests: a bar per rated contest around a zero line, their numbers and the two dates. */
function changeStrip(scene: Scene): SVGElement[] {
  const { contests, points, numbers, area, slot } = scene;
  const top = area.top + area.height + STRIP_GAP;
  const half = STRIP_HEIGHT / 2;
  const zero = Math.round(top + half) + 0.5;
  // The first rated contest moves a person from 0 to their first rating, which says nothing about how it went.
  const changes = contests.map((contest, i) => ((numbers[i] ?? 0) > 1 ? contest.change : null));
  const most = Math.max(1, ...changes.map((change) => Math.abs(change ?? 0)));
  const width = Math.min(Math.max(slot * 0.62, 1.5), 14);
  const bars = changes.flatMap((change, i) => {
    if (change === null) return [];
    const size = Math.max(1, (Math.abs(change) / most) * (half - 1));
    return svg('rect', {
      class: `oc-rgraph-bar oc-rgraph-bar-${change < 0 ? 'down' : change > 0 ? 'up' : 'flat'}`,
      x: ((points[i]?.x ?? 0) - width / 2).toFixed(1),
      y: (change < 0 ? zero : zero - size).toFixed(1),
      width: width.toFixed(1),
      height: size.toFixed(1),
    });
  });
  const strip = [group('oc-rgraph-bars', [...bars, across(scene, 'oc-rgraph-zero', zero)])];

  const rated = numbers.filter(Boolean).length;
  const every = rated < 10 ? 1 : slot * 5 >= 34 ? 5 : 10;
  const numbersAt = top + 2 * half + 12;
  const labels = numbers.flatMap((number, i) =>
    number && number % every === 0
      ? timeLabel(scene, points[i]?.x ?? 0, numbersAt, `#${String(number)}`, ' oc-rgraph-number')
      : [],
  );
  const ends = [...new Set([monthYear(contests[0]), monthYear(contests.at(-1))])].map((text, i) =>
    timeLabel(scene, i ? Infinity : 0, numbersAt + 17, text, ' oc-rgraph-time-label'),
  );
  return [
    ...strip,
    svg('text', { class: 'oc-rgraph-tick', x: area.left - 6, y: zero, 'text-anchor': 'end' }, '0'),
    ...(changes.some(Boolean)
      ? [top + 5, top + STRIP_HEIGHT - 5].map((y, i) =>
          svg(
            'text',
            { class: 'oc-rgraph-tick', x: area.left - 6, y, 'text-anchor': 'end' },
            `${i ? '\u2212' : '+'}${String(most)}`,
          ),
        )
      : []),
    ...labels,
    ...ends,
  ];
}

const circle = (className: string, { x, y }: Dot, style = ''): SVGCircleElement =>
  svg('circle', { class: className, cx: x.toFixed(1), cy: y.toFixed(1), ...(style ? { style } : {}) });

/** One link per contest, in the contests' order. */
function pointLinks({ contests, points, best }: Scene, reached: readonly number[]): SVGAElement[] {
  return contests.map((contest, i) => {
    const point = points[i] ?? { x: 0, y: 0 };
    const milestone = reached.includes(i);
    const link = svg('a', {
      class: 'oc-rgraph-point',
      href: contest.url,
      tabindex: -1,
      'aria-label': describeContest(contest),
    });
    if (i === best) {
      link.classList.add('oc-rgraph-point-best');
      link.append(circle('oc-rgraph-ring', point));
    } else if (i === contests.length - 1) {
      link.classList.add('oc-rgraph-point-latest');
      link.append(circle('oc-rgraph-ring', point));
    }
    if (!contest.rated) link.classList.add('oc-rgraph-point-unrated');
    if (milestone) link.classList.add('oc-rgraph-point-milestone');
    // An unrated point takes the color behind it, so it reads as an open ring over the line.
    const open = i !== best && (!contest.rated || milestone);
    link.append(circle('oc-rgraph-dot', point, open ? bandColor(contest.rating) : ''));
    return link;
  });
}

/** The upright line of the hovered contest, from the top of the plot down to its bar under the last contests. */
function guideLine({ view, area }: Scene): SVGGElement {
  const plot = area.top + area.height;
  const part = (className: string, from: number, to: number): SVGLineElement =>
    svg('line', { class: className, x1: 0.5, x2: 0.5, y1: from, y2: to });
  return group('oc-rgraph-guide', [
    part('oc-rgraph-guide-plot', area.top, plot),
    ...(view === 'recent' ? [part('oc-rgraph-guide-strip', plot, plot + STRIP_GAP + STRIP_HEIGHT)] : []),
  ]);
}

let graphCount = 0;

/** The SVG content of a graph, with its points and their links in the order of the contests they stand for. */
export interface Drawing {
  readonly nodes: SVGElement[];
  readonly contests: readonly GraphContest[];
  readonly points: readonly Dot[];
  readonly links: readonly SVGAElement[];
  /** The plot without its axes. */
  readonly area: Box;
  /** The highest rating's point in `points`, or -1, and the box of its pill. */
  readonly best: number;
  readonly pill: Box | null;
  /** The line through the hovered contest, at x 0: the caller moves it. */
  readonly guide: SVGElement | null;
}

export function drawGraph(view: GraphView, history: readonly GraphContest[], width: number, height: number): Drawing {
  const scene = layOut(view, history, width, height);
  const { area, contests, points, best } = scene;
  // The last contests start in the middle of a career, so a rank that is new there may not be new.
  const reached = view === 'all' ? milestones(contests) : [];

  const clipId = `oc-rgraph-clip-${String((graphCount += 1))}`;
  const clip = svg('clipPath', { id: clipId });
  clip.append(
    svg('rect', { class: 'oc-rgraph-panel', x: area.left, y: area.top, width: area.width, height: area.height }),
  );
  const defs = svg('defs', {});
  defs.append(clip);

  const axis = ratingAxis(scene);
  const taken: Box[] = reached.flatMap((i) => {
    const point = points[i];
    if (!point) return [];
    return { left: point.x - RING_ROOM, top: point.y - RING_ROOM, width: 2 * RING_ROOM, height: 2 * RING_ROOM };
  });
  const peak = peakMark(scene, taken);
  if (peak) taken.push(peak.box);
  // The dashed line of an older peak must not strike through a rank's name.
  if (peak && scene.peak && best < 0)
    taken.push({ left: area.left, top: scene.y(scene.peak.rating), width: area.width, height: 1 });
  const panel = svg('g', { 'clip-path': `url(#${clipId})` });
  panel.append(
    group('oc-rgraph-bands', bandRects(scene)),
    axis.grid,
    group('oc-rgraph-rank-labels', bandNames(scene, taken, reached)),
  );
  const links = pointLinks(scene, reached);
  const guide = guideLine(scene);
  // The marks that matter most lie over the points around them.
  const raised = [...new Set([links.length - 1, ...reached])]
    .filter((index) => index !== best)
    .concat(best)
    .flatMap((index) => links[index] ?? []);
  return {
    contests,
    points,
    links,
    area,
    best,
    pill: peak?.box ?? null,
    guide,
    nodes: [
      defs,
      panel,
      group('oc-rgraph-axis', [...axis.labels, ...(view === 'recent' ? changeStrip(scene) : timeLabels(scene))]),
      guide,
      group('oc-rgraph-trend', lineNodes(scene)),
      group('oc-rgraph-points', [
        ...links.filter((link) => !raised.includes(link)),
        ...(peak ? [peak.node] : []),
        ...raised,
      ]),
    ],
  };
}
