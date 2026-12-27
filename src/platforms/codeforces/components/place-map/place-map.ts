import { el, svg } from '@/core/dom/create-element';
import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';
import { pulseInView } from '@/platforms/codeforces/ui/pulse-in-view';

import { drawDots, drawLabels, drawLand } from './draw-map';
import { BAND_ASPECTS, MAP_COUNTRIES } from './map-countries';
import { BAND_DOTS, BOX_DOTS, foldedCity, type MapCity, type MapDot, mapDots } from './map-dots';
import { labelWidth, placeLabels } from './map-labels';
import {
  BAND_HEIGHT,
  bandView,
  besideSize,
  boxView,
  CLOSED_ROWS,
  isLand,
  type MapShape,
  type MapSize,
  type MapView,
  OPEN_ROWS,
  outlinesOf,
  partOfCountry,
  type Spot,
} from './map-view';

const MOST_LABELS = 8;
/** A pointer this close to a dot means that dot: most of them are smaller than a pointer can hit. */
const POINTER_REACH = 8;
const TIP_ROOM = 24;
const NAMES_IN_WORDS = 3;

/** Whether a country has enough cities for a map of all of them. */
export const hasCityBand = (code: string | null): code is string => code !== null && code in BAND_ASPECTS;
export const hasMap = (code: string): boolean => MAP_COUNTRIES.has(code);

const shapes = new Map<string, Promise<MapShape | null>>();

function loadShape(code: string): Promise<MapShape | null> {
  const loading =
    shapes.get(code) ??
    fetch(extensionUrl(`/maps/${code}.json`))
      .then((response) => (response.ok ? (response.json() as Promise<MapShape>) : null))
      .catch(() => null);
  shapes.set(code, loading);
  return loading;
}

const counted = (count: number, one: string, many: string): string =>
  `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;

function tipOf({ name, people, colleges }: MapDot): HTMLElement {
  return el('div', { class: 'oc-place-map__tip', 'aria-hidden': 'true' }, [
    el('b', {}, name),
    el('span', {}, `${people.toLocaleString('en-US')} in ${counted(colleges, 'organization', 'organizations')}`),
  ]);
}

interface PaneOptions {
  readonly code: string;
  /** The city with the ring: the user's own on a country page, the city of the page in a box. */
  readonly marked: string | null;
  /** Whether the ring moves: only around the user's own city. */
  readonly isOwn: boolean;
  readonly isQuiet: boolean;
  readonly viewOf: (shape: MapShape, size: MapSize) => MapView;
  readonly mostLabels: (size: MapSize) => number;
  readonly describe: (shape: MapShape, cities: readonly MapCity[]) => string;
  readonly signal: AbortSignal;
}

interface MapPane {
  readonly element: HTMLElement;
  readonly showCities: (cities: readonly MapCity[]) => void;
  readonly light: (lit: ReadonlySet<string>) => void;
  /** The dot of a city, under the pointer or for its row in the list. */
  readonly point: (name: string | null, withTip: boolean) => void;
  readonly dotAt: (spot: Spot) => MapDot | null;
}

/** One map: the land comes with its file, the dots with the cities, and both again when the size of the pane changes. */
function mapPane({
  code,
  marked: markedCity,
  isOwn,
  isQuiet,
  viewOf,
  mostLabels,
  describe,
  signal,
}: PaneOptions): MapPane {
  const element = el('div', { class: 'oc-place-map__pane' });
  const land = svg('g');
  const dotLayer = svg('g', { class: 'oc-map-dots' });
  const labelLayer = svg('g', { class: 'oc-map-dots' });
  const pointed = svg('circle', { class: 'oc-map-pointed', r: 0 });
  const drawing = svg('svg', { role: 'img' }, [land, dotLayer, pointed, labelLayer]);
  // An element of its own above the drawing: its movement then costs no new painting of the map.
  const ring = el('span', { class: 'oc-place-map__ring' });
  const endPulses = isOwn ? pulseInView(ring, element) : null;
  let shape: MapShape | null = null;
  let outlines: readonly (readonly Spot[])[] = [];
  let size: MapSize | null = null;
  let cities: readonly MapCity[] | null = null;
  /** The name of the marked city as the cities have it. */
  let marked: string | null = null;
  let lit: ReadonlySet<string> = new Set();
  let dots: readonly MapDot[] = [];
  let tip: HTMLElement | null = null;

  const drawDotLayer = (): void => {
    dotLayer.replaceChildren(...drawDots(dots, { marked, lit, isQuiet }));
  };

  const pane: MapPane = {
    element,
    showCities(next) {
      cities = next;
      marked =
        next.find(({ name }) => markedCity !== null && foldedCity(name) === foldedCity(markedCity))?.name ?? null;
      draw();
    },
    light(next) {
      lit = next;
      if (dots.length > 0) drawDotLayer();
    },
    point(name, withTip) {
      tip?.remove();
      tip = null;
      const dot = name === null ? null : dots.find((other) => other.name === name || other.covered.includes(name));
      pointed.setAttribute('r', dot ? String(dot.radius + 3) : '0');
      if (!dot || !size) return;
      pointed.setAttribute('cx', String(dot.x));
      pointed.setAttribute('cy', String(dot.y));
      if (!withTip) return;
      tip = tipOf(dot);
      const width = Math.max(...[...tip.children].map((line) => labelWidth(line.textContent) * 1.2)) + TIP_ROOM;
      const left = Math.max(4, Math.min(dot.x - width / 2, size.width - width - 4));
      const away = dot.radius + 9;
      tip.style.left = `${String(Math.round(left))}px`;
      if (dot.y < size.height / 2) tip.style.top = `${String(Math.round(dot.y + away))}px`;
      else tip.style.bottom = `${String(Math.round(size.height - dot.y + away))}px`;
      element.append(tip);
    },
    dotAt(spot) {
      const near = dots
        .map((dot) => ({ dot, away: Math.hypot(dot.x - spot.x, dot.y - spot.y) - dot.radius }))
        .filter(({ away }) => away < POINTER_REACH)
        .sort((a, b) => a.away - b.away);
      return near[0]?.dot ?? null;
    },
  };

  function draw(): void {
    if (!shape || !size) return;
    const view = viewOf(shape, size);
    drawing.setAttribute('viewBox', `0 0 ${String(size.width)} ${String(size.height)}`);
    land.replaceChildren(drawLand(shape.land, view));
    if (!drawing.isConnected) element.prepend(drawing);
    if (!cities) return;
    pane.point(null, false);
    dots = mapDots(shape, view, cities, marked, isQuiet ? BOX_DOTS : BAND_DOTS);
    drawDotLayer();
    const labels = placeLabels(dots, view, mostLabels(size), marked);
    const isOnLand = ({ x, y }: Spot): boolean =>
      isLand(outlines, { x: (x - view.x) / view.scale, y: (y - view.y) / view.scale });
    labelLayer.replaceChildren(...drawLabels(labels, marked, isOnLand));
    drawing.setAttribute('aria-label', describe(shape, cities));
    const own = marked === null ? undefined : dots.find(({ name }) => name === marked);
    if (own) {
      ring.style.left = `${String(own.x)}px`;
      ring.style.top = `${String(own.y)}px`;
      element.append(ring);
    } else ring.remove();
  }

  const watch = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const { width, height } = entry.contentRect;
    if (width === 0 || (size?.width === width && size.height === height)) return;
    size = { width, height };
    draw();
  });
  watch.observe(element);
  signal.addEventListener('abort', () => {
    watch.disconnect();
    endPulses?.();
  });
  void loadShape(code).then((loaded) => {
    if (!loaded || signal.aborted) return;
    shape = loaded;
    outlines = outlinesOf(loaded.land);
    draw();
  });
  return pane;
}

const namesInWords = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${String(names.at(-1))}`;

