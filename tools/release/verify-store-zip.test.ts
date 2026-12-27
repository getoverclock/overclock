import { ALL_SHARE_LOGO_FILES, SHARE_LOGO_RESOURCES, STORE_SHARE_LOGO_FILES } from '../build/share-logos';
import { readZip } from './read-zip';
import {
  fullZipProblems,
  type ManifestSnapshot,
  newestReleaseTag,
  picturePackProblems,
  type ReleaseFacts,
  releaseFactsOfCheckout,
  storeZipProblems,
  zipSummary,
} from './verify-store-zip';
import { zipForTests } from './zip-for-tests';

const SNAPSHOT: ManifestSnapshot = {
  permissions: ['storage', 'alarms'],
  optional_permissions: ['notifications'],
  host_permissions: ['https://codeforces.com/*'],
  optional_host_permissions: [],
  content_script_matches: { 'main.js': ['https://codeforces.com/*'] },
  content_security_policy: { extension_pages: "script-src 'self'" },
  externally_connectable: null,
  commands: null,
  web_accessible_resources: [{ resources: ['fonts/*'], matches: ['https://codeforces.com/*'] }],
  license_files: ['fonts/LICENSE.txt'],
  max_zip_bytes: 5_000,
};

const FACTS: ReleaseFacts = {
  snapshot: SNAPSHOT,
  packageVersion: '1.0.1',
  tags: ['v1.0.0'],
  freeLogos: new Set(['free.webp']),
  storePictures: new Set(['places/in.avif']),
  pictures: {
    modes: { places: 'bundled', logos: 'bundled' },
    files: { places: ['places/in.avif'], logos: ['institutions/logos/free.webp'] },
    apart: {},
    policy: '<p>No pictures are downloaded.</p>',
  },
  wellKnownHandles: ['tourist'],
  usageServer: 'https://counts.overclock.page',
};

const APART: ReleaseFacts['pictures'] = {
  modes: { places: 'download', logos: 'bundled' },
  files: FACTS.pictures.files,
  apart: { places: { facts: { version: 'abc', files: 1, bytes: 4_900, manifestSha256: 'abc123' } } },
  policy: '<p>From pictures.overclock.page.</p>',
};
const DOWNLOADER = "ask('https://pictures.overclock.page', 'oc-picture-packs', 'https://pictures.invalid/', 'abc123')";

const GOOD_MANIFEST = {
  version: '1.0.1',
  permissions: ['alarms', 'storage'],
  optional_permissions: ['notifications'],
  host_permissions: ['https://codeforces.com/*'],
  content_scripts: [{ matches: ['https://codeforces.com/*'], js: ['main.js'] }],
  content_security_policy: { extension_pages: "script-src 'self'" },
  web_accessible_resources: [{ resources: ['fonts/*'], matches: ['https://codeforces.com/*'] }] as const,
};

