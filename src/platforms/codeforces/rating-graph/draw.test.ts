import { cardSize } from './contest-card';
import { drawGraph } from './draw';
import { type GraphContest, type GraphView, monthYear, rankBands, ratingRange } from './model';
import {
  type Box,
  boxMeetsCircle,
  placeCard,
  placeCardClearOfLine,
  placeSmallCard,
  segmentMeetsBox,
} from './placement';

const DAY = 86_400_000;
const VIEWS: readonly GraphView[] = ['all', 'recent'];

function history(ratings: readonly number[], days = 10, first = Date.UTC(2024, 0, 20)): GraphContest[] {
  return ratings.map((rating, i) => ({
    time: first + i * days * DAY,
    rating,
    change: rating - (ratings[i - 1] ?? 0),
    place: 100 + i,
    name: `Round ${String(i + 1)}`,
    url: `/contest/${String(i + 1)}/standings`,
    rated: true,
  }));
}

/** A rise with a setback every few contests, the way a rating moves. */
const climb = (from: number, to: number, count: number): number[] =>
  Array.from({ length: count }, (_, i) =>
    Math.round(from + ((to - from) * i) / (count - 1) + (i % 4 === 2 ? -55 : 0) + (i % 5 === 1 ? 35 : 0)),
  );

const HISTORIES = {
  'all ten ranks': history([...climb(900, 3300, 120), ...climb(3250, 2900, 20)]),
  'one rank': history(climb(1420, 1560, 30)),
  'a newcomer whose best is last': history([390, 610, 760, 800, 860, 900], 22, Date.UTC(2026, 7, 4)),
};
const CASES = VIEWS.flatMap((view) => Object.entries(HISTORIES).map(([name, contests]) => ({ view, name, contests })));

function draw(view: GraphView, contests: readonly GraphContest[], width = 1000, height = 400) {
  const drawing = drawGraph(view, contests, width, height);
  const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  root.append(...drawing.nodes);
  const all = (selector: string): SVGElement[] => [...root.querySelectorAll<SVGElement>(selector)];
  return { ...drawing, root, all, texts: (selector: string) => all(selector).map((node) => node.textContent) };
}

const number = (node: Element, name: string): number => Number(node.getAttribute(name));
const boxOf = (node: Element): Box => ({
  left: number(node, 'x'),
  top: number(node, 'y'),
  width: number(node, 'width'),
  height: number(node, 'height'),
});

