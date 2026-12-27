import { createHash } from 'node:crypto';
import { existsSync, globSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPO_DIR } from '../lab/paths';
import { noticeFiles } from './notices';
import { logoMarksIn } from './store-logo';

const read = (path: string): string => readFileSync(join(REPO_DIR, path), 'utf8');
const artwork = read('LICENSE-ARTWORK');
const covered = [...artwork.split('What it does not cover')[0]!.matchAll(/^- (\S+)$/gm)].map(([, path = '']) => path);

/** Named before the branches with the new rank symbols and the rank up sound are joined. */
const STILL_TO_COME = new Set([
  'public/ranks/',
  'tools/ranks/drawings/',
  'src/platforms/codeforces/features/rank-up/engine-sound.ts',
]);

describe('the licences of Overclock itself', () => {
  it('keep the MIT licence pure, without a word about the artwork', () => {
    const [title, , copyright] = read('LICENSE').split('\n');
    expect([title, copyright]).toEqual(['MIT License', 'Copyright (c) 2026 Dipankar Kumar Singh']);
    expect(read('LICENSE')).not.toMatch(/artwork|creative commons/i);
  });

  it('end with the unchanged official text of CC BY-NC 4.0', () => {
    const official = artwork.slice(artwork.indexOf('Attribution-NonCommercial 4.0 International\n\n='));
    expect(createHash('sha256').update(official).digest('hex')).toBe(
      '41003d4a74749c0220e33dd415042164b5a1093ed401f36277234f772d22d3d0',
    );
  });

  it('name artwork that exists', () => {
    const missing = covered.filter(
      (path) => !STILL_TO_COME.has(path) && globSync(path, { cwd: REPO_DIR }).length === 0,
    );
    expect(covered.length).toBeGreaterThan(STILL_TO_COME.size);
    expect(missing).toEqual([]);
  });

  it('cover every sound profile and no folder with work of others', () => {
    expect(covered).toContain('src/core/sound/profiles/*/profile.ts');
    const others = ['flags', 'fonts', 'institutions', 'languages', 'maps', 'places'].map((name) => `public/${name}/`);
    for (const folder of others) expect(existsSync(join(REPO_DIR, folder))).toBe(true);
    expect(covered.filter((path) => [...others, 'src/themes/'].some((folder) => path.startsWith(folder)))).toEqual([]);
  });

  it('leave out each drawing of the Codeforces logo', () => {
    const drawings = readdirSync(join(REPO_DIR, 'src/platforms/codeforces/home-marks/drawings'));
    const logos = drawings.filter((name) => name.startsWith('logo'));
    const exceptions = artwork.split('What it does not cover')[1] ?? '';
    expect(logos.length).toBeGreaterThan(0);
    expect(exceptions).toContain('home-marks/drawings/logo*.json');
    expect(drawings.filter((name) => /codeforces/i.test(name))).toEqual([]);
  });

  it('name no part of the logo in a way that stops the check of the store zip', () => {
    for (const { relativeDest, contents } of noticeFiles())
      expect([relativeDest, logoMarksIn(contents)]).toEqual([relativeDest, []]);
  });

  it('are all in the package, because MIT alone would read as if it covered the artwork', () => {
    const files = new Map(noticeFiles().map(({ relativeDest, contents }) => [relativeDest, contents]));
    expect(files.get('LICENSE.txt')).toBe(read('LICENSE'));
    expect(files.get('LICENSE-ARTWORK.txt')).toBe(artwork);
    expect(files.get('TRADEMARK.txt')).toBe(read('TRADEMARK.md'));
  });
});

describe('the notices of the work of others', () => {
  it('name every font file, the language icons and the interface icons', () => {
    const notices = read('THIRD_PARTY_NOTICES.md');
    const families = globSync('public/fonts/LICENSE-*.txt', { cwd: REPO_DIR }).map((path) => path.split('/').at(-1));
    expect(families.filter((name) => !notices.includes(`fonts/${name}`))).toEqual([]);
    for (const project of ['Lucide', 'Feather', 'Devicon', 'country-flag-icons', 'Natural Earth', 'Wikidata'])
      expect(notices).toContain(project);
  });
});