/** One change in each manifest entry that is compared whole. */
const CHANGED_ENTRIES: [entry: string, manifest: object][] = [
  ['content_security_policy', { content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'" } }],
  ['content_security_policy', { content_security_policy: undefined }],
  ['externally_connectable', { externally_connectable: { ids: ['*'] } }],
  ['commands', { commands: { open: { description: 'Open' } } }],
  [
    'web_accessible_resources',
    { web_accessible_resources: [{ resources: ['*'], matches: ['https://codeforces.com/*'] }] },
  ],
];

/** Invented files under the names of the logos, so the tests need none of the real ones. */
const logosNamed = (names: ReadonlySet<string>): Record<string, string> =>
  Object.fromEntries([...names].map((name) => [name, 'logo']));

const GOOD_FILES = {
  ...logosNamed(STORE_SHARE_LOGO_FILES),
  'main.js':
    'const evaluate = (isFunction) => isFunction(1); // 127.5.3\n[[`tourist`,3408]]\nsend("https://counts.overclock.page")',
  'fonts/LICENSE.txt': 'SIL Open Font License',
  'institutions/logos/free.webp': 'picture',
  'places/in.avif': 'picture',
  'places/places.json': '{"pictures":[{"key":"in"}]}',
};

const problemsOf = (manifest: object = {}, files: Record<string, string> = {}, facts: Partial<ReleaseFacts> = {}) =>
  storeZipProblems(
    zipForTests({ 'manifest.json': JSON.stringify({ ...GOOD_MANIFEST, ...manifest }), ...GOOD_FILES, ...files }),
    { ...FACTS, ...facts },
  );

describe('picturePackProblems', () => {
  const filesOf = (files: Record<string, string>): Map<string, Buffer> =>
    new Map(Object.entries(files).map(([name, text]) => [name, Buffer.from(text)]));
  const { 'places/in.avif': photo, ...withoutPhoto } = GOOD_FILES;

  it('passes a zip without the pack that it downloads, and one with every picture', () => {
    expect(picturePackProblems(filesOf({ ...withoutPhoto, 'main.js': DOWNLOADER }), APART)).toEqual([]);
    expect(picturePackProblems(filesOf(GOOD_FILES), FACTS.pictures)).toEqual([]);
  });

  it('refuses a zip whose pictures are not where the switch says', () => {
    expect(
      picturePackProblems(filesOf({ ...withoutPhoto, 'places/in.avif': photo, 'main.js': DOWNLOADER }), APART),
    ).toEqual([expect.stringContaining('the pack places is "download", but the zip holds 1 of its 1 pictures')]);
    expect(picturePackProblems(filesOf(withoutPhoto), FACTS.pictures)).toEqual([
      expect.stringContaining('the pack places is "bundled", but the zip holds 0 of its 1 pictures'),
    ]);
  });

  it('refuses a zip with all pictures that can still ask the server', () => {
    expect(picturePackProblems(filesOf({ ...GOOD_FILES, 'main.js': DOWNLOADER }), FACTS.pictures)).toEqual([
      expect.stringContaining('holds code that downloads them: pictures.overclock.page'),
    ]);
  });

  it('refuses a build with the hash of other pictures, without the loader, or without its line in the policy', () => {
    const files = filesOf({ ...withoutPhoto, 'main.js': DOWNLOADER.replace('abc123', 'def456') });
    expect(picturePackProblems(files, APART)).toEqual([expect.stringContaining('No script holds the hash')]);
    expect(picturePackProblems(filesOf({ ...withoutPhoto, 'main.js': "'abc123'" }), APART)).toEqual([
      expect.stringContaining('no code that downloads them'),
    ]);
    const silent = { ...APART, policy: 'nothing' };
    expect(picturePackProblems(filesOf({ ...withoutPhoto, 'main.js': DOWNLOADER }), silent)).toEqual([
      expect.stringContaining('privacy-policy.html does not name it'),
    ]);
  });

  it('takes the bytes of a pack that is not in the zip from the size budget', () => {
    const zip = zipForTests({ 'manifest.json': JSON.stringify(GOOD_MANIFEST), ...withoutPhoto, 'main.js': DOWNLOADER });
    expect(storeZipProblems(zip, { ...FACTS, pictures: APART }).at(-1)).toContain('over the budget of 100.');
  });
});

describe('storeZipProblems', () => {
  it('passes a zip that matches the snapshot', () => {
    expect(problemsOf()).toEqual([]);
  });

  it('refuses a manifest with a key, which only the GitHub build has', () => {
    expect(problemsOf({ key: 'MIIB' })).toEqual([
      'The manifest has a "key". That is the GitHub build. Upload the zip of pnpm zip:store.',
    ]);
  });

  it('refuses pages of another host in a list the snapshot does not hold', () => {
    const files = { resources: ['fonts/*'], matches: ['https://codeforces.com/*', 'https://*.codeforces.com/*'] };
    expect(problemsOf({ web_accessible_resources: [files] })).toEqual([
      expect.stringContaining('web_accessible_resources of the manifest is '),
      'The manifest lets pages of https://*.codeforces.com/* read the files of Overclock. Overclock runs on https://codeforces.com only (D130). Remove it.',
    ]);
  });

  it.each(CHANGED_ENTRIES)('refuses a change of %s until it is reviewed', (entry, manifest) => {
    expect(problemsOf(manifest)).toEqual([expect.stringMatching(new RegExp(`^${entry} of the manifest is `))]);
  });

  it.each([
    ['[[`tourist`,3408,`Ann Quo`]]', 'more than handle and rating of a person'],
    ['[[`tourist`,`Ann Quo`]]', 'more than handle and rating of a person'],
    ['[[`tourist`,3408]];a={firstName:`Ann`}', 'the name of a person'],
    ['a=1', 'no row "handle, rating" of tourist'],
  ])('refuses the script %s, in both builds: the package holds no real name', (script, words) => {
    expect(problemsOf({}, { 'main.js': script })).toContainEqual(expect.stringContaining(words));
    const full = { 'manifest.json': JSON.stringify(GOOD_MANIFEST), 'main.js': script };
    expect(fullZipProblems(zipForTests(full), FACTS)).toContainEqual(expect.stringContaining(words));
  });

  it('refuses a version other than the one in package.json', () => {
    expect(problemsOf({ version: '1.0.2' })).toEqual([
      'The zip is version 1.0.2, but package.json says 1.0.1. Build it again: pnpm zip:store.',
    ]);
  });

  it.each(['v1.0.1', 'v1.0.10', 'v1.1', 'v2.0.0'])('refuses a version that is not higher than the tag %s', (tag) => {
    expect(problemsOf({}, {}, { tags: ['v1.0.0', tag] })).toEqual([
      expect.stringContaining(`Version 1.0.1 is not higher than the newest release tag, ${tag}.`),
    ]);
  });

  it('refuses a version Chrome cannot read', () => {
    expect(problemsOf({ version: '1.0.1-beta' })).toEqual([
      expect.stringContaining('The manifest version is 1.0.1-beta.'),
    ]);
  });

  it.each([
    ['permissions', { permissions: ['alarms', 'storage', 'tabs'] }, 'tabs'],
    ['host_permissions', { host_permissions: ['https://codeforces.com/*', 'https://x.org/*'] }, 'https://x.org/*'],
    [
      'matches of the content script main.js',
      { content_scripts: [{ matches: ['https://codeforces.com/*', 'https://x.org/*'], js: ['main.js'] }] },
      'https://x.org/*',
    ],
    [
      'matches of the content script new.js',
      { content_scripts: [...GOOD_MANIFEST.content_scripts, { matches: ['<all_urls>'], js: ['new.js'] }] },
      '<all_urls>',
    ],
  ])('refuses a new entry in %s and says that users lose Overclock', (what, manifest, added) => {
    const problems = problemsOf(manifest);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`${what} has a new entry: ${added}. If Chrome has a warning for it`);
    expect(problems[0]).toContain('turns Overclock off for every user: Codeforces pages lose Overclock');
  });

  it.each([
    ['optional_permissions', { optional_permissions: ['notifications', 'tabs'] }],
    ['optional_host_permissions', { optional_host_permissions: ['https://x.org/*'] }],
  ])('refuses a new entry in %s until it is reviewed', (what, manifest) => {
    expect(problemsOf(manifest)).toEqual([expect.stringContaining(`${what} has a new entry`)]);
  });

  it.each([
    ['permissions', { permissions: ['storage'] }, 'alarms'],
    ['optional_permissions', { optional_permissions: undefined }, 'notifications'],
    ['host_permissions', { host_permissions: undefined }, 'https://codeforces.com/*'],
    ['matches of the content script main.js', { content_scripts: [] }, 'https://codeforces.com/*'],
  ])('refuses a missing entry in %s', (what, manifest, removed) => {
    expect(problemsOf(manifest)).toEqual([expect.stringContaining(`${what} no longer has: ${removed}.`)]);
  });

  it.each([
    ['localhost', 'fetch("http://usage.localhost:9/")'],
    ['127.0.0.1', 'const mirror = "127.0.0.1"'],
    ['http://192.168.1.7', 'fetch("http://192.168.1.7/ping")'],
    ['ws://[::1]', 'new WebSocket("ws://[::1]:9")'],
    ['somebody.workers.dev', 'send("https://old-name.somebody.workers.dev")'],
    ['oc-dev', 'root.id = "oc-dev"'],
    ['OC_LAB', 'if (OC_LAB) start()'],
    ['sourceMappingURL=', 'run()\n//# sourceMappingURL=main.js.map'],
    ['eval(', 'eval(text)'],
    ['Function(', 'new Function("return 1")()'],
    ['importScripts', 'importScripts("a.js")'],
    ['submitRequest', 'if(e==="submitRequest")n(t)'],
    ['27121', 'const p={port:27121}'],
    ['cph-ng', 'const h="With the cph-ng extension."'],
    ['editorSubmit', 'storage.get("editorSubmit")'],
    ['oc-from-editor', '.oc-from-editor{display:grid}'],
  ])('refuses a file that holds %s and names the file', (found, code) => {
    const problems = problemsOf({}, { 'chunks/a.js': code });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`chunks/a.js holds "${found}", `);
  });

  it.each(['https://counts.example.com', 'https://overclock.page.example.com', ''])(
    'refuses usage counts that go to "%s"',
    (usageServer) => {
      expect(problemsOf({}, {}, { usageServer })).toEqual([expect.stringContaining('not to a name of overclock.page')]);
    },
  );

  it('refuses a zip that was built with another address for the usage counts', () => {
    expect(problemsOf({}, {}, { usageServer: 'https://new.overclock.page' })).toEqual([
      expect.stringContaining('No script holds https://new.overclock.page'),
    ]);
  });

  it('searches files of every kind, not only scripts', () => {
    expect(problemsOf({}, { 'data/list.bin': '\u0000\u00ff localhost' })).toHaveLength(1);
  });

  it('refuses a source map file', () => {
    expect(problemsOf({}, { 'main.js.map': '{}' })).toEqual([
      'main.js.map is a source map. Source maps stay in .local/releases/, never in the zip.',
    ]);
  });

  it('refuses parts of the redrawn Codeforces logo', () => {
    expect(problemsOf({}, { 'skin/kit.css': '.oc-brand__mark{}' })).toEqual([
      expect.stringContaining('skin/kit.css holds parts of the redrawn Codeforces logo: oc-brand__mark.'),
    ]);
  });

  it('refuses a logo of the share window that needs a permission', () => {
    expect(problemsOf()).toEqual([]);
    expect(problemsOf({}, { 'share-logos/instagram.svg': 'logo' })).toEqual([
      expect.stringContaining('share-logos/instagram.svg'),
    ]);
  });

  it.each([...ALL_SHARE_LOGO_FILES].filter((name) => !STORE_SHARE_LOGO_FILES.has(name)))(
    'refuses %s in the store zip, and code that names it',
    (name) => {
      expect(problemsOf({}, { [name]: 'logo' })).toEqual([expect.stringContaining(name)]);
      expect(problemsOf({}, { 'share-card.js': `draw("/${name}")` })).toEqual([
        expect.stringContaining(`names a logo of the share window that the store build may not have: ${name}.`),
      ]);
    },
  );

  it('refuses a manifest that opens the folder of the logos', () => {
    const [{ resources, matches }] = GOOD_MANIFEST.web_accessible_resources;
    expect(
      problemsOf({ web_accessible_resources: [{ resources: [...resources, SHARE_LOGO_RESOURCES], matches }] }),
    ).toEqual([expect.stringContaining('web_accessible_resources of the manifest')]);
  });

  it.each([...STORE_SHARE_LOGO_FILES])('refuses a zip without %s', (name) => {
    const files = Object.fromEntries(Object.entries(GOOD_FILES).filter(([file]) => file !== name));
    const zip = zipForTests({ 'manifest.json': JSON.stringify(GOOD_MANIFEST), ...files });
    expect(storeZipProblems(zip, FACTS)).toEqual([`The zip lacks a logo of the share window: ${name}.`]);
  });

  it('refuses a logo without a free license', () => {
    expect(problemsOf({}, { 'institutions/logos/owned.webp': 'picture' })).toEqual([
      'The zip holds a logo without a free license: institutions/logos/owned.webp. Build with pnpm zip:store, which leaves such logos out.',
    ]);
  });

  it('refuses a place picture that only the full build may ship', () => {
    const files = { 'places/it.avif': 'picture', 'places/places.json': '{"pictures":[{"key":"in"},{"key":"it"}]}' };
    expect(problemsOf({}, files)).toEqual([
      'The zip holds place pictures of the full build only: places/it.avif. Build with pnpm zip:store.',
    ]);
  });

  it('refuses a place picture without a credit', () => {
    expect(problemsOf({}, { 'places/places.json': '{"pictures":[]}' })).toEqual([
      'places/places.json has no credit for places/in.avif. The licences ask for one.',
    ]);
  });

  it.each([
    ['empty', { 'fonts/LICENSE.txt': '' }, SNAPSHOT.license_files],
    ['missing', {}, ['fonts/LICENSE.txt', 'icons/LICENSE.txt']],
  ])('refuses a zip whose license file is %s', (_state, files, licenses) => {
    expect(problemsOf({}, files, { snapshot: { ...SNAPSHOT, license_files: licenses } })).toEqual([
      expect.stringContaining('is missing or empty.'),
    ]);
  });

  it('refuses a zip over the size budget', () => {
    expect(problemsOf({}, {}, { snapshot: { ...SNAPSHOT, max_zip_bytes: 100 } })).toEqual([
      expect.stringMatching(/^The zip has \d+ bytes, over the budget of 100\./),
    ]);
  });

  it('refuses a zip without a manifest at its top level', () => {
    expect(storeZipProblems(zipForTests({ 'chrome-mv3/manifest.json': '{}' }), FACTS)).toEqual([
      expect.stringContaining('The zip has no manifest.json at its top level.'),
    ]);
  });
});