describe('both views', () => {
  it.each(CASES)('$view shows the bands, the line, the axis and one best mark for $name', ({ view, contests }) => {
    const graph = draw(view, contests);
    const window = view === 'recent' ? contests.slice(-40) : contests;
    const peak = Math.max(...contests.map((contest) => contest.rating));
    const { min, max } = ratingRange([...window.map((contest) => contest.rating), peak]);
    expect(graph.all('.oc-rgraph-band').map((band) => band.getAttribute('style'))).toEqual(
      rankBands(min, max).map(({ rank }) => `fill: var(--oc-rank-${rank.id}-band)`),
    );
    expect(graph.all('.oc-rgraph-point')).toHaveLength(window.length);
    expect(graph.all('.oc-rgraph-line')).toHaveLength(1);
    expect(graph.texts('.oc-rgraph-rating-label').length).toBeGreaterThanOrEqual(2);
    expect(graph.all('.oc-rgraph-best')).toHaveLength(1);
    const at = contests.find((contest) => contest.rating === peak);
    expect(graph.texts('.oc-rgraph-best text')).toEqual([`Peak ${String(peak)}, ${monthYear(at)}`]);
  });

  it.each(CASES.filter(({ view }) => view !== 'recent'))(
    '$view keeps the peak pill off the peak and the line for $name',
    ({ view, contests }) => {
      for (const width of [1000, 330]) {
        const graph = draw(view, contests, width);
        const pill = boxOf(graph.root.querySelector('.oc-rgraph-best rect') ?? graph.root);
        const best = graph.points[contests.findIndex((c) => c.rating === Math.max(...contests.map((o) => o.rating)))];
        expect(best && boxMeetsCircle(pill, best, 7)).toBe(false);
        const crossed = graph.points.filter((point, i) => segmentMeetsBox(graph.points[i - 1] ?? point, point, pill));
        expect(crossed).toEqual([]);
      }
    },
  );

  it.each(VIEWS)('%s names every tall band once', (view) => {
    const graph = draw(view, HISTORIES['all ten ranks']);
    const tall = graph.all('.oc-rgraph-band').filter((band) => number(band, 'height') >= 13);
    expect(graph.all('.oc-rgraph-rank-label')).toHaveLength(tall.length);
  });

  it.each(VIEWS)('%s marks a best contest that is also the last one only as the best', (view) => {
    const graph = draw(view, HISTORIES['a newcomer whose best is last']);
    expect(graph.all('.oc-rgraph-point-best')).toHaveLength(1);
    expect(graph.all('.oc-rgraph-point-latest')).toHaveLength(0);
    expect(graph.root.querySelector('.oc-rgraph-points')?.lastElementChild?.classList).toContain(
      'oc-rgraph-point-best',
    );
  });

  it.each(VIEWS)('%s draws an unrated participation as an open ring in the color of its band', (view) => {
    const contests = history(climb(1420, 1560, 12)).map((contest, i) =>
      i === 5 ? { ...contest, rated: false, place: -1, change: 0 } : contest,
    );
    const graph = draw(view, contests);
    expect(graph.all('.oc-rgraph-point')).toHaveLength(12);
    expect(graph.all('.oc-rgraph-point-unrated .oc-rgraph-dot').map((dot) => dot.getAttribute('style'))).toEqual([
      '--oc-rgraph-own: var(--oc-rank-specialist-band)',
    ]);
  });

  it.each(VIEWS)('%s shows a single contest as one best point', (view) => {
    const graph = draw(view, history([1100]));
    expect(graph.all('.oc-rgraph-point-best')).toHaveLength(1);
    expect(graph.all('.oc-rgraph-best, .oc-rgraph-peak-line')).toHaveLength(0);
    expect(graph.all('.oc-rgraph-bar')).toHaveLength(0);
    if (view === 'recent') expect(graph.texts('.oc-rgraph-number')).toEqual(['#1']);
    else expect(graph.texts('.oc-rgraph-time-label')).toEqual(['Dec 2023', 'Jan 2024']);
    expect(graph.points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  });

  it.each(VIEWS)('%s passes the colors of its parts as a property, because the kit wins over inline paint', (view) => {
    const contests = HISTORIES['all ten ranks'];
    const painted = draw(view, contests).all('[style]:not(.oc-rgraph-band, .oc-rgraph-rank-label)');
    expect(painted.every((node) => /^--oc-rgraph-own: var\(--[a-z-]+\)$/.test(node.getAttribute('style') ?? ''))).toBe(
      true,
    );
  });

  it.each(VIEWS)('%s labels every 100 points of a flat history', (view) => {
    const labels = draw(view, history(climb(960, 1060, 40))).texts('.oc-rgraph-rating-label');
    expect(labels.map(Number).sort((a, b) => a - b)).toEqual([900, 1000, 1100, 1200, 1300]);
  });

  it.each(VIEWS)('%s has a guide from the top of the plot, in the last contests down through the bars', (view) => {
    const { guide, area } = draw(view, HISTORIES['one rank']);
    const lines = [...(guide?.querySelectorAll('line') ?? [])];
    expect(lines.map((line) => number(line, 'y1'))[0]).toBe(area.top);
    expect(number(lines.at(-1)!, 'y2')).toBe(area.top + area.height + (view === 'recent' ? 58 : 0));
  });

  it('gives every graph its own clip path', () => {
    const [first, second] = [draw('all', HISTORIES['one rank']), draw('all', HISTORIES['one rank'])];
    expect(first.root.querySelector('clipPath')?.id).not.toBe(second.root.querySelector('clipPath')?.id);
  });
});

describe('All time', () => {
  const names = (contests: readonly GraphContest[], width = 1400) =>
    draw('all', contests, width).texts('.oc-rgraph-rank-label');

  it('names the month a rank was first reached, and says since only while the person never left it', () => {
    const climbed = [1100, 1150, 1190, 1250, 1300, 1330, 1450, 1460, 1470];
    const start = Date.UTC(2022, 0, 20);
    expect(names(history(climbed, 120, start))).toEqual([
      'Newbie',
      'Pupilfirst reached Jan 2023',
      'Specialistsince Jan 2024',
      'Expert',
    ]);
    expect(names(history([...climbed, 1390, 1410], 120, start))).toContain('Specialistfirst reached Jan 2024');
  });

  it('puts a ring on the first contest in each new rank', () => {
    const graph = draw('all', history([1100, 1250, 1180, 1260, 1450, 1390, 1470, 1410]));
    expect(graph.all('.oc-rgraph-point-milestone')).toHaveLength(2);
    expect(graph.all('.oc-rgraph-point-best')).toHaveLength(1);
    expect(draw('recent', history([1100, 1250, 1180])).all('.oc-rgraph-point-milestone')).toHaveLength(0);
  });

  it('gives up the month before the name of a rank, and has no month on a phone', () => {
    const contests = history([1150, 1180, 1190, 1250, 1260, 1270]);
    expect(names(contests, 360)).toContain('Pupil');
    expect(names(contests, 1000)).toContain('Pupilsince Feb 2024');
  });

  it('keeps every name and month off the line and the marks', () => {
    const { points, all, pill } = draw('all', HISTORIES['all ten ranks'], 1220);
    for (const label of all('.oc-rgraph-rank-label')) {
      const width = label.textContent.length * 6;
      const x = number(label, 'x') - (label.getAttribute('text-anchor') === 'end' ? width : 0);
      const box = { left: x, top: number(label, 'y') - 6, width, height: 12 };
      expect(points.filter((point, i) => segmentMeetsBox(points[i - 1] ?? point, point, box))).toEqual([]);
      expect(
        pill &&
          box.left < pill.left + pill.width &&
          pill.left < x + width &&
          box.top < pill.top + 20 &&
          pill.top < box.top + 12,
      ).toBeFalsy();
    }
  });

  it('draws a long break as dots and never as a part of the rating line', () => {
    const before = history(climb(1000, 1300, 12));
    const after = history(climb(1250, 1350, 6), 10, Date.UTC(2025, 6, 1));
    const graph = draw('all', [...before, ...after]);
    const [last, first] = [graph.points[11], graph.points[12]];
    const at = (point = { x: 0, y: 0 }): string => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
    expect(graph.all('.oc-rgraph-break').map((path) => path.getAttribute('d'))).toEqual([
      `M${at(last)}L${at(first)}`,
      `M${at(last)}L${at(first)}`,
    ]);
    expect(graph.root.querySelector('.oc-rgraph-line')?.getAttribute('d')?.match(/M/g)).toHaveLength(2);
    expect(draw('all', before).all('.oc-rgraph-break')).toHaveLength(0);
    expect(draw('recent', [...before, ...after]).all('.oc-rgraph-break')).toHaveLength(0);
  });
});

describe('the last contests', () => {
  it('shows the last 40 rated contests with a bar each and every fifth number', () => {
    const graph = draw('recent', history(climb(900, 1500, 125)));
    expect(graph.all('.oc-rgraph-point')).toHaveLength(40);
    expect(graph.all('.oc-rgraph-bar')).toHaveLength(40);
    expect(graph.texts('.oc-rgraph-number').slice(0, 2)).toEqual(['#90', '#95']);
    const gaps = graph.points.slice(1).map((point, i) => point.x - (graph.points[i]?.x ?? 0));
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.01);
  });

  it('numbers every contest of a newcomer, has no bar for the first and names the two end months', () => {
    const graph = draw('recent', HISTORIES['a newcomer whose best is last']);
    expect(graph.texts('.oc-rgraph-number')).toEqual(['#1', '#2', '#3', '#4', '#5', '#6']);
    expect(graph.all('.oc-rgraph-bar')).toHaveLength(5);
    expect(graph.texts('.oc-rgraph-time-label')).toEqual(['Aug 2026', 'Nov 2026']);
  });

  it('keeps the all time peak in sight when it is older than the window', () => {
    const graph = draw('recent', history([...climb(1000, 1900, 30), ...climb(1500, 1400, 60)]));
    const line = graph.root.querySelector('.oc-rgraph-peak-line');
    expect(graph.texts('.oc-rgraph-best text')[0]).toMatch(/^Peak 19/);
    expect(number(line ?? graph.root, 'y1')).toBeGreaterThan(10);
    expect(graph.all('.oc-rgraph-point-best')).toHaveLength(0);
  });

  it('marks a peak inside the window at its contest, without a dashed line', () => {
    const graph = draw('recent', history(climb(1000, 1900, 60)));
    expect(graph.all('.oc-rgraph-peak-line')).toHaveLength(0);
    expect(graph.all('.oc-rgraph-point-best')).toHaveLength(1);
  });

  it('puts an unrated participation between its rated neighbours', () => {
    const contests = history(climb(1420, 1560, 6)).map((contest, i) =>
      i === 2 ? { ...contest, rated: false } : contest,
    );
    const { points } = draw('recent', contests);
    expect(points.map(({ x }) => x)).toEqual([...points.map(({ x }) => x)].sort((a, b) => a - b));
    expect(draw('recent', contests).texts('.oc-rgraph-number')).toEqual(['#1', '#2', '#3', '#4', '#5']);
  });
});

