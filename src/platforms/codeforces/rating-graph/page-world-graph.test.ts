import type { GraphContest } from './model';
import { graphSubtitle, startPageWorldRatingGraph } from './page-world-graph';

const DAY = 86_400_000;

const row = (i: number, rating: number, change: number) => [
  1_700_000_000_000 + i * 30 * DAY,
  rating,
  i,
  `Round ${String(i)}`,
  '',
  change,
  120,
  `/contest/${String(i)}/standings/participant/7`,
  '',
  '',
  '1',
  `Round ${String(i)}`,
];

/** Codeforces' profile graph as the page builds it: a placeholder with a Flot plot, and the profile card's nodes. */
function codeforcesProfileGraph(
  look: string | null,
  { style = '', dataThrows = false, count = 3 }: { style?: string; dataThrows?: boolean; count?: number } = {},
) {
  document.body.innerHTML = `
    <b data-oc-hero-contests></b>
    <p id="change"><b data-oc-hero-last-change></b><i data-oc-hero-last-change-age></i></p>
    <span class="oc-plot-head-sub"></span><div class="oc-plot-head-view"></div>
    <div id="usersRatingGraphPlaceholder" style="height: 300px"></div>`;
  const placeholder = document.querySelector<HTMLElement>('#usersRatingGraphPlaceholder');
  if (!placeholder) throw new Error('no placeholder');
  const { dataset } = document.documentElement;
  if (look) dataset.ocDs = look;
  else delete dataset.ocDs;
  if (style) dataset.ocGraph = style;
  else delete dataset.ocGraph;
  const options = { grid: { color: '#545454', borderWidth: 1 }, legend: { show: true } };
  const series = [
    {
      color: '#edc240',
      data: Array.from({ length: count }, (_, i) => row(i + 1, 1100 + i * 10, i ? 10 : 1100)),
      lines: { lineWidth: 2 },
      points: { fillColor: '#ffffff', radius: 3, lineWidth: 2 },
    },
  ];
  const plot = {
    getOptions: () => options,
    getData: () => {
      if (dataThrows) throw new TypeError('no data');
      return series;
    },
    setupGrid: vi.fn(),
    draw: vi.fn(),
    resize: vi.fn(),
  };
  const data = vi.fn(() => plot);
  Object.assign(window, { jQuery: () => ({ data }) });
  return { placeholder, plot, data, state: () => JSON.stringify([options, series, placeholder.outerHTML]) };
}

const nextMutations = () => new Promise((resolve) => setTimeout(resolve, 0));
const drawn = () => document.querySelector('.oc-rgraph');
const text = (selector: string) => document.querySelector(selector)?.textContent;

/** The box has a size in a browser; jsdom gives every element 0. */
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
});

afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.ocDs;
  delete document.documentElement.dataset.ocGraph;
  Reflect.deleteProperty(window, 'jQuery');
});