describe('fullZipProblems', () => {
  /** The manifest of the GitHub package, which also opens the folder of the logos. */
  const manifestOf = (changes: object): string => {
    const [{ resources, matches }] = GOOD_MANIFEST.web_accessible_resources;
    const opened = [{ resources: [...resources, SHARE_LOGO_RESOURCES], matches }];
    return JSON.stringify({ ...GOOD_MANIFEST, web_accessible_resources: opened, ...changes });
  };
  const FULL = {
    ...logosNamed(ALL_SHARE_LOGO_FILES),
    'share-card.js': JSON.stringify([...ALL_SHARE_LOGO_FILES]),
    'manifest.json': manifestOf({ key: 'MIIB' }),
    'fonts/LICENSE.txt': 'SIL Open Font License',
    'background.js': '"editorSubmit";"submitRequest";27121',
    'card.css': '.oc-from-editor{}',
    'content.js': '"cph-ng";[["tourist", 3408]]',
    'places/in.avif': 'picture',
    'institutions/logos/free.webp': 'picture',
  };

  it('wants every logo of the share window in the GitHub package, and takes a build of the public source otherwise', () => {
    const withoutLogos = Object.fromEntries(Object.entries(FULL).filter(([name]) => !ALL_SHARE_LOGO_FILES.has(name)));
    const fromPublicSource = zipForTests({
      ...withoutLogos,
      ...logosNamed(STORE_SHARE_LOGO_FILES),
      'manifest.json': JSON.stringify(GOOD_MANIFEST),
    });
    expect(fullZipProblems(zipForTests(FULL), FACTS, true)).toEqual([]);
    expect(fullZipProblems(fromPublicSource, FACTS)).toEqual([]);
    expect(fullZipProblems(fromPublicSource, FACTS, true)).toEqual([
      expect.stringContaining('share-logos/instagram.svg'),
    ]);
    const [, ...allButOne] = ALL_SHARE_LOGO_FILES;
    const partly = zipForTests({ ...withoutLogos, ...logosNamed(new Set(allButOne)) });
    expect(fullZipProblems(partly, FACTS)).toEqual([expect.stringContaining('lacks logos of the share window')]);
    expect(fullZipProblems(zipForTests({ ...FULL, 'share-logos/new.svg': 'logo' }), FACTS)).toEqual([
      expect.stringContaining('share-logos/new.svg'),
    ]);
  });

  it('passes a zip that holds every mark the store check looks for', () => {
    expect(fullZipProblems(zipForTests(FULL), FACTS)).toEqual([]);
  });

  it.each(CHANGED_ENTRIES)('refuses a change of %s until it is reviewed', (entry, manifest) => {
    const changed = { ...FULL, 'manifest.json': manifestOf(manifest) };
    expect(fullZipProblems(zipForTests(changed), FACTS)).toEqual([
      expect.stringMatching(new RegExp(`^${entry} of the manifest is `)),
    ]);
  });

  it('refuses a new permission, a missing license file and a zip without a manifest', () => {
    const manifest = manifestOf({ permissions: ['alarms', 'storage', 'tabs'] });
    expect(
      fullZipProblems(zipForTests({ ...FULL, 'manifest.json': manifest, 'fonts/LICENSE.txt': '' }), FACTS),
    ).toEqual([
      expect.stringContaining('permissions has a new entry: tabs.'),
      expect.stringContaining('The license file fonts/LICENSE.txt is missing or empty.'),
    ]);
    expect(fullZipProblems(zipForTests({ 'a.txt': 'one' }), FACTS)).toEqual([
      expect.stringContaining('The zip has no manifest.json'),
    ]);
  });

  it('refuses logos that no code names, so the store check cannot pass for nothing', () => {
    expect(fullZipProblems(zipForTests({ ...FULL, 'share-card.js': '' }), FACTS)).toEqual([
      expect.stringContaining('No code of the zip names these logos of the share window'),
    ]);
  });

  it('names a mark that the full build no longer holds, so the store check cannot pass for nothing', () => {
    expect(fullZipProblems(zipForTests({ ...FULL, 'card.css': '.oc-renamed{}' }), FACTS)).toEqual([
      expect.stringContaining('No script or stylesheet of the full build holds "oc-from-editor".'),
    ]);
  });
});

