import { inView, type MapShape, type MapView, onShape } from './map-view';

/** Where a city stands. Two cities of one name in one country are one row of the list and two places. */
export interface CityPlace {
  readonly lat: number;
  readonly lng: number;
  /** The people who list a college of this place. */
  readonly people: number;
  readonly colleges: number;
}

export interface MapCity {
  readonly name: string;
  readonly places: readonly CityPlace[];
}

/** A dot of the map: one place, and the smaller places that it would cover. */
export interface MapDot {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly people: number;
  readonly colleges: number;
  /** The cities under this dot, largest first. */
  readonly covered: readonly string[];
}

/** A city name without accents and case: Codeforces and the organization data write some of them in two ways. */
export const foldedCity = (name: string): string => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The radius of the dot of the smallest and of the largest city. */
export interface DotSizes {
  readonly least: number;
  readonly most: number;
}
export const BAND_DOTS: DotSizes = { least: 1.7, most: 7.5 };
/** Around one city the others are only the ground. */
export const BOX_DOTS: DotSizes = { least: 1.2, most: 2.6 };
/** A dot closer than this to the edge would be cut. */
const EDGE = 3;

/** The dot of the city that the page is about has one size, whatever its people. */
export const MARK_RADIUS = 4.5;

/** The area of a dot shows its people, against the largest city of the country. */
const radiusOf = (people: number, largest: number, { least, most }: DotSizes): number =>
  Math.round((least + (most - least) * Math.sqrt(people / Math.max(1, largest))) * 10) / 10;

/**
 * The dots of the cities, the largest first, except that the dot of `marked` comes before all. A city without a point,
 * or far from the rest of the country, has none: it is in the list.
 */
export function mapDots(
  shape: MapShape,
  view: MapView,
  cities: readonly MapCity[],
  marked: string | null = null,
  sizes: DotSizes = BAND_DOTS,
): readonly MapDot[] {
  const largest = Math.max(0, ...cities.flatMap(({ places }) => places.map(({ people }) => people)));
  const all = cities.flatMap(({ name, places }) =>
    places.map((place) => ({ name, ...place, ...inView(view, onShape(shape, place)) })),
  );
  const visible = all
    .filter(({ x, y }) => x > EDGE && x < view.width - EDGE && y > EDGE && y < view.height - EDGE)
    .sort((a, b) => Number(b.name === marked) - Number(a.name === marked) || b.people - a.people);
  const dots: (MapDot & { covered: string[] })[] = [];
  for (const { name, x, y, people, colleges } of visible) {
    const over = dots.find((dot) => Math.hypot(dot.x - x, dot.y - y) < Math.max(1.5, dot.radius * 0.8));
    if (over) {
      if (over.name !== name && !over.covered.includes(name)) over.covered.push(name);
      continue;
    }
    const radius = name === marked ? MARK_RADIUS : radiusOf(people, largest, sizes);
    dots.push({ name, x, y, radius, people, colleges, covered: [] });
  }
  return dots;
}
