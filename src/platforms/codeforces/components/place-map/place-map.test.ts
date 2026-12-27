import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { InstitutionDataset } from '@/platforms/codeforces/ratings/institution-data';

import { BAND_ASPECTS, MAP_COUNTRIES } from './map-countries';
import { BOX_DOTS, foldedCity, type MapCity, type MapDot, mapDots } from './map-dots';
import { OTHER_GAP, OWN_GAP, placeLabels, RING_RADIUS, spaceTo } from './map-labels';
import {
  aspectOf,
  bandView,
  besideSize,
  BOX_SIZE,
  boxView,
  inView,
  isLand,
  type MapShape,
  type MapView,
  onShape,
  outlinesOf,
  partOfCountry,
  STACKED_BELOW,
  stackedSize,
} from './map-view';
import { hasCityBand, hasMap } from './place-map';

const PUBLIC_DIR = join(import.meta.dirname, '../../../../../public');
const read = (file: string): unknown => JSON.parse(readFileSync(join(PUBLIC_DIR, file), 'utf8'));
const shapeOf = (code: string): MapShape => read(`maps/${code}.json`) as MapShape;

/** The cities of each country with a point, with made up people: the data set has none, and the order must vary. */
const citiesByCountry = new Map<string, Map<string, MapCity>>();
for (const { country, city, displayCity, lat, lng } of (read('institutions/institutions.json') as InstitutionDataset)
  .institutions) {
  const name = displayCity ?? city;
  if (!country || !name || lat === null || lng === null) continue;
  const cities = citiesByCountry.get(country) ?? new Map<string, MapCity>();
  const people = 1 + ((name.length * 7919 + cities.size * 104729) % 5000);
  if (!cities.has(name)) cities.set(name, { name, places: [{ lat, lng, people, colleges: 1 }] });
  citiesByCountry.set(country, cities);
}
const citiesOf = (code: string): MapCity[] => [...(citiesByCountry.get(code)?.values() ?? [])];

function faultsOf(dots: readonly MapDot[], view: MapView, most: number, marked: string | null): string[] {
  const labels = placeLabels(dots, view, most, marked);
  const faults = labels.length > most ? ['too many labels'] : [];
  if (marked !== null && dots[0]?.name === marked && !labels.some(({ text }) => text === marked))
    faults.push(`${marked} has no label`);
  for (const [at, { box, dot, text, line }] of labels.entries()) {
    if (box[0] < 0 || box[1] < 0 || box[2] > view.width || box[3] > view.height) faults.push(`${text} is cut`);
    if (!line && spaceTo(box, dot) < (text === marked ? RING_RADIUS : dot.radius + OWN_GAP * 0.7) - 0.01)
      faults.push(`${text} is too near its dot`);
    for (const [spot] of labels.flatMap((other) => (other.line && other.text !== text ? [other.line.slice(1)] : [])))
      if (spot && spaceTo(box, spot) < 2) faults.push(`the line of another city ends at ${text}`);
    for (const other of dots)
      if (other !== dot && spaceTo(box, other) < other.radius + OTHER_GAP) faults.push(`${text} is on ${other.name}`);
    for (const { box: next, text: name } of labels.slice(at + 1))
      if (box[0] < next[2] && box[2] > next[0] && box[1] < next[3] && box[3] > next[1])
        faults.push(`${text} is on ${name}`);
  }
  return faults;
}

describe('the map files', () => {
  it('has a file for every country with an organization that has a point, and no other file', () => {
    const files = readdirSync(join(PUBLIC_DIR, 'maps')).flatMap((file) => /^(.+)\.json$/u.exec(file)?.[1] ?? []);
    expect(files.sort()).toEqual([...citiesByCountry.keys()].sort());
    expect([...MAP_COUNTRIES].sort()).toEqual(files);
  });

  it('gives a band to each country with ten cities or more, at the aspect of its file', () => {
    for (const code of Object.keys(BAND_ASPECTS)) {
      expect(citiesOf(code).length, code).toBeGreaterThanOrEqual(10);
      expect(aspectOf(shapeOf(code).cities), code).toBeCloseTo(BAND_ASPECTS[code] ?? 0, 1);
    }
    expect(hasCityBand('IN')).toBe(true);
    expect(hasCityBand('LK')).toBe(false);
    expect(hasMap('LK')).toBe(true);
    expect(hasMap('AQ')).toBe(false);
  });

  it('puts the capital on land and the sea beside it in the water', () => {
    const india = shapeOf('IN');
    const outlines = outlinesOf(india.land);
    expect(isLand(outlines, onShape(india, { lat: 28.61, lng: 77.21 }))).toBe(true);
    expect(isLand(outlines, onShape(india, { lat: 15, lng: 86 }))).toBe(false);
  });
});