export interface CityBand {
  readonly element: HTMLElement;
  readonly showCities: (cities: readonly MapCity[]) => void;
  /** Puts the list of the cities beside the map. The rows name their city in `data-oc-city`; `open` are the open ones. */
  readonly showList: (list: HTMLElement, open: ReadonlySet<string>) => void;
  /** Brings the row of a city to the top of the list. */
  readonly goToRow: (name: string) => void;
}

export interface CityBandOptions {
  readonly code: string;
  readonly country: string;
  readonly ownCity: string | null;
  /** Called for a click on the dot of a city that is not open. */
  readonly onPick: (name: string) => void;
  readonly signal: AbortSignal;
}

/**
 * The map of all cities of a country beside their list. It has its height before anything is read, and only the reader
 * changes it: with "Show all" it grows to twice the rows, and the rest of them scrolls.
 */
export function cityBand({ code, country, ownCity, onPick, signal }: CityBandOptions): CityBand {
  const aspect = BAND_ASPECTS[code] ?? 1;
  const pane = mapPane({
    code,
    marked: ownCity,
    isOwn: true,
    isQuiet: false,
    // The cities stay where they are when the list grows; the coast goes on under them.
    viewOf: (shape, { width, height }) => bandView(shape, { width, height: Math.min(height, BAND_HEIGHT) }),
    mostLabels: () => MOST_LABELS,
    describe: (_, cities) =>
      `Map of ${country}: ${counted(cities.length, 'city', 'cities')} with organizations, most people in ${namesInWords(
        cities.slice(0, NAMES_IN_WORDS).map(({ name }) => name),
      )}. The list next to it has every city.`,
    signal,
  });
  const listSide = el('div', { class: 'oc-place-map__list', 'data-oc-loading': true });
  const element = el(
    'div',
    {
      class: 'oc-place-map__band',
      style: { '--oc-map-width': `${String(besideSize(aspect).width)}px`, '--oc-map-aspect': String(aspect) },
    },
    [pane.element, listSide],
  );
  const rows = (): HTMLElement[] => [...listSide.querySelectorAll<HTMLElement>('[data-oc-city]')];
  const rowOf = (name: string): HTMLElement | undefined => rows().find((row) => row.dataset.ocCity === name);
  let open: ReadonlySet<string> = new Set();
  let pointedDot: MapDot | null = null;
  let shownRows = CLOSED_ROWS;
  const moreButtonTop = (): number => listSide.querySelector('.oc-place-box__more')?.getBoundingClientRect().top ?? 0;

  const pointAt = (dot: MapDot | null): void => {
    if (dot === pointedDot) return;
    pointedDot = dot;
    pane.point(dot?.name ?? null, true);
    pane.element.toggleAttribute('data-oc-pointed', dot !== null);
    for (const row of rows()) row.toggleAttribute('data-oc-pointed', row.dataset.ocCity === dot?.name);
  };
  // The drawing takes no pointer events, so the offsets are always those of the pane.
  pane.element.addEventListener('pointermove', (event) => {
    pointAt(pane.dotAt({ x: event.offsetX, y: event.offsetY }));
  });
  pane.element.addEventListener('pointerleave', () => {
    pointAt(null);
  });
  pane.element.addEventListener('click', (event) => {
    const dot = pane.dotAt({ x: event.offsetX, y: event.offsetY });
    if (!dot) return;
    if (open.has(dot.name)) rowOf(dot.name)?.click();
    else onPick(dot.name);
  });
  const pointAtRow = ({ target }: Event): void => {
    const row = target instanceof Element ? target.closest<HTMLElement>('[data-oc-city]') : null;
    pane.point(row?.dataset.ocCity ?? null, false);
  };
  listSide.addEventListener('pointerover', pointAtRow);
  listSide.addEventListener('focusin', pointAtRow);
  listSide.addEventListener('pointerleave', () => {
    pane.point(null, false);
  });

  return {
    element,
    showCities(cities) {
      if (cities.length === 0) element.remove();
      else pane.showCities(cities);
    },
    showList(list, nowOpen) {
      const before = listSide.querySelector('.oc-place-box__body')?.scrollTop ?? 0;
      const rowsNow = Math.max(CLOSED_ROWS, Math.min(list.querySelectorAll('[data-oc-city]').length, OPEN_ROWS));
      const isShorter = rowsNow < shownRows;
      const buttonTop = isShorter ? moreButtonTop() : 0;
      shownRows = rowsNow;
      element.style.setProperty('--oc-map-rows', String(rowsNow));
      listSide.removeAttribute('data-oc-loading');
      listSide.replaceChildren(list);
      const body = list.querySelector('.oc-place-box__body');
      if (body && before > 0) body.scrollTop = before;
      // The button stays under the pointer.
      if (isShorter) window.scrollBy({ top: moreButtonTop() - buttonTop, behavior: 'instant' });
      open = new Set(nowOpen);
      pane.light(open);
    },
    goToRow(name) {
      const row = rowOf(name);
      const body = row?.closest('.oc-place-box__body');
      if (row && body) body.scrollTop += row.getBoundingClientRect().top - body.getBoundingClientRect().top;
    },
  };
}

