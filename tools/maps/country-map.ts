import {
  aspectOf,
  bandView,
  besideSize,
  BOX_SIZE,
  boxView,
  type Frame,
  type MapShape,
  type MapView,
  NARROWEST_BAND,
  onShape,
  OPEN_BAND_HEIGHT,
  type Spot,
  STACKED_BELOW,
  stackedSize,
} from '../../src/platforms/codeforces/components/place-map/map-view';
import { areaOf, clip, frameOf, pathOf, type Ring, simplify } from './topology';

export interface CityPoint {
  readonly name: string;
  readonly lat: number;
  readonly lng: number;
}

/** A country needs this many cities with a point for a map of all of them; with fewer the list of cities is enough. */
export const MIN_BAND_CITIES = 10;
/** A shape has two units in a pixel of the largest map, one device pixel of a sharp screen. */
const UNITS_PER_PIXEL = 2;
/** In units: a coast line may lie half a pixel beside the real one. */
const TOLERANCE = 0.9;
/** In square units: a smaller island is not visible. */
const SMALLEST_ISLAND = 12;
/** Room beside the window in units, so its edge stays out of view. */
const WINDOW_ROOM = 8;
/** A part of the country this far from the largest one, as a share of its diagonal, would shrink the map. */
const NEAR_PART = 0.12;
const WIDEST_PART_DEGREES = 200;
/** Degrees around a country in which a point still counts as inside: the outlines are rough. */
const EDGE_ROOM = 0.3;
/** Land without a city is cut away, but this many degrees stay around the cities. */
const MIN_ROOM_DEGREES = 3;
const ROOM_SHARE = 0.14;
/** The least size of a country in view, in degrees: a city state needs some coast around it. */
const LEAST_DEGREES = 0.6;

const joined = (a: Frame, b: Frame): Frame => [
  Math.min(a[0], b[0]),
  Math.min(a[1], b[1]),
  Math.max(a[2], b[2]),
  Math.max(a[3], b[3]),
];
const meanX = (ring: Ring): number => ring.reduce((sum, { x }) => sum + x, 0) / ring.length;
const turned = (ring: Ring, x: number): Ring => {
  const turn = Math.round((x - meanX(ring)) / 360) * 360;
  return turn === 0 ? ring : ring.map((point) => ({ x: point.x + turn, y: point.y }));
};
const holds = ([left, top, right, bottom]: Frame, { x, y }: Spot, room = 0): boolean =>
  x > left - room && x < right + room && y > top - room && y < bottom + room;
const atLeast = (from: number, to: number, size: number): [number, number] => {
  const missing = Math.max(0, size - (to - from)) / 2;
  return [from - missing, to + missing];
};

/** The frame of a country in degrees: the largest part, those close to it, and those with a tenth of its cities. */
function countryFrame(polygons: readonly Ring[][], cities: readonly CityPoint[]): Frame {
  const outlines = polygons.flatMap(([outer]) => (outer ? [outer] : []));
  const [largest] = [...outlines].sort((a, b) => areaOf(b) - areaOf(a));
  if (!largest) throw new Error('the country has no outline');
  const middle = meanX(largest);
  const main = frameOf(largest);
  const points = cities.map(({ lat, lng }) => ({ x: lng + Math.round((middle - lng) / 360) * 360, y: lat }));
  const reach = NEAR_PART * Math.hypot(main[2] - main[0], main[3] - main[1]);
  const whole = outlines
    .map((outline) => frameOf(turned(outline, middle)))
    .filter((part) => {
      const isNear =
        part[2] > main[0] - reach &&
        part[0] < main[2] + reach &&
        part[3] > main[1] - reach &&
        part[1] < main[3] + reach;
      const isSmallEnough = part[2] - part[0] < WIDEST_PART_DEGREES;
      return (isNear && isSmallEnough) || points.filter((point) => holds(part, point)).length * 10 >= points.length;
    })
    .reduce(joined, main);
  const inside = points.filter((point) => holds(whole, point, EDGE_ROOM));
  const spots = inside.length > 0 ? frameOf(inside) : main;
  const room = Math.max(MIN_ROOM_DEGREES, ROOM_SHARE * Math.hypot(whole[2] - whole[0], whole[3] - whole[1]));
  const [left, right] = atLeast(
    Math.max(whole[0], spots[0] - room),
    Math.min(whole[2], spots[2] + room),
    LEAST_DEGREES,
  );
  const [bottom, top] = atLeast(
    Math.max(whole[1], spots[1] - room),
    Math.min(whole[3], spots[3] + room),
    LEAST_DEGREES,
  );
  return [left, bottom, right, top];
}