describe('the labels', () => {
  const codes = [...citiesByCountry.keys()];

  it('never touch a dot, another label or the edge in the band of a country, in each width', () => {
    for (const code of Object.keys(BAND_ASPECTS)) {
      const shape = shapeOf(code);
      const aspect = BAND_ASPECTS[code] ?? 1;
      const cities = citiesOf(code);
      for (const [size, most] of [
        [besideSize(aspect), 8],
        [stackedSize(aspect, STACKED_BELOW), 5],
        [stackedSize(aspect, 326), 5],
      ] as const) {
        const view = bandView(shape, size);
        for (const marked of [null, cities[0]?.name ?? null, cities.at(-1)?.name ?? null]) {
          const dots = mapDots(shape, view, cities, marked);
          expect(faultsOf(dots, view, most, marked), `${code} ${String(size.width)} ${String(marked)}`).toEqual([]);
        }
      }
    }
  });

  // One test for each map: India alone is over a thousand maps, too many for the time limit of one test on a slow machine.
  describe.each(['IN', 'CN', 'RU', 'US', 'BD'])('of %s', (code) => {
    const shape = shapeOf(code);
    const aspect = BAND_ASPECTS[code] ?? 1;
    const cities = citiesOf(code);
    const own = cities[0]?.name ?? null;

    it.each([
      { place: 'beside', size: besideSize(aspect), most: 8, marked: null },
      { place: 'beside', size: besideSize(aspect), most: 8, marked: own },
      { place: 'stacked', size: stackedSize(aspect, 326), most: 5, marked: null },
      { place: 'stacked', size: stackedSize(aspect, 326), most: 5, marked: own },
    ])('always name the two largest cities, whichever they are: $place, marked $marked', ({ size, most, marked }) => {
      const view = bandView(shape, size);
      for (const [at, city] of cities.entries()) {
        const next = cities[(at + 1) % cities.length];
        const people = new Map([
          [city.name, 9000],
          [next?.name, 8000],
        ]);
        const ranked = cities.map(({ name, places }) => ({
          name,
          places: places.map((place) => ({ ...place, people: people.get(name) ?? place.people })),
        }));
        const dots = mapDots(shape, view, ranked, marked);
        const largest = [...dots].sort((a, b) => b.people - a.people).slice(0, 2);
        const names = placeLabels(dots, view, most, marked).map(({ text }) => text);
        for (const { name } of largest) expect(names, `${name}, ${String(size.width)} px`).toContain(name);
        expect(faultsOf(dots, view, most, marked), `${city.name} ${String(size.width)}`).toEqual([]);
      }
    });
  });

  it('show each city of each country in its card, free of every dot', () => {
    for (const code of codes) {
      const shape = shapeOf(code);
      const view = boxView(shape, BOX_SIZE);
      const cities = citiesOf(code);
      for (const { name } of cities) {
        const dots = mapDots(shape, view, cities, name, BOX_DOTS);
        if (dots[0]?.name === name) expect(faultsOf(dots, view, 1, name), `${code} ${name}`).toEqual([]);
      }
    }
  });
});

describe('mapDots', () => {
  const shape = shapeOf('US');
  const view = bandView(shape, besideSize(BAND_ASPECTS.US ?? 1));
  const place = (lat: number, lng: number, people: number) => ({ lat, lng, people, colleges: 1 });

  it('draws two cities of one name as two dots', () => {
    const arlington = { name: 'Arlington', places: [place(32.7, -97.1, 50), place(38.9, -77.1, 40)] };
    expect(mapDots(shape, view, [arlington])).toHaveLength(2);
  });

  it('draws no dot for a city without a point or far from the rest', () => {
    const cities = [
      { name: 'Austin', places: [place(30.3, -97.7, 10)] },
      { name: 'Nowhere', places: [] },
      { name: 'Honolulu', places: [place(21.3, -157.8, 5)] },
    ];
    expect(mapDots(shape, view, cities).map(({ name }) => name)).toEqual(['Austin']);
  });

  it('puts a covered city under the larger one, never the marked city', () => {
    const cities = [
      { name: 'New York', places: [place(40.71, -74.0, 5000)] },
      { name: 'Hoboken', places: [place(40.74, -74.03, 10)] },
    ];
    expect(mapDots(shape, view, cities)).toMatchObject([{ name: 'New York', covered: ['Hoboken'] }]);
    expect(mapDots(shape, view, cities, 'Hoboken')[0]).toMatchObject({ name: 'Hoboken' });
  });
});

it('reads one city name in two spellings', () => {
  expect(foldedCity('São Paulo')).toBe(foldedCity('Sao paulo'));
});

it('names the part of the country, and none in a city state', () => {
  expect(partOfCountry(shapeOf('IN'), { lat: 26.14, lng: 91.74 })).toBe('north-east');
  expect(partOfCountry(shapeOf('SG'), { lat: 1.3, lng: 103.8 })).toBeNull();
});

it('shows a place across the date line on the side of its country', () => {
  const russia = shapeOf('RU');
  const anadyr = inView(boxView(russia, BOX_SIZE), onShape(russia, { lat: 64.7, lng: -177.5 }));
  const moscow = inView(boxView(russia, BOX_SIZE), onShape(russia, { lat: 55.8, lng: 37.6 }));
  expect(anadyr.x).toBeGreaterThan(moscow.x);
});
