import { describeLastChange } from '@/platforms/codeforces/rating-graph/last-change';
import {
  FORM_CONTESTS,
  formWindow,
  GRAPH_TITLE_LINE_CLASS,
  GRAPH_VIEW_SWITCH_CLASS,
  type GraphContest,
  type GraphView,
  HERO_CONTEST_COUNT_ATTRIBUTE,
  monthYear,
  readContest,
  recentViewName,
} from '@/platforms/codeforces/rating-graph/model';
import { mountRatingGraph, type RatingGraph } from '@/platforms/codeforces/rating-graph/svg-graph';

/** One contest as Codeforces puts it in the graph data: time, new rating, ..., change, rank, ..., name. */
type ContestRow = (string | number)[];

interface FlotPlot {
  getData(): { data: ContestRow[] }[];
  setupGrid(): void;
  draw(): void;
  resize(): void;
}

type JQueryStatic = (target: Element) => { data(key: 'plot'): FlotPlot | undefined };

declare global {
  interface Window {
    jQuery?: JQueryStatic;
  }
}

const PLACEHOLDER = '#usersRatingGraphPlaceholder';

const contestsText = (count: number, rated: boolean): string =>
  `${String(count)} ${rated ? 'rated ' : ''}${count === 1 ? 'contest' : 'contests'}`;

/** What the title row says beside "Rating": how many contests the graph shows, and from when. */
export function graphSubtitle(contests: readonly GraphContest[], view: GraphView, onlyRated: boolean): string {
  const rated = contests.filter((contest) => contest.rated).length;
  const form = view === 'recent' && rated > 0;
  const shown = form ? formWindow(contests).shown.map(({ contest }) => contest) : contests;
  const unrated = shown.filter((contest) => !contest.rated).length;
  const both = `${String(rated)} rated, ${String(unrated)} unrated`;
  if (form) {
    const count = unrated ? both : contestsText(rated, true);
    return rated > FORM_CONTESTS ? `last ${String(FORM_CONTESTS)} of ${count}` : count;
  }
  const months = [...new Set([monthYear(contests[0]), monthYear(contests.at(-1))])];
  return `${rated && unrated ? both : contestsText(contests.length, onlyRated)}, ${months.join(' to ')}`;
}

/** Fills the title row that the profile card feature put over the graph, and the contest values of the card. */
function describeContests(contests: readonly GraphContest[], view: GraphView): void {
  if (!contests.length) return;
  const onlyRated = document.querySelector<HTMLSelectElement>('#typeSelectForm select')?.value !== 'all';
  const sub = document.querySelector(`.${GRAPH_TITLE_LINE_CLASS}`);
  if (sub) sub.textContent = graphSubtitle(contests, view, onlyRated);
  const heroCount = document.querySelector(`[${HERO_CONTEST_COUNT_ATTRIBUTE}]`);
  if (heroCount) heroCount.textContent = contests.length.toLocaleString('en-US');
  describeLastChange(contests, Date.now());
}

/** Without a drawn graph the switch between its views does nothing. */
function hideViewSwitch(): void {
  document.querySelector(`.${GRAPH_VIEW_SWITCH_CLASS}`)?.setAttribute('hidden', '');
}

/**
 * Runs in the page's own JavaScript world on profile pages. In palette themes it draws the rating graph in the chosen
 * view as an SVG over Codeforces' graph, from the same data, and describes the contests in the title row. With the
 * setting for Codeforces' own graph and in Classic nothing of its plot is ever changed.
 */
export function startPageWorldRatingGraph(): void {
  let contests: readonly GraphContest[] = [];
  let attempts = 0;
  const findPlot = (): void => {
    const jquery = window.jQuery;
    const placeholder = document.querySelector<HTMLElement>(PLACEHOLDER);
    let firstPlot: FlotPlot | undefined;
    try {
      firstPlot = placeholder ? jquery?.(placeholder).data('plot') : undefined;
    } catch {
      hideViewSwitch();
      return;
    }
    if (!jquery || !placeholder || !firstPlot) {
      if (++attempts < 20) setTimeout(findPlot, 250);
      else hideViewSwitch();
      return;
    }
    const root = document.documentElement;
    let graph: RatingGraph | null = null;
    let host: HTMLElement | null = null;

    // Flot draws at the placeholder's size only when built, so redraw whenever the box changes size: the page frame
    // moves the aside after the first draw, the window resizes, the option changes the height. Flot throws at 0 px.
    const fitNativeGraph = (): void => {
      if (placeholder.dataset.ocNativePlot) return;
      const width = placeholder.clientWidth;
      const height = placeholder.clientHeight;
      const drawn = placeholder.querySelector<HTMLCanvasElement>('canvas.flot-base');
      if (width === 0 || height === 0 || (drawn?.offsetWidth === width && drawn.offsetHeight === height)) return;
      // Codeforces builds a new plot on the first click, to turn on zoom and pan.
      const plot = jquery(placeholder).data('plot') ?? firstPlot;
      plot.resize();
      plot.setupGrid();
      plot.draw();
    };
    const showNativeGraph = (): void => {
      if (!host) return;
      graph?.destroy();
      host.remove();
      graph = null;
      host = null;
      delete placeholder.dataset.ocNativePlot;
      fitNativeGraph();
    };
    // The native canvas is drawn at CSS pixel size, so it blurs on a 2x screen. It stays in the layout under the SVG,
    // because Codeforces resizes the plot on every window resize and flot throws at 0 px.
    const showDrawnGraph = (view: GraphView): void => {
      const isFirst = !host;
      if (!host) {
        host = document.createElement('div');
        host.className = 'oc oc-rgraph';
        placeholder.after(host);
      }
      placeholder.dataset.ocNativePlot = 'covered';
      graph?.destroy();
      graph = mountRatingGraph(host, contests, view, isFirst);
    };
    // Codeforces' own error handlers must never see Overclock's errors: a failed step gives back the native graph.
    const orNativeGraph = (step: () => void): void => {
      try {
        step();
      } catch {
        hideViewSwitch();
        try {
          showNativeGraph();
        } catch {
          // The plot itself is broken: leave the page as it is.
        }
      }
    };

    const wanted = (): GraphView | 'native' | null => {
      if (!root.dataset.ocDs) return null;
      if (root.dataset.ocGraph === 'native') return 'native';
      // A history without the switch must not stay in the view that the switch leaves.
      return root.dataset.ocGraph === 'recent' && recentViewName(contests) ? 'recent' : 'all';
    };
    const apply = (view: GraphView | 'native' | null): void => {
      if (view) describeContests(contests, view === 'native' ? 'all' : view);
      if (contests.length && view && view !== 'native') showDrawnGraph(view);
      else showNativeGraph();
    };

    orNativeGraph(() => {
      contests = (firstPlot.getData()[0]?.data ?? []).flatMap((row) => readContest(row) ?? []);
      new ResizeObserver(() => {
        orNativeGraph(fitNativeGraph);
      }).observe(placeholder);
    });
    let shown = wanted();
    orNativeGraph(() => {
      apply(shown);
    });
    new MutationObserver(() => {
      const view = wanted();
      if (view === shown) return;
      shown = view;
      orNativeGraph(() => {
        apply(view);
      });
    }).observe(root, { attributes: true, attributeFilter: ['data-oc-ds', 'data-oc-graph'] });
  };
  findPlot();
}
