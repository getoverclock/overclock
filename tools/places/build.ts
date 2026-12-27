/**
 * Cuts the chosen pictures of countries and cities to `public/places/` and writes their data file and credits page.
 *
 *   pnpm exec tsx tools/places/build.ts <folder with chosen.json and samples2/> [--credits-only]
 *
 * Only the first choice of a place is cut. The files of the folder that the list no longer names are removed. It needs
 * `ffmpeg` and `avifenc`. `cuts.json` holds what a person decided by looking: `at` is how far down in the crop box of
 * `chosen.json` the wide cut lies, from 0 (top) to 1 (bottom), 0.5 when it is not named; `side` lists the pictures
 * without a good wide cut; `sharp` lists the countries most people open, cut from `large/<key>.jpg` of the folder at
 * the full size of a screen with 2 px per CSS px.
 */
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';

import { format, resolveConfig } from 'prettier';

import {
  cityPictureKey,
  type PlacePicture,
  type PlacePictureFile,
} from '../../src/platforms/codeforces/ratings/place-picture-data';
import { PLACES_FILE } from '../build/place-pictures';
import { placeCreditsPage } from './credits-page';
import cuts from './cuts.json';

const run = promisify(execFile);

/** Width over height of the wide cut, and its largest width in px. */
const WIDE = { ratio: 4.5, width: 1200, sharpWidth: 1600 };
/** The cut at the right of the text, for a screen with 2 px per CSS px. */
const SIDE = { width: 672, height: 240 };
/** The quality of `avifenc`, 0 to 100. */
const QUALITY = 46;
const SHARP_QUALITY = 58;
const AT_ONCE = 4;

const ROOT = join(import.meta.dirname, '..', '..');
const PLACES_DIR = join(ROOT, 'public', 'places');
const CREDITS_PAGE = join(ROOT, 'docs', 'place-pictures.md');

/** Names a list of Codeforces may have for a city of ours. Without them the city would show the mark. */
const OTHER_NAMES: Readonly<Record<string, readonly string[]>> = {
  'bd-chittagong': ['Chattogram'],
  'bd-comilla': ['Cumilla'],
  'bd-rangpur-city': ['Rangpur'],
  'cn-xi-an': ['Xian'],
  'eg-al-mansurah': ['Mansoura', 'El Mansoura', 'Mansura'],
  'in-bengaluru': ['Bangalore'],
  'in-gurugram': ['Gurgaon'],
  'in-kolkata': ['Calcutta'],
  'in-mumbai': ['Bombay'],
  'in-prayagraj': ['Allahabad'],
  'in-vadodara': ['Baroda'],
  'in-visakhapatnam': ['Vishakhapatnam'],
  'ru-st-petersburg': ['Saint Petersburg', 'Saint-Petersburg'],
  'us-new-york': ['New York City'],
  'vn-hanoi': ['Ha Noi'],
  'vn-ho-chi-minh-city': ['Ho Chi Minh'],
};

