import { serverFiles } from '../pictures/server-files';
import { leavePacksOut, makePack, packFileNames, packOfCheckout, PICTURE_MODES, pictureModes } from './picture-packs';
import type { PublicFile } from './store-build';

const PLACES = packOfCheckout('places', true);

describe('picture packs', () => {
  it('has every picture in the package in both builds, until the owner switches', () => {
    expect(PICTURE_MODES).toEqual({
      store: { places: 'bundled', logos: 'bundled' },
      full: { places: 'bundled', logos: 'bundled' },
    });
  });

  it('takes the modes of a trial from the environment and refuses a word it does not know', () => {
    expect(pictureModes(true, { OC_PICTURES_PLACES: 'download' })).toEqual({ places: 'download', logos: 'bundled' });
    expect(() => pictureModes(true, { OC_PICTURES_LOGOS: 'off' })).toThrow(/"off" is no mode of the pack logos/);
  });

  it('gives the same bytes for the same files, and changes one part for one changed picture', () => {
    const names = packFileNames('places', true).slice(0, 60);
    const before = makePack('places', names, (name) => Buffer.from(name));
    expect(makePack('places', names, (name) => Buffer.from(name)).facts).toEqual(before.facts);
    const after = makePack('places', names, (name) => Buffer.from(name === names[5] ? 'new' : name));
    expect(after.facts.version).not.toBe(before.facts.version);
    expect([...after.parts.keys()].filter((path) => !before.parts.has(path))).toHaveLength(1);
  });

  it('holds no picture of the full build and no logo without a free license in the packs of the store', () => {
    expect(packFileNames('places', true)).not.toContain('it.avif');
    expect(packFileNames('places', false)).toContain('it.avif');
    expect(packFileNames('logos', true).length).toBeLessThan(packFileNames('logos', false).length);
  });

  it('takes the pictures out of the package and leaves the credits', () => {
    const files: PublicFile[] = [
      ...PLACES.manifest.parts.flatMap((part) =>
        part.files.map(({ name }) => ({ relativeDest: `places/${name}`, absoluteSrc: `/p/${name}` })),
      ),
      { relativeDest: 'places/places.json', contents: '{}' },
      { relativeDest: 'flags/IN.svg', absoluteSrc: '/p/IN.svg' },
    ];
    leavePacksOut(files, { places: PLACES });
    expect(files.map(({ relativeDest }) => relativeDest)).toEqual(['places/places.json', 'flags/IN.svg']);
  });

  it('stops when the package holds a picture that is in no pack', () => {
    const files: PublicFile[] = [{ relativeDest: 'places/new.avif', absoluteSrc: '/p/new.avif' }];
    expect(() => {
      leavePacksOut(files, { places: PLACES });
    }).toThrow(/picture pack places: not the files of the build: new\.avif/);
  });

  it('puts the credit of every picture beside it on the server', () => {
    const files = serverFiles([PLACES]);
    const credits = JSON.parse(files.get(`places/${PLACES.facts.version}/credits.json`)?.toString() ?? '[]') as {
      licence: string;
    }[];
    expect(credits).toHaveLength(PLACES.facts.files);
    expect(credits.every(({ licence }) => licence !== '')).toBe(true);
    expect([...files.keys()].every((path) => /^(?:_headers|places\/.+\.(?:json|bin))$/u.test(path))).toBe(true);
  });

  it('refuses to serve a file that is no picture', () => {
    const fake = makePack('places', ['in.avif'], () => Buffer.from('<svg onload="x()"/>'));
    expect(() => serverFiles([fake])).toThrow('in.avif is no avif picture');
  });
});
