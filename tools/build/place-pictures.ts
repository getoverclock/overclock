import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  cityPictureKey,
  type PlacePicture,
  type PlacePictureFile,
  type PlacePictureIndex,
} from '../../src/platforms/codeforces/ratings/place-picture-data.ts';
import type { PublicFile } from './store-build';

export const PLACES_DIR = 'places/';
/** The one list of the pictures, under `public/`. */
export const PLACES_FILE = `${PLACES_DIR}places.json`;

/**
 * Whether the build ships only the pictures the store build may have. A lab build cannot be a store build, so
 * `OC_LAB_STORE_PICTURES=1` gives it the same pictures.
 */
export function leavesOutFullPictures(env: Readonly<Partial<Record<string, string>>>): boolean {
  return env.OC_STORE === '1' || (env.OC_LAB === '1' && env.OC_LAB_STORE_PICTURES === '1');
}

const shipped = (pictures: readonly PlacePicture[], storeOnly: boolean): readonly PlacePicture[] =>
  storeOnly ? pictures.filter(({ builds }) => builds === 'both') : pictures;

export function readPlacePictures(): readonly PlacePicture[] {
  const path = join(import.meta.dirname, '..', '..', 'public', PLACES_FILE);
  return (JSON.parse(readFileSync(path, 'utf8')) as PlacePictureFile).pictures;
}

/** What the content script holds of the list, so the head has its height with the first paint. */
export function placePictureIndex(pictures: readonly PlacePicture[], storeOnly: boolean): PlacePictureIndex {
  const ships = shipped(pictures, storeOnly);
  return {
    landmarks: Object.fromEntries(ships.map(({ key, landmark }) => [key, landmark])),
    side: ships.filter(({ side }) => side).map(({ key }) => key),
    otherNames: Object.fromEntries(
      ships.flatMap(({ key, otherNames = [] }) =>
        otherNames.map((name) => [cityPictureKey(key.slice(0, 2), name), key] as const),
      ),
    ),
  };
}

/** Leaves the pictures of the full build and their credits out of the files of a store build. */
export function keepOnlyStorePictures(files: PublicFile[], read: (absoluteSrc: string) => string): void {
  const list = files.find(({ relativeDest }) => relativeDest === PLACES_FILE);
  if (!list) throw new Error(`store build: ${PLACES_FILE} is missing, so the pictures cannot be checked`);
  const text = 'contents' in list ? list.contents : read(list.absoluteSrc);
  const pictures = shipped((JSON.parse(text) as PlacePictureFile).pictures, true);
  const names = new Set(pictures.map(({ key }) => `${PLACES_DIR}${key}.avif`));
  const kept = files.filter(({ relativeDest }) => !relativeDest.startsWith(PLACES_DIR) || names.has(relativeDest));
  const contents = JSON.stringify({ pictures } satisfies PlacePictureFile);
  files.splice(0, files.length, ...kept, { relativeDest: PLACES_FILE, contents });
}
