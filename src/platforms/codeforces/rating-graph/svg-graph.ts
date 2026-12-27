import { pulseInView } from '@/platforms/codeforces/ui/pulse-in-view';

import { cardSize, fillContestCard, html, NARROW_GRAPH } from './contest-card';
import { drawGraph, type Drawing, svg } from './draw';
import type { GraphContest, GraphView } from './model';
import { type Box, placeCard, placeCardClearOfLine, placeSmallCard, type Side } from './placement';

const POINT_HIT = 24;
/** Contests this far apart on average have room for larger points; closer than the second, full points merge into a blot. */
const SPARSE = 20;
const DENSE = 2.5;
/** Closer than this, points hide the line, so only a point with a meaning shows until it is hovered or has the focus. */
const CROWDED = 7;
/** The card of a contest leaves this many contests on each side of it in sight. */
const NEIGHBOURS = 5;

/** The bar and the number of one contest under the plot. */
const barBox = (x: number, area: Box, graph: Box): Box => {
  const top = area.top + area.height;
  return { left: x - 16, top, width: 32, height: graph.height - top };
};

/** A drawn rating graph: destroy it to give the box back to the native graph. */
export interface RatingGraph {
  destroy(): void;
}

/**
 * Draws the rating graph as an SVG inside `host`: the rank bands in Codeforces' own colors, the rating line, one point
 * per contest, a rating axis and a mark on the highest rating. `isFirst` lets the line draw itself in. Hover, focus and
 * the arrow keys show a contest's card; a click or Enter opens the standings page of its place.
 */