/** Every view that a page may show of a shape: the box, and the band in each width. */
function viewsOf(shape: Pick<MapShape, 'country' | 'cities'>, hasBand: boolean): MapView[] {
  const views = [boxView(shape, BOX_SIZE)];
  if (!hasBand) return views;
  const aspect = aspectOf(shape.cities);
  views.push({ ...bandView(shape, besideSize(aspect)), height: OPEN_BAND_HEIGHT });
  for (let width = NARROWEST_BAND; width <= STACKED_BELOW; width += 16)
    views.push(bandView(shape, stackedSize(aspect, width)));
  return views;
}

const seen = ({ width, height, scale, x, y }: MapView): Frame => [
  -x / scale,
  -y / scale,
  (width - x) / scale,
  (height - y) / scale,
];

const rounded = (frame: Frame): Frame => frame.map(Math.round) as unknown as Frame;

export interface CountryMap {
  readonly shape: MapShape;
  readonly hasBand: boolean;
}

/**
 * The map of one country: `polygons` is its own outline in degrees, which sets the crop and is not drawn, and `land` is
 * the coast of the whole world.
 */
export function countryMap(
  polygons: readonly Ring[][],
  land: readonly Ring[],
  cities: readonly CityPoint[],
): CountryMap {
  const hasBand = cities.length >= MIN_BAND_CITIES;
  const degrees = countryFrame(polygons, cities);
  const lng = (degrees[0] + degrees[2]) / 2;
  const lat = (degrees[1] + degrees[3]) / 2;
  const across = Math.cos((lat * Math.PI) / 180);
  const framesAt = (unit: number): Pick<MapShape, 'country' | 'cities'> => {
    const at = (x: number, y: number): Spot => onShape({ lng, lat, across, unit }, { lng: x, lat: y });
    const country = frameOf([at(degrees[0], degrees[1]), at(degrees[2], degrees[3])]);
    const inside = cities
      .map((city) => at(city.lng, city.lat))
      .filter((spot) => holds(country, spot, EDGE_ROOM * unit));
    return { country, cities: hasBand ? frameOf(inside) : country };
  };
  // The scale of the largest view, in pixels for a degree, says how fine the shape must be.
  const finest = Math.max(...viewsOf(framesAt(1), hasBand).map(({ scale }) => scale));
  const unit = Math.round(finest * UNITS_PER_PIXEL * 100) / 100;
  const frames = framesAt(unit);
  const [left, top, right, bottom] = viewsOf(frames, hasBand).map(seen).reduce(joined);
  const window: Frame = [left - WINDOW_ROOM, top - WINDOW_ROOM, right + WINDOW_ROOM, bottom + WINDOW_ROOM];
  const rings = [-360, 0, 360].flatMap((turn) =>
    land.map((ring) =>
      clip(
        ring.map(({ x, y }) => ({ x: (x + turn - lng) * across * unit, y: (lat - y) * unit })),
        window,
      ),
    ),
  );
  const drawn = rings
    .filter((ring) => ring.length > 2)
    .map((ring) => simplify(ring, TOLERANCE))
    .filter((ring) => ring.length > 2 && areaOf(ring) > SMALLEST_ISLAND);
  return {
    hasBand,
    shape: {
      lng: Math.round(lng * 10_000) / 10_000,
      lat: Math.round(lat * 10_000) / 10_000,
      across: Math.round(across * 100_000) / 100_000,
      unit,
      country: rounded(frames.country),
      cities: rounded(frames.cities),
      land: pathOf(drawn),
    },
  };
}