describe('the place of the hover card', () => {
  const wave = (count: number, at: (share: number) => number): number[] =>
    Array.from({ length: count }, (_, i) => Math.round(at(i / (count - 1)) + 60 * Math.sin(i * 1.9)));
  /** Shaped as the three profiles the review looked at. */
  const LONG = {
    '125 contests around two thresholds': history([410, 700, ...wave(123, (share) => 950 + 480 * share)]),
    '311 contests up to 4009': history(wave(311, (share) => 1600 + 2350 * share ** 0.4)),
    '400 contests up and down': history(wave(400, (share) => 420 + 2050 * Math.sin(Math.PI * share))),
  };
  const isInGraph = ({ left, top, width, height }: Box): boolean =>
    left >= 0 && left + width <= 1220 && top >= 0 && top + height <= 400;
  const overlap = (a: Box, b: Box): boolean =>
    a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

  const graph = { left: 0, top: 0, width: 1220, height: 400 };

  it.each(CASES.filter(({ view }) => view === 'all'))(
    'covers no contest near the point, nor the peak and its pill, for $name',
    ({ contests }) => {
      const { points, area, pill, contests: shown } = draw('all', contests, 1220);
      for (const [i, point] of points.entries()) {
        const near = points.slice(Math.max(0, i - 5), i + 6);
        const room = { area, graph, line: points, near, marks: pill ? [pill] : [] };
        const { box } = placeCard(point, cardSize(shown[i]!, 1220), room, null);
        expect(near.filter((dot) => boxMeetsCircle(box, dot, 6))).toEqual([]);
        expect(near.filter((dot, n) => segmentMeetsBox(near[n - 1] ?? dot, dot, box))).toEqual([]);
        expect(pill && overlap(box, pill)).toBeFalsy();
        expect(isInGraph(box)).toBe(true);
      }
    },
  );

  it.each(CASES.filter(({ view }) => view === 'recent'))(
    'covers no part of the line of the last contests, nor the pill of a peak among them, for $name',
    ({ contests }) => {
      const { points, area, best, pill, contests: shown } = draw('recent', contests, 1220);
      const mark = best < 0 ? null : pill;
      for (const [i] of points.entries()) {
        const room = { area, graph, line: points, marks: mark ? [mark] : [], label: mark ? null : pill };
        const { box } = placeCardClearOfLine(i, cardSize(shown[i]!, 1220), room, null);
        expect(points.filter((dot) => boxMeetsCircle(box, dot, 6))).toEqual([]);
        expect(points.filter((dot, n) => segmentMeetsBox(points[n - 1] ?? dot, dot, box))).toEqual([]);
        expect(mark && overlap(box, mark)).toBeFalsy();
        expect(isInGraph(box)).toBe(true);
      }
    },
  );

  it('covers contests far from the hovered one where the line leaves no free place', () => {
    const full = history(Array.from({ length: 40 }, (_, i) => (i % 2 ? 2400 : 900)));
    const { points, area, contests: shown } = draw('recent', full, 1220);
    for (const i of [0, 19, 20, 39]) {
      const room = { area, graph, line: points, marks: [], label: null };
      const { box } = placeCardClearOfLine(i, cardSize(shown[i]!, 1220), room, null);
      const covered = points.flatMap((dot, n) =>
        segmentMeetsBox(points[n - 1] ?? dot, dot, box) ? Math.abs(n - i) : [],
      );
      expect(Math.min(...covered)).toBeGreaterThanOrEqual(10);
    }
  });

  it.each(
    VIEWS.flatMap((view) =>
      Object.entries({ ...HISTORIES, ...LONG }).map(([name, contests]) => ({ view, name, contests })),
    ),
  )('$view on a phone keeps the card inside the plot and off its point, for $name', ({ view, contests }) => {
    const { points, area, contests: shown } = draw(view, contests, 312);
    // Every size at every point: whether a contest brings a new title depends on the history.
    const sizes = [...new Set(shown.map((contest) => cardSize(contest, 312).height)), 135];
    for (const point of points) {
      for (const height of sizes) {
        const { box } = placeSmallCard(point, { width: 200, height }, area);
        expect(boxMeetsCircle(box, point, 7.9)).toBe(false);
        expect(box.left).toBeGreaterThanOrEqual(area.left);
        expect(box.top).toBeGreaterThanOrEqual(area.top);
        expect(box.left + box.width).toBeLessThanOrEqual(area.left + area.width);
        expect(box.top + box.height).toBeLessThanOrEqual(area.top + area.height);
      }
    }
  });
});
