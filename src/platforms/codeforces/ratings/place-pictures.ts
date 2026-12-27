import { expectPicture } from '@/platforms/codeforces/pictures/draw-picture';

import { countryCode } from './countries';
import { startEarlySwitch } from './early-switch';
import { extensionUrl } from './institution-data';
import { cityPictureKey, type PlacePicture, type PlacePictureFile, type PlacePictureIndex } from './place-picture-data';

/** The pictures this build ships, which `tools/build/place-pictures.ts` reads from `public/places/places.json`. */
declare const OC_PLACE_PICTURES: PlacePictureIndex;

/** On `<html>` while the setting "Place pictures" is off. The kit then draws no picture, so the browser loads none. */
const OFF_ATTRIBUTE = 'data-oc-place-pictures-off';

export interface PlacePictureChoice {
  readonly key: string;
  readonly landmark: string;
  /** Stands at the right of the text instead of under it. */
  readonly isSide: boolean;
}

/** The picture of a country, or of a city in it; null for a place without one in this build. */
export function placePicture(country: string, city: string | null): PlacePictureChoice | null {
  const code = countryCode(country);
  if (!code) return null;
  const { landmarks, otherNames, side } = OC_PLACE_PICTURES;
  const asked = city === null ? code.toLowerCase() : cityPictureKey(code, city);
  const key = otherNames[asked] ?? asked;
  const landmark = landmarks[key];
  return landmark === undefined ? null : { key, landmark, isSide: side.includes(key) };
}

/** The file of a picture in the pack `places` (`pictures/draw-picture.ts` knows where the pack is). */
export const placePictureFile = (key: string): string => `${key}.avif`;

/**
 * Reads the credits of every picture, for the credits sheet only. They are always in the package, also when the
 * pictures are not.
 */
export async function loadPlacePictureCredits(): Promise<readonly PlacePicture[]> {
  const response = await fetch(extensionUrl('/places/places.json'));
  return ((await response.json()) as PlacePictureFile).pictures;
}

function pictureOfPath(path: string): PlacePictureChoice | null {
  if (!path.startsWith('/ratings/country/')) return null;
  try {
    const [, , , country = '', , city = null] = path.split('/').map((part) => decodeURIComponent(part));
    return placePicture(country, city);
  } catch {
    // An address that is no valid text names no place.
    return null;
  }
}

/** Applies the saved switch before the first paint and follows changes from every tab. */
export const startPlacePicturesController = (): void => {
  startEarlySwitch('placePictures', OFF_ATTRIBUTE);
  if (!import.meta.env.OC_PICTURES_APART || document.documentElement.hasAttribute(OFF_ATTRIBUTE)) return;
  const picture = pictureOfPath(location.pathname);
  if (picture) expectPicture('places', placePictureFile(picture.key));
};
