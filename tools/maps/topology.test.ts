import { outlinesOf } from '../../src/platforms/codeforces/components/place-map/map-view';
import { countryMap, MIN_BAND_CITIES } from './country-map';
import { clip, frameOf, pathOf, polygonReader, type Ring, simplify } from './topology';

const square = (left: number, bottom: number, size: number): Ring => [
  { x: left, y: bottom },
  { x: left + size, y: bottom },
  { x: left + size, y: bottom + size },
  { x: left, y: bottom + size },
];

describe('topology', () => {
  it('joins the arcs of a ring, and reads an arc with a negative index backwards', () => {
    const read = polygonReader({
      transform: { scale: [0.5, 0.5], translate: [10, 20] },
      arcs: [
        [
          [0, 0],
          [4, 0],
          [0, 4],
        ],
        [
          [0, 0],
          [0, 4],
          [4, 0],
        ],
      ],
    });
    const [polygon] = read({ type: 'Polygon', arcs: [[0, -2]] });
    const corners = new Set(polygon?.[0]?.map(({ x, y }) => `${String(x)} ${String(y)}`));
    expect(corners).toEqual(new Set(['10 20', '12 20', '12 22', '10 22']));
  });

  it('cuts a ring at the window', () => {
    expect(frameOf(clip(square(0, 0, 10), [5, -5, 20, 5]))).toEqual([5, 0, 10, 5]);
    expect(clip(square(0, 0, 10), [20, 20, 30, 30])).toHaveLength(0);
  });

  it('drops the points that change the outline by less than the tolerance', () => {
    const ring: Ring = [
      { x: 0, y: 0 },
      { x: 50, y: 0.4 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(simplify(ring, 1)).toHaveLength(4);
    expect(simplify(ring, 0.1)).toHaveLength(5);
  });

  it('writes path data that the page reads back', () => {
    const rings = [square(-30, 4, 20), square(100, -7, 9)];
    expect(outlinesOf(pathOf(rings))).toEqual(rings);
  });
});

describe('countryMap', () => {
  const cities = (count: number): { name: string; lat: number; lng: number }[] =>
    Array.from({ length: count }, (_, at) => ({ name: `City ${String(at)}`, lat: 2 + (at % 5), lng: 2 + at / 4 }));

  it('makes a band only for a country with enough cities', () => {
    const land = [square(0, 0, 10)];
    expect(countryMap([[square(0, 0, 10)]], land, cities(MIN_BAND_CITIES)).hasBand).toBe(true);
    expect(countryMap([[square(0, 0, 10)]], land, cities(MIN_BAND_CITIES - 1)).hasBand).toBe(false);
  });

  it('leaves a far part without cities out of the crop', () => {
    const near = countryMap([[square(0, 0, 10)]], [square(0, 0, 10)], cities(10)).shape;
    const both = [square(0, 0, 10), square(80, 40, 2)];
    expect(
      countryMap(
        both.map((ring) => [ring]),
        both,
        cities(10),
      ).shape.country,
    ).toEqual(near.country);
  });
});