interface Crop {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface ChosenPlace {
  readonly place: string;
  readonly cc: string;
  readonly city: string | null;
  readonly picture: {
    readonly file: string;
    /** The name of the original on Commons. */
    readonly title: string;
    readonly crop: Crop & { readonly of: readonly [width: number, height: number] };
    readonly landmark: string;
    readonly author: string;
    readonly licence: string;
    readonly licenceUrl: string;
    readonly source: string;
    readonly changes: string;
    readonly builds: 'both' | 'full';
  } | null;
}

const [folder, option] = process.argv.slice(2);
if (!folder) throw new Error('Name the folder that holds chosen.json');
const originals = new Map(
  (JSON.parse(readFileSync(join(folder, 'samples2', 'credits.json'), 'utf8')) as { title: string; file: string }[]).map(
    ({ title, file }) => [title, join(folder, 'samples2', file)],
  ),
);
const depth = new Map(Object.entries(cuts.at));
const side = new Set(cuts.side);
const sharp = new Set(cuts.sharp);
const work: (() => Promise<void>)[] = [];
const temporary = mkdtempSync(join(tmpdir(), 'oc-places-'));
process.on('exit', () => {
  rmSync(temporary, { recursive: true, force: true });
});

/** The box of the wide cut: the whole width of the original, at the height that `cuts.json` names. */
function wideCrop(key: string, crop: Crop, [width, height]: readonly [number, number]): Crop {
  const cut = Math.min(height, Math.floor(width / WIDE.ratio));
  const lowest = height - cut;
  const from = Math.min(lowest, crop.y);
  const to = Math.max(from, Math.min(lowest, crop.y + crop.height - cut));
  return { x: 0, y: Math.round(from + (to - from) * (depth.get(key) ?? 0.5)), width, height: cut };
}

/** The crop box, which `chosen.json` gives in px of a small copy, as shares of the picture, so a larger copy gets the same cut. */
const boxIn = ({ x, y, width: w, height: h }: Crop, [width, height]: readonly [number, number]): string =>
  [`iw*${String(w / width)}`, `ih*${String(h / height)}`, `iw*${String(x / width)}`, `ih*${String(y / height)}`].join(
    ':',
  );

async function cutPicture(original: string, box: string, size: string, key: string): Promise<void> {
  const whole = join(temporary, `${key}.png`);
  await run('ffmpeg', ['-v', 'error', '-y', '-i', original, '-vf', `crop=${box},scale=${size}:flags=lanczos`, whole]);
  const target = join(PLACES_DIR, `${key}.avif`);
  await run('avifenc', [
    '-q',
    String(sharp.has(key) ? SHARP_QUALITY : QUALITY),
    '-s',
    '3',
    '-y',
    '420',
    '-j',
    '2',
    '--ignore-exif',
    whole,
    target,
  ]);
}
const { places } = JSON.parse(readFileSync(join(folder, 'chosen.json'), 'utf8')) as { places: ChosenPlace[] };

mkdirSync(PLACES_DIR, { recursive: true });
const pictures = places.flatMap(({ place, cc, city, picture }): PlacePicture[] => {
  if (!picture) return [];
  const key = city === null ? cc.toLowerCase() : cityPictureKey(cc, city);
  if (basename(picture.file) !== `${key}.webp`)
    throw new Error(`${place}: the picture is ${picture.file}, and the page would ask for ${key}.webp`);
  const original = sharp.has(key) ? join(folder, 'large', `${key}.jpg`) : originals.get(picture.title);
  if (original === undefined) throw new Error(`${place}: samples2 has no ${picture.title}`);
  const { of } = picture.crop;
  const isSide = side.delete(key);
  work.push(() =>
    isSide
      ? cutPicture(original, boxIn(picture.crop, of), `${String(SIDE.width)}:${String(SIDE.height)}`, key)
      : cutPicture(
          original,
          boxIn(wideCrop(key, picture.crop, of), of),
          `'min(${String(sharp.has(key) ? WIDE.sharpWidth : WIDE.width)},iw)':-2`,
          key,
        ),
  );
  const { landmark, author, licence, licenceUrl, source, changes, builds } = picture;
  const otherNames = OTHER_NAMES[key];
  return [
    {
      key,
      place,
      landmark,
      author,
      licence,
      licenceUrl,
      source,
      changes,
      builds,
      ...(isSide && { side: true as const }),
      ...(otherNames && { otherNames }),
    },
  ];
});
pictures.sort((a, b) => (a.key < b.key ? -1 : 1));

const known = new Set(pictures.map(({ key }) => key));
for (const key of Object.keys(OTHER_NAMES))
  if (!known.has(key)) throw new Error(`OTHER_NAMES has ${key}, which has no picture`);
for (const key of [...depth.keys(), ...side, ...sharp])
  if (!known.has(key) || side.has(key)) throw new Error(`cuts.json has ${key}, which has no picture`);

if (option !== '--credits-only') {
  for (const file of readdirSync(PLACES_DIR))
    if (file !== basename(PLACES_FILE) && !(file.endsWith('.avif') && known.has(file.slice(0, -5))))
      rmSync(join(PLACES_DIR, file));
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let next = work.pop(); next; next = work.pop()) await next();
    }),
  );
}

const write = async (path: string, text: string): Promise<void> => {
  writeFileSync(path, await format(text, { ...(await resolveConfig(path)), filepath: path }));
};
await write(join(ROOT, 'public', PLACES_FILE), JSON.stringify({ pictures } satisfies PlacePictureFile));
await write(CREDITS_PAGE, placeCreditsPage(pictures));
console.log(`${String(pictures.length)} pictures, ${String(places.length - pictures.length)} places without one`);
