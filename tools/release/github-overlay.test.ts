import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { ALL_SHARE_LOGO_FILES, isInPublicFolder, STORE_SHARE_LOGO_FILES } from '../build/share-logos';
import { overlayProblems, readOverlay } from './github-overlay';

const ROOT = join(import.meta.dirname, '..', '..');
const LOGO = {
  path: 'public/share-logos/x.svg',
  // The hash of the word "logo".
  sha256: '3598ce6f965b2481fe26316c06b30950c46ac7f8e7229f104aa78f579997668d',
  reason: 'a test',
};

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'oc-overlay-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});
const write = (path: string, contents: string): void => {
  mkdirSync(join(folder, dirname(path)), { recursive: true });
  writeFileSync(join(folder, path), contents);
};

describe('github-overlay.json', () => {
  it('names exactly the logos that the store build and the public source leave out', () => {
    const leftOut = [...ALL_SHARE_LOGO_FILES].filter((file) => !STORE_SHARE_LOGO_FILES.has(file));
    expect(
      readOverlay()
        .map(({ path }) => path)
        .toSorted(),
    ).toEqual(leftOut.map((file) => `public/${file}`).toSorted());
    expect(readOverlay().every(({ reason }) => reason.length > 0)).toBe(true);
  });

  it('has the hash of each file that this checkout holds', () => {
    const present = readOverlay().filter(({ path }) => isInPublicFolder(path.replace(/^public\//, '')));
    expect(overlayProblems(ROOT, present).filter((problem) => problem.includes('not the listed file'))).toEqual([]);
  });
});

describe('overlayProblems', () => {
  it('takes the listed files and the logos of the public source', () => {
    write(LOGO.path, 'logo');
    for (const file of STORE_SHARE_LOGO_FILES) write(`public/${file}`, 'public');
    expect(overlayProblems(folder, [LOGO])).toEqual([]);
  });

  it('refuses a missing file, another file under the same name, and a logo on no list', () => {
    expect(overlayProblems(folder, [LOGO])).toEqual([`${LOGO.path} is missing.`]);
    write(LOGO.path, 'another logo');
    write('public/share-logos/new.svg', 'logo');
    expect(overlayProblems(folder, [LOGO])).toEqual([
      expect.stringContaining('is not the listed file'),
      'public/share-logos/new.svg is on no list.',
    ]);
  });
});
