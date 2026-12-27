import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { flaggedCountryCodes } from '../../src/platforms/codeforces/ratings/countries';
import { cityPictureKey } from '../../src/platforms/codeforces/ratings/place-picture-data';
import { placeCreditsPage } from '../places/credits-page';
import { keepOnlyStorePictures, leavesOutFullPictures, placePictureIndex, readPlacePictures } from './place-pictures';
import type { PublicFile } from './store-build';

const ROOT = join(import.meta.dirname, '..', '..');
const pictures = readPlacePictures();
const fullOnly = pictures.filter(({ builds }) => builds === 'full');

describe('the place pictures that ship', () => {
  it('has a complete credit for every file, and a file for every credit', () => {
    const files = readdirSync(join(ROOT, 'public', 'places')).filter((file) => file !== 'places.json');
    expect(files.sort()).toEqual(pictures.map(({ key }) => `${key}.avif`).sort());
    for (const { key, landmark, author, licence, licenceUrl, source, changes } of pictures) {
      expect([key, landmark.trim(), author.trim(), changes]).not.toContain('');
      expect(licence).toMatch(/^(?:CC0|Public domain|CC BY(?:-SA)? \d\.\d(?: [a-z]{2})?)$/);
      // The page of the file says why a picture is in the public domain.
      if (licence === 'Public domain') expect(licenceUrl).toMatch(/^https:/);
      else expect(licenceUrl).toMatch(/^https:\/\/creativecommons\.org\//);
      expect(source).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
  });

  it('names each file as the page of its place asks for it', () => {
    const codes = new Set(flaggedCountryCodes().map((code) => code.toLowerCase()));
    for (const { key, place } of pictures) {
      const [city = '', country] = place.split(', ');
      const code = key.slice(0, 2);
      expect(codes).toContain(code);
      expect(key).toBe(country === undefined ? code : cityPictureKey(code, city));
    }
  });

  it('has the same credits in the repository as in the package', () => {
    const page = readFileSync(join(ROOT, 'docs', 'place-pictures.md'), 'utf8');
    const lines = (text: string) => text.split('\n').filter((line) => line.startsWith('- **'));
    expect(lines(page)).toHaveLength(pictures.length);
    const sources = (text: string) => lines(text).map((line) => /https:\/\/commons[^)]+/u.exec(line)?.[0]);
    expect(sources(page)).toEqual(sources(placeCreditsPage(pictures)));
  });
});

describe('the pictures of the store build', () => {
  it('leaves the 16 pictures of the full build out of the files, the credits and the script', () => {
    expect(fullOnly).toHaveLength(16);
    const list = JSON.stringify({ pictures });
    const files: PublicFile[] = [
      { relativeDest: 'flags/IN.svg', absoluteSrc: '/p/IN.svg' },
      { relativeDest: 'places/places.json', absoluteSrc: '/p/places.json' },
      ...pictures.map(({ key }) => ({ relativeDest: `places/${key}.avif`, absoluteSrc: `/p/${key}.avif` })),
    ];
    keepOnlyStorePictures(files, () => list);
    const names = files.map(({ relativeDest }) => relativeDest);
    expect(names).toContain('flags/IN.svg');
    expect(names).toContain('places/in.avif');
    expect(names).toHaveLength(pictures.length - 16 + 2);
    const credits = files.find(({ relativeDest }) => relativeDest === 'places/places.json');
    const text = credits && 'contents' in credits ? credits.contents : '';
    const { landmarks, otherNames } = placePictureIndex(pictures, true);
    for (const { key } of fullOnly) {
      expect(names).not.toContain(`places/${key}.avif`);
      expect(text).not.toContain(`"key":"${key}"`);
      expect(landmarks).not.toHaveProperty(key);
      expect(Object.values(otherNames)).not.toContain(key);
    }
  });

  it('refuses to build when the list is missing, instead of shipping every picture', () => {
    expect(() => {
      keepOnlyStorePictures([{ relativeDest: 'places/it.avif', absoluteSrc: '/p/it.avif' }], () => '');
    }).toThrow(/places\.json is missing/);
  });

  it.each([
    [{ OC_STORE: '1' }, true],
    [{ OC_LAB: '1', OC_LAB_STORE_PICTURES: '1' }, true],
    [{ OC_LAB_STORE_PICTURES: '1' }, false],
    [{}, false],
  ])('knows the build from %o', (env, leftOut) => {
    expect(leavesOutFullPictures(env)).toBe(leftOut);
  });
});
