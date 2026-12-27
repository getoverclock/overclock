/** One photo of a country or a city with its credit, as `public/places/places.json` lists it. */
export interface PlacePicture {
  /** The name of the file under `public/places/`, without `.avif`:"in" for India, "in-new-delhi" for a city. */
  readonly key: string;
  /** The place in words: "India", or "New Delhi, India". */
  readonly place: string;
  readonly landmark: string;
  readonly author: string;
  readonly licence: string;
  readonly licenceUrl: string;
  /** The page of the file on Wikimedia Commons. */
  readonly source: string;
  readonly changes: string;
  /** `full`: the store build leaves the picture out. */
  readonly builds: 'both' | 'full';
  /** The photo has no good cut for the whole width of the head, so it stands at the right of the text. */
  readonly side?: true;
  /** Other names Codeforces may list the city under. */
  readonly otherNames?: readonly string[];
}

export interface PlacePictureFile {
  readonly pictures: readonly PlacePicture[];
}

/** What a page must know before its first paint: which places have a picture, and what each shows. */
export interface PlacePictureIndex {
  /** The landmark by key. */
  readonly landmarks: Readonly<Record<string, string>>;
  /** The keys of the pictures that stand at the right of the text. */
  readonly side: readonly string[];
  /** The key of the picture by the key another name of the city gives. */
  readonly otherNames: Readonly<Record<string, string>>;
}

/** The key of a city. Accents, case and punctuation do not count, because Codeforces and our data differ in them. */
export function cityPictureKey(code: string, city: string): string {
  const name = city
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');
  return `${code.toLowerCase()}-${name}`;
}
