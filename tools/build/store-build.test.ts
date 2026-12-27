import { STORE_SHARE_LOGO_FILES } from './share-logos';
import {
  keepOnlyFreeLogos,
  keepOnlyStoreShareLogos,
  leaveOutFullBuildEntrypoints,
  type PublicFile,
} from './store-build';

describe('leaveOutFullBuildEntrypoints', () => {
  it('takes the card of the VS Code submissions out and keeps every other entrypoint', () => {
    const found = [{ name: 'background' }, { name: 'editor-request-card' }, { name: 'note-editor' }];
    leaveOutFullBuildEntrypoints(found);
    expect(found.map(({ name }) => name)).toEqual(['background', 'note-editor']);
  });

  it('stops the store build when the entrypoint was renamed, instead of shipping it', () => {
    expect(() => {
      leaveOutFullBuildEntrypoints([{ name: 'background' }, { name: 'renamed-card' }]);
    }).toThrow('not every one of editor-request-card was found');
  });
});

describe('keepOnlyFreeLogos', () => {
  it('drops logos without a free license, clears them from the data and keeps every other file', () => {
    const sources: Record<string, string> = {
      '/p/attr.json': JSON.stringify([
        { file: 'a.webp', license: 'CC0' },
        { file: 'b.webp', license: null },
      ]),
      '/p/inst.json': JSON.stringify({
        version: 1,
        institutions: [{ logo: 'a.webp' }, { logo: 'b.webp' }, { logo: null }],
      }),
    };
    const files: PublicFile[] = [
      { relativeDest: 'institutions/logo-attribution.json', absoluteSrc: '/p/attr.json' },
      { relativeDest: 'institutions/institutions.json', absoluteSrc: '/p/inst.json' },
      { relativeDest: 'institutions/logos/a.webp', absoluteSrc: '/p/a.webp' },
      { relativeDest: 'institutions/logos/b.webp', absoluteSrc: '/p/b.webp' },
      { relativeDest: 'flags/IN.svg', absoluteSrc: '/p/IN.svg' },
    ];
    keepOnlyFreeLogos(files, (path) => sources[path] ?? '');

    expect(files.map((file) => file.relativeDest)).toEqual([
      'institutions/logo-attribution.json',
      'institutions/institutions.json',
      'institutions/logos/a.webp',
      'flags/IN.svg',
    ]);
    const contents = (dest: string): unknown => {
      const file = files.find((candidate) => candidate.relativeDest === dest);
      return file && 'contents' in file ? JSON.parse(file.contents) : null;
    };
    expect(contents('institutions/logo-attribution.json')).toEqual([{ file: 'a.webp', license: 'CC0' }]);
    expect(contents('institutions/institutions.json')).toEqual({
      version: 1,
      institutions: [{ logo: 'a.webp' }, { logo: null }, { logo: null }],
    });
  });

  it('refuses to build when the logo license data is missing, instead of shipping every logo', () => {
    const files: PublicFile[] = [{ relativeDest: 'institutions/logos/b.webp', absoluteSrc: '/p/b.webp' }];
    expect(() => {
      keepOnlyFreeLogos(files, () => '');
    }).toThrow(/logo licenses cannot be checked/);
  });
});

describe('keepOnlyStoreShareLogos', () => {
  const files = (...names: string[]): PublicFile[] => names.map((relativeDest) => ({ relativeDest, contents: '' }));
  const allowed = [...STORE_SHARE_LOGO_FILES];

  it('ships no logo that only the GitHub package shows', () => {
    const all = files('fonts/a.woff2', 'share-logos/instagram.svg', ...allowed, 'share-logos/x-dark.svg');
    keepOnlyStoreShareLogos(all);
    expect(all.map(({ relativeDest }) => relativeDest)).toEqual(['fonts/a.woff2', ...allowed]);
  });

  it.each(allowed)('stops the build when %s is missing', (missing) => {
    expect(() => {
      keepOnlyStoreShareLogos(files(...allowed.filter((name) => name !== missing)));
    }).toThrow('missing');
  });
});
