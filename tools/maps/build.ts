/**
 * Writes the maps of the Ratings page: one file with the coast for every country that has an organization with a point,
 * and the table that says which countries have a map. The shapes are Natural Earth, from the npm package `world-atlas`.
 * Run it again after `tools/institutions/build.ts`; a test fails when a country with organizations has no file.
 *
 * pnpm exec tsx tools/maps/build.ts
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { aspectOf } from '../../src/platforms/codeforces/components/place-map/map-view';
import type { InstitutionDataset } from '../../src/platforms/codeforces/ratings/institution-data';
import { type CityPoint, countryMap } from './country-map';
import { COUNTRY_NUMBERS } from './country-numbers';
import { frameOf, type Geometry, polygonReader, type Topology } from './topology';

const REPO_DIR = join(import.meta.dirname, '..', '..');
const MAPS_DIR = join(REPO_DIR, 'public', 'maps');
const TABLE_FILE = join(REPO_DIR, 'src/platforms/codeforces/components/place-map/map-countries.ts');
const DATASET_FILE = join(REPO_DIR, 'public', 'institutions', 'institutions.json');
/** No map shows the ice in the south, and its outline runs around the world. */
const SOUTHERNMOST = -60;

interface Atlas extends Topology {
  readonly objects: {
    readonly land: { readonly geometries: readonly Geometry[] };
    readonly countries: { readonly geometries: readonly Geometry[] };
  };
}

const require = createRequire(import.meta.url);
const atlas = JSON.parse(readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8')) as Atlas;
const read = polygonReader(atlas);
const land = atlas.objects.land.geometries
  .flatMap((geometry) => read(geometry).flat())
  .filter((ring) => frameOf(ring)[3] > SOUTHERNMOST);

const { institutions } = JSON.parse(readFileSync(DATASET_FILE, 'utf8')) as InstitutionDataset;
const citiesByCountry = new Map<string, Map<string, CityPoint>>();
for (const { country, city, displayCity, lat, lng } of institutions) {
  const name = displayCity ?? city;
  if (!country || !name || lat === null || lng === null) continue;
  const cities = citiesByCountry.get(country) ?? new Map<string, CityPoint>();
  if (!cities.has(name)) cities.set(name, { name, lat, lng });
  citiesByCountry.set(country, cities);
}

mkdirSync(MAPS_DIR, { recursive: true });
for (const file of readdirSync(MAPS_DIR)) rmSync(join(MAPS_DIR, file));
const license = readFileSync(require.resolve('world-atlas/LICENSE'), 'utf8');
writeFileSync(
  join(MAPS_DIR, 'LICENSE.txt'),
  `The coasts in this folder are cut from Natural Earth (https://www.naturalearthdata.com), which is in the public domain.\nThey come through the npm package world-atlas:\n\n${license}`,
);
const aspects: [string, number][] = [];
let bytes = 0;
let compressed = 0;
for (const [code, cities] of [...citiesByCountry].sort(([a], [b]) => a.localeCompare(b))) {
  const number = COUNTRY_NUMBERS.get(code);
  const own = atlas.objects.countries.geometries.find(({ id }) => id === number);
  if (!number || !own) throw new Error(`Natural Earth has no outline for ${code}; add its number`);
  const { shape, hasBand } = countryMap(read(own), land, [...cities.values()]);
  const text = JSON.stringify(shape);
  writeFileSync(join(MAPS_DIR, `${code}.json`), text);
  bytes += text.length;
  compressed += gzipSync(text, { level: 9 }).length;
  if (hasBand) aspects.push([code, Math.round(aspectOf(shape.cities) * 100) / 100]);
}

const codes = [...citiesByCountry.keys()].sort();
const lines = [
  '// Written by tools/maps/build.ts. Do not edit by hand.',
  '',
  '/** The countries with a map file. */',
  `export const MAP_COUNTRIES: ReadonlySet<string> = new Set('${codes.join(' ')}'.split(' '));`,
  '',
  '/** Width by height of the cities of each country that has enough of them for a map of all: its band has that size before its file is read. */',
  'export const BAND_ASPECTS: Readonly<Record<string, number>> = {',
  ...aspects.map(([code, aspect]) => `  ${code}: ${String(aspect)},`),
  '};',
  '',
];
writeFileSync(TABLE_FILE, lines.join('\n'));
console.log(
  `${String(codes.length)} maps, ${(bytes / 1000).toFixed(1)} kB, ${(compressed / 1000).toFixed(1)} kB with gzip`,
);
console.log(`${String(aspects.length)} countries with a band: ${aspects.map(([code]) => code).join(' ')}`);
