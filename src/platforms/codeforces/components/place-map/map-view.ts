/** Left, top, right and bottom. */
export type Frame = readonly [number, number, number, number];
export interface Spot {
  readonly x: number;
  readonly y: number;
}
export interface MapSize {
  readonly width: number;
  readonly height: number;
}

/**
 * The file of one country in `public/maps/`, which `tools/maps/build.ts` writes. Its lengths are in units of the file,
 * about half a pixel each, from the point `lng`, `lat`.
 */
export interface MapShape {
  readonly lng: number;
  readonly lat: number;
  /** How much shorter a degree of longitude is than a degree of latitude here. */
  readonly across: number;
  /** Units in a degree of latitude. */
  readonly unit: number;
  /** The country without its far parts. It sets the crop only: no border is ever drawn. */
  readonly country: Frame;
  /** The cities of the country, for the map of all of them. */
  readonly cities: Frame;
  /** The land of the window as path data. */
  readonly land: string;
}

/** Which part of a shape a map shows: a point of the shape times `scale`, plus `x` and `y`, is a pixel. */
export interface MapView extends MapSize {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

export const BAND_HEIGHT = 312;
/** The rows of the list in a band, and after "Show all": half a row says that there are more. */
export const CLOSED_ROWS = 8;
export const OPEN_ROWS = 16.5;
const ROW_HEIGHT = 28;
/** The coast goes on this far down under the cities, for a band with the whole list. */
export const OPEN_BAND_HEIGHT = BAND_HEIGHT + (OPEN_ROWS - CLOSED_ROWS) * ROW_HEIGHT;
export const BOX_SIZE: MapSize = { width: 336, height: 216 };
/** A band narrower than this has the map over the list, and `skin/kit/place-map.css` says the same. */
export const STACKED_BELOW = 640;
export const NARROWEST_BAND = 288;
/** Room for the labels of the cities at the edge. */
const BAND_ROOM: MapSize = { width: 72, height: 56 };
const BOX_ROOM: MapSize = { width: 44, height: 32 };

const clamp = (value: number, low: number, high: number): number => Math.round(Math.max(low, Math.min(high, value)));

export const aspectOf = ([left, top, right, bottom]: Frame): number => (right - left) / (bottom - top);

/** The size of the map in a band beside the list: at the aspect of the country, so no side of it is empty. */
export function besideSize(aspect: number): MapSize {
  const width = clamp((BAND_HEIGHT - BAND_ROOM.height) * aspect + BAND_ROOM.width, 336, 480);
  return { width, height: BAND_HEIGHT };
}

/** The size of the map over the list, in a band of `width`. */
export function stackedSize(aspect: number, width: number): MapSize {
  return { width, height: clamp((width - BAND_ROOM.width) / aspect + BAND_ROOM.height, 176, BAND_HEIGHT) };
}

function fitted([left, top, right, bottom]: Frame, { width, height }: MapSize, room: MapSize): MapView {
  const scale = Math.min((width - room.width) / (right - left), (height - room.height) / (bottom - top));
  return {
    width,
    height,
    scale,
    x: width / 2 - ((left + right) / 2) * scale,
    y: height / 2 - ((top + bottom) / 2) * scale,
  };
}

/** The view of all cities, for a band. */
export const bandView = (shape: Pick<MapShape, 'cities'>, size: MapSize): MapView =>
  fitted(shape.cities, size, BAND_ROOM);
/** The view of the country, for the box with one city. */
export const boxView = (shape: Pick<MapShape, 'country'>, size: MapSize): MapView =>
  fitted(shape.country, size, BOX_ROOM);

/** A place on the earth in the units of a shape, on the side of the date line where the country is. */
export function onShape(
  shape: Pick<MapShape, 'lng' | 'lat' | 'across' | 'unit'>,
  { lat, lng }: { readonly lat: number; readonly lng: number },
): Spot {
  const turn = Math.round((shape.lng - lng) / 360) * 360;
  return { x: (lng + turn - shape.lng) * shape.across * shape.unit, y: (shape.lat - lat) * shape.unit };
}

export const inView = ({ scale, x, y }: MapView, spot: Spot): Spot => ({
  x: spot.x * scale + x,
  y: spot.y * scale + y,
});

const SIDES = [
  ['north-west', 'north', 'north-east'],
  ['west', 'middle', 'east'],
  ['south-west', 'south', 'south-east'],
] as const;
/** In a country smaller than this many degrees a part of it says nothing. */
const SMALLEST_WITH_PARTS = 1.5;

/** "north", "south-east" or "middle": the part of the country where a place is; null in a very small country. */
export function partOfCountry(shape: MapShape, place: { readonly lat: number; readonly lng: number }): string | null {
  const [left, top, right, bottom] = shape.country;
  if (Math.hypot(right - left, bottom - top) < SMALLEST_WITH_PARTS * shape.unit) return null;
  const { x, y } = onShape(shape, place);
  const third = (value: number, from: number, to: number): number =>
    Math.max(0, Math.min(2, Math.floor((3 * (value - from)) / (to - from))));
  return SIDES[third(y, top, bottom)]?.[third(x, left, right)] ?? null;
}

/** The outlines in the path data of a shape: closed, with relative steps after the first point. */
export function outlinesOf(land: string): Spot[][] {
  return land
    .split('M')
    .slice(1)
    .map((outline) => {
      const numbers = (outline.match(/-?\d+/gu) ?? []).map(Number);
      const points: Spot[] = [];
      let x = 0;
      let y = 0;
      for (let at = 0; at + 1 < numbers.length; at += 2) {
        x += numbers[at] ?? 0;
        y += numbers[at + 1] ?? 0;
        points.push({ x, y });
      }
      return points;
    });
}

/** Whether a point of the shape is land. A lake is an outline inside another one. */
export function isLand(outlines: readonly (readonly Spot[])[], { x, y }: Spot): boolean {
  let inside = false;
  for (const outline of outlines) {
    let before = outline.at(-1);
    for (const point of outline) {
      if (before && point.y > y !== before.y > y) {
        const cut = point.x + ((y - point.y) * (before.x - point.x)) / (before.y - point.y);
        if (x < cut) inside = !inside;
      }
      before = point;
    }
  }
  return inside;
}