describe('the page-world rating graph script', () => {
  it.each([
    ['', 5, 'oc-rgraph-all'],
    ['recent', 5, 'oc-rgraph-recent'],
    ['recent', 4, 'oc-rgraph-all'],
    ['climb', 5, 'oc-rgraph-all'],
  ])('draws data-oc-graph="%s" with %i contests as %s', (style, count, className) => {
    const graph = codeforcesProfileGraph('dark', { style, count });
    startPageWorldRatingGraph();
    expect(document.querySelector('.oc-rgraph-svg')?.classList).toContain(className);
    expect(graph.placeholder.dataset.ocNativePlot).toBe('covered');
  });

  it('never touches the plot with the setting for the native graph, and still describes the contests', async () => {
    const graph = codeforcesProfileGraph('dark', { style: 'native', count: 5 });
    const before = graph.state();
    startPageWorldRatingGraph();
    graph.placeholder.click();
    await nextMutations();
    expect(graph.state()).toBe(before);
    expect(drawn()).toBeNull();
    expect(text('.oc-plot-head-sub')).toBe('5 rated contests, Dec 2023 to Apr 2024');
    expect(text('[data-oc-hero-contests]')).toBe('5');
    expect(text('[data-oc-hero-last-change]')).toBe('+10');
    expect(text('[data-oc-hero-last-change-age]')).toMatch(/ago$/);
    expect(document.querySelector<HTMLElement>('#change')?.dataset.ocTone).toBe('stale');
  });

  it('follows a new choice, and gives the untouched native graph back for the setting and in Classic', async () => {
    const graph = codeforcesProfileGraph('light', { count: 6 });
    const before = graph.state();
    startPageWorldRatingGraph();
    const { dataset } = document.documentElement;
    dataset.ocGraph = 'recent';
    await nextMutations();
    expect(document.querySelectorAll('.oc-rgraph-recent')).toHaveLength(1);
    expect(text('.oc-plot-head-sub')).toBe('6 rated contests');

    dataset.ocGraph = 'native';
    await nextMutations();
    expect(drawn()).toBeNull();
    expect(graph.state()).toBe(before);

    delete dataset.ocGraph;
    await nextMutations();
    expect(drawn()).not.toBeNull();
    delete dataset.ocDs;
    await nextMutations();
    expect(drawn()).toBeNull();
    expect(graph.state()).toBe(before);
  });

  it('says how much of a long history the last contests show', () => {
    codeforcesProfileGraph('light', { style: 'recent', count: 125 });
    startPageWorldRatingGraph();
    expect(text('.oc-plot-head-sub')).toBe('last 40 of 125 rated contests');
  });

  it('changes nothing in Classic', () => {
    const graph = codeforcesProfileGraph(null);
    const before = graph.state();
    startPageWorldRatingGraph();
    expect(graph.state()).toBe(before);
    expect(graph.plot.draw).not.toHaveBeenCalled();
    expect(text('.oc-plot-head-sub')).toBe('');
    expect(drawn()).toBeNull();
  });

  it('leaves the native graph in place, and the error out of the page, when the plot is broken', async () => {
    const graph = codeforcesProfileGraph('dark', { dataThrows: true });
    expect(startPageWorldRatingGraph).not.toThrow();
    document.documentElement.dataset.ocGraph = 'recent';
    await nextMutations();
    expect(document.querySelector('.oc-plot-head-view')?.hasAttribute('hidden')).toBe(true);
    expect(graph.placeholder.childElementCount).toBe(0);
    expect(graph.placeholder.dataset.ocNativePlot).toBeUndefined();
    expect(drawn()).toBeNull();
  });

  it('gives up without a change when the page never builds a plot', () => {
    vi.useFakeTimers();
    const graph = codeforcesProfileGraph('dark');
    graph.data.mockReturnValue(undefined as never);
    startPageWorldRatingGraph();
    vi.advanceTimersByTime(10_000);
    vi.useRealTimers();
    expect(document.querySelector('.oc-plot-head-view')?.hasAttribute('hidden')).toBe(true);
    expect(graph.data).toHaveBeenCalledTimes(20);
    expect(graph.placeholder.dataset.ocNativePlot).toBeUndefined();
    expect(drawn()).toBeNull();
  });
});

describe('graphSubtitle', () => {
  const contests = (rated: number, unrated: number): GraphContest[] =>
    Array.from({ length: rated + unrated }, (_, i) => ({
      time: Date.UTC(2026, 0, 5 + i),
      rating: 1000,
      change: 0,
      place: i < rated ? 5 : -1,
      name: 'Round',
      url: '',
      rated: i < rated,
    }));

  it('counts the rated and the unrated contests apart when the graph shows both', () => {
    expect(graphSubtitle(contests(23, 7), 'recent', false)).toBe('23 rated, 7 unrated');
    expect(graphSubtitle(contests(23, 7), 'all', false)).toBe('23 rated, 7 unrated, Jan 2026 to Feb 2026');
    expect(graphSubtitle(contests(61, 2), 'recent', false)).toBe('last 40 of 61 rated, 2 unrated');
  });

  it('names one kind when the graph shows one', () => {
    expect(graphSubtitle(contests(1, 0), 'all', true)).toBe('1 rated contest, Jan 2026');
    expect(graphSubtitle(contests(0, 3), 'all', false)).toBe('3 contests, Jan 2026');
    expect(graphSubtitle(contests(61, 0), 'recent', true)).toBe('last 40 of 61 rated contests');
  });
});