export function mountRatingGraph(
  host: HTMLElement,
  history: readonly GraphContest[],
  view: GraphView,
  isFirst: boolean,
): RatingGraph {
  const root = svg('svg', {
    class: `oc-rgraph-svg oc-rgraph-${view}${isFirst ? ' oc-rgraph-intro' : ''}`,
    role: 'group',
  });
  const card = html('div', 'oc oc-graph-card');
  card.hidden = true;
  // An element of its own over the drawing: inside the SVG every picture of its movement costs a layout.
  const now = html('span', 'oc-rgraph-now');
  host.replaceChildren(root, now, card);
  const endPulses = pulseInView(now, host);
  setTimeout(() => {
    root.classList.remove('oc-rgraph-intro');
  }, 1600);

  const nothing = { left: 0, top: 0, width: 0, height: 0 };
  let drawing: Drawing = {
    nodes: [],
    contests: [],
    points: [],
    links: [],
    area: nothing,
    best: -1,
    pill: null,
    guide: null,
  };
  let graph = nothing;
  let cardSide: Side | null = null;
  let active = -1;
  let focusIndex = Infinity;
  let hovered = -1;
  // Read once per hover: the card changes the page at every point, so a read per move would lay the page out each time.
  let rootLeft: number | null = null;

  const showCard = (index: number): void => {
    const contest = drawing.contests[index];
    const point = drawing.points[index];
    drawing.links[active]?.classList.remove('oc-rgraph-point-active');
    active = contest && point ? index : -1;
    card.hidden = active < 0;
    drawing.guide?.classList.toggle('oc-rgraph-guide-on', active >= 0);
    if (!contest || !point) {
      cardSide = null;
      return;
    }
    drawing.links[index]?.classList.add('oc-rgraph-point-active');
    const small = graph.width < NARROW_GRAPH;
    fillContestCard(card, contest, small);
    const { points, area, best, pill, guide } = drawing;
    guide?.setAttribute('transform', `translate(${String(Math.round(point.x))})`);
    const peak = points[best];
    const size = cardSize(contest, graph.width);
    const marks = [
      ...(peak ? [{ left: peak.x - 4, top: peak.y - 4, width: 8, height: 8 }] : []),
      ...(pill ? [pill] : []),
    ];
    const near = points.slice(Math.max(0, index - NEIGHBOURS), index + NEIGHBOURS + 1);
    const { box, side } = small
      ? placeSmallCard(point, size, area)
      : view === 'recent'
        ? placeCardClearOfLine(
            index,
            size,
            {
              area,
              graph,
              line: points,
              marks: [...(peak ? marks : []), barBox(point.x, area, graph)],
              label: peak ? null : pill,
            },
            cardSide,
          )
        : placeCard(point, size, { area, graph, line: points, near, marks }, cardSide);
    cardSide = side;
    // The room is an upper bound, so the card takes the end of it that is nearest to the point.
    const share = side === 'below' ? 0 : side === 'above' ? 1 : 0.5;
    card.style.setProperty('--oc-graph-card-x', `${box.left.toFixed(1)}px`);
    card.style.setProperty('--oc-graph-card-y', `${(box.top + share * box.height).toFixed(1)}px`);
    card.style.setProperty('--oc-graph-card-share', String(-share));
  };

  const draw = (width: number, height: number): void => {
    if (!width || !height || !history.length) return;
    const hadFocus = drawing.links.indexOf(document.activeElement as SVGAElement);
    drawing = drawGraph(view, history, width, height);
    graph = { left: 0, top: 0, width, height };
    card.classList.toggle('oc-graph-card-narrow', width < NARROW_GRAPH);
    root.setAttribute('width', String(width));
    root.setAttribute('height', String(height));
    root.setAttribute('viewBox', `0 0 ${String(width)} ${String(height)}`);
    const { contests, links, points, best } = drawing;
    const latest = points.at(-1);
    now.hidden = !latest || best === points.length - 1;
    now.style.left = `${(latest?.x ?? 0).toFixed(1)}px`;
    now.style.top = `${(latest?.y ?? 0).toFixed(1)}px`;
    const spacing = width / contests.length;
    root.classList.toggle('oc-rgraph-sparse', spacing > SPARSE);
    root.classList.toggle('oc-rgraph-dense', spacing < DENSE);
    root.classList.toggle('oc-rgraph-crowded', spacing < CROWDED);
    const rated = contests.filter((contest) => contest.rated);
    const highest = Math.max(...history.filter((contest) => contest.rated).map((contest) => contest.rating));
    root.setAttribute(
      'aria-label',
      `Rating graph, ${String(contests.length)} contests, ${rated.length ? `max ${String(highest)}, ` : ''}now ${String(contests.at(-1)?.rating ?? '')}`,
    );
    focusIndex = Math.min(focusIndex, links.length - 1);
    links[focusIndex]?.setAttribute('tabindex', '0');
    root.replaceChildren(...drawing.nodes);
    rootLeft = null;
    links[hadFocus]?.focus({ preventScroll: true });
    showCard(active);
  };

  const nearest = (clientX: number): number => {
    rootLeft ??= root.getBoundingClientRect().left;
    const x = clientX - rootLeft;
    let best = -1;
    let distance = POINT_HIT;
    drawing.points.forEach((point, i) => {
      const gap = Math.abs(point.x - x);
      if (gap <= distance) {
        distance = gap;
        best = i;
      }
    });
    return best;
  };
  const moveFocus = (index: number): void => {
    drawing.links[focusIndex]?.setAttribute('tabindex', '-1');
    drawing.links[index]?.setAttribute('tabindex', '0');
    focusIndex = index;
  };
  const open = (index: number): void => {
    const url = drawing.contests[index]?.url;
    if (url) window.location.assign(url);
  };

  root.addEventListener('pointerenter', () => {
    rootLeft = null;
  });
  root.addEventListener('pointermove', (event) => {
    hovered = nearest(event.clientX);
    if (hovered === active) return;
    host.toggleAttribute('data-oc-hover', hovered >= 0);
    showCard(hovered);
  });
  root.addEventListener('pointerleave', () => {
    hovered = -1;
    host.removeAttribute('data-oc-hover');
    showCard(drawing.links.indexOf(document.activeElement as SVGAElement));
  });
  root.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) return;
    if (hovered >= 0) open(hovered);
  });
  root.addEventListener('focusin', (event) => {
    const index = drawing.links.indexOf(event.target as SVGAElement);
    if (index < 0) return;
    moveFocus(index);
    showCard(index);
  });
  root.addEventListener('focusout', (event) => {
    if (!(event.relatedTarget instanceof Node && root.contains(event.relatedTarget))) showCard(hovered);
  });
  root.addEventListener('keydown', (event) => {
    const { links } = drawing;
    const index = links.indexOf(event.target as SVGAElement);
    if (index < 0) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      open(index);
      return;
    }
    const steps: Readonly<Record<string, number | undefined>> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: links.length - 1,
    };
    const next = steps[event.key];
    if (next === undefined) return;
    event.preventDefault();
    links[Math.min(Math.max(next, 0), links.length - 1)]?.focus({ preventScroll: true });
  });

  let drawnSize = '';
  const drawAtSize = (width: number, height: number): void => {
    const size = `${String(width)}x${String(height)}`;
    if (size === drawnSize) return;
    drawnSize = size;
    draw(width, height);
  };
  const observer = new ResizeObserver(() => {
    drawAtSize(host.clientWidth, host.clientHeight);
  });
  observer.observe(host);
  drawAtSize(host.clientWidth, host.clientHeight);

  return {
    destroy: () => {
      observer.disconnect();
      endPulses();
      host.replaceChildren();
    },
  };
}