describe('newestReleaseTag', () => {
  it('compares versions by number and ignores tags that are no version', () => {
    expect(newestReleaseTag(['v1.0.9', 'v1.0.10', 'v1.0.2', 'v3-idea', 'v2.0.0-rc1'])).toBe('v1.0.10');
    expect(newestReleaseTag([])).toBeNull();
  });
});

describe('readZip', () => {
  it.each([0, 8] as const)('reads the files of a zip with method %i', (method) => {
    const files = readZip(zipForTests({ 'a/b.txt': 'one', 'ü.txt': 'two' }, method));
    expect([...files].map(([name, contents]) => [name, contents.toString()])).toEqual([
      ['a/b.txt', 'one'],
      ['ü.txt', 'two'],
    ]);
  });

  it('refuses a damaged file and a file that is no zip', () => {
    const zip = zipForTests({ 'a.txt': 'one' }, 0);
    zip.write('X', zip.indexOf('one'));
    expect(() => readZip(zip)).toThrow('a.txt is damaged in the zip.');
    expect(() => readZip(Buffer.from('hello'))).toThrow('This file is not a zip.');
  });
});

describe('this checkout', () => {
  it('knows its free logos and a snapshot whose license files exist', () => {
    const facts = releaseFactsOfCheckout();
    expect(facts.freeLogos.size).toBeGreaterThan(0);
    expect(facts.snapshot.license_files).toContain('institutions/logo-attribution.json');
    expect(zipSummary(zipForTests({ 'a.txt': 'one' }), facts)).toMatchObject({
      version: facts.packageVersion,
      files: 1,
      sha256: expect.stringMatching(/^[\da-f]{64}$/) as string,
    });
  });
});