export interface CityBoxOptions {
  readonly code: string;
  readonly country: string;
  readonly city: string;
  readonly lat: number;
  readonly lng: number;
  readonly isOwn: boolean;
  /** The page of the country, which a click opens. */
  readonly href: string;
  readonly signal: AbortSignal;
}

export interface CityBox {
  readonly element: HTMLElement;
  readonly showCities: (cities: readonly MapCity[]) => void;
}

/** One city on the coast of its country, with its name and its part of the country under it. */
export function cityBox({ code, country, city, lat, lng, isOwn, href, signal }: CityBoxOptions): CityBox {
  const place = { lat, lng };
  const where = el('span', {}, country);
  const words = (shape: MapShape): string | null => {
    const part = city === country ? null : partOfCountry(shape, place);
    return part && `In the ${part} of ${country}`;
  };
  const pane = mapPane({
    code,
    marked: city,
    isOwn,
    isQuiet: true,
    viewOf: boxView,
    mostLabels: () => 1,
    describe: (shape) => {
      const text = words(shape);
      where.textContent = text ?? country;
      return `${city}, ${text ? text.replace(/^In/u, 'in') : country}`;
    },
    signal,
  });
  // The city stands where the page says, even when another city of the country has its name.
  const own: MapCity = { name: city, places: [{ ...place, people: 0, colleges: 0 }] };
  pane.showCities([own]);
  return {
    element: el('a', { class: 'oc-place-map__box', href, title: `Open the rating of ${country}` }, [
      pane.element,
      el('span', { class: 'oc-place-map__words' }, [el('b', {}, city), where]),
    ]),
    showCities: (cities) => {
      pane.showCities([own, ...cities.filter(({ name }) => name !== city)]);
    },
  };
}
