import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_DIR } from '../lab/paths';
import { compileSkin } from '../skin/compiler/build';
import {
  homeMarkFiles,
  homeMarksDrawnIn,
  leaveOutBrandLogo,
  leavesOutLogo,
  LOGO_KIT_FILE,
  logoLeaks,
  logoMarksIn,
} from './store-logo';

const SOURCE = join(REPO_DIR, 'src', 'platforms', 'codeforces');
const LOGO_MODULES = [
  'features/site-header/brand-logo.ts',
  'themes/logo-tokens.css',
  '../../themes/home-marks-of-build.ts',
  'home-marks/default-drawing.ts',
].map((file) => join(SOURCE, file));

const STORE_MARKS = [
  { id: 'word', name: 'Plain word', colors: 'word' },
  { id: 'wide', name: 'Wide', colors: 'word' },
  { id: 'serif', name: 'Serif', colors: 'word' },
];

function loadInStoreBuild(id: string): unknown {
  const { load } = leaveOutBrandLogo();
  return typeof load === 'function' ? (load as (id: string) => unknown)(id) : undefined;
}

describe('leavesOutLogo', () => {
  it.each([
    [{ OC_STORE: '1' }, true],
    [{ OC_STORE: '1', OC_LAB_STORE_LOGO: '0' }, true],
    [{ OC_LAB: '1', OC_LAB_STORE_LOGO: '1' }, true],
    [{ OC_LAB: '1' }, false],
    [{ OC_LAB_STORE_LOGO: '1' }, false],
    [{}, false],
  ])('reads %j as %s', (env, leftOut) => {
    expect(leavesOutLogo(env)).toBe(leftOut);
  });

  it('decides the plugin and the kit file in the build config, so the two never disagree', () => {
    const config = readFileSync(join(REPO_DIR, 'wxt.config.ts'), 'utf8');
    expect(config).toContain('...(WITHOUT_LOGO ? [leaveOutBrandLogo()] : [])');
    expect(config).toContain('leaveOut: [...(WITHOUT_LOGO ? [LOGO_KIT_FILE] : []),');
  });

  it('leaves no row with the name and the sponsor line for the More menu either', () => {
    expect(loadInStoreBuild(LOGO_MODULES[0] ?? '')).toBe('export const brandRow = () => null;');
  });
});

describe('the store build without the redrawn logo', () => {
  it.each(LOGO_MODULES)('replaces %s, which holds a part of the logo', (file) => {
    expect(logoMarksIn(readFileSync(file, 'utf8'))).not.toEqual([]);
    const replacement = loadInStoreBuild(file);
    expect(typeof replacement).toBe('string');
    expect(logoMarksIn(String(replacement))).toEqual([]);
  });

  it('leaves every other module alone', () => {
    expect(loadInStoreBuild(join(SOURCE, 'features/site-header/site-bar.ts'))).toBeNull();
    expect(loadInStoreBuild(join(SOURCE, 'themes/site-tokens.css'))).toBeNull();
  });

  // It compiles the whole skin twice, which is slow while other builds share the machine.
  it('ships a skin that draws the logo only in the full build', () => {
    const skinDir = join(SOURCE, 'skin');
    const full = compileSkin(skinDir).files.get('skin/kit.css') ?? '';
    expect(full).toContain('.oc-brand__bar-1');
    for (const [file, css] of compileSkin(skinDir, { leaveOut: [LOGO_KIT_FILE] }).files)
      expect([file, logoMarksIn(css)]).toEqual([file, []]);
  }, 30_000);

  it('starts with the plain word, offers Wide and Serif to everybody and has no drawing of the logo', () => {
    const drawings = homeMarkFiles(true).map(({ relativeDest }) => relativeDest);
    expect(drawings).toHaveLength(15);
    expect(drawings.filter((file) => file.includes('logo'))).toEqual([]);
    expect(drawings).toContain('home-marks/word.json');
    const full = homeMarkFiles(false).map(({ relativeDest }) => relativeDest);
    expect(full).toHaveLength(17);
    expect(full).not.toContain('home-marks/word.json');
    const list = String(loadInStoreBuild(join(SOURCE, '../../themes/home-marks-of-build.ts')));
    expect(list).toBe(
      [
        'export const DEFAULT_HOME_MARK = "word";',
        `export const FIRST_HOME_MARKS = ${JSON.stringify(STORE_MARKS)};`,
        'export const ONE_COLOR_HOME_MARK = "word";',
        'export const SAVED_ONLY_HOME_MARKS = [];',
      ].join('\n'),
    );
    for (const file of homeMarkFiles(true)) expect(logoMarksIn(JSON.stringify(file))).toEqual([]);
  });

  it('draws the plain word in one ink, with no bar, no second colour and no sponsor line', () => {
    const { m, short } = JSON.parse(readFileSync(join(SOURCE, 'home-marks/drawings/word.json'), 'utf8')) as {
      m: string;
      short: string;
    };
    expect(m.match(/<path /g)).toHaveLength(10);
    expect(short.match(/<path /g)).toHaveLength(2);
    for (const form of [m, short]) expect(form).not.toMatch(/<rect|<text|color:|fill="(?!currentColor)|oc-brand/);
  });

  it('finds every home mark that a script draws, so a second one in the content script fails the build', () => {
    const drawing = (id: string) => readFileSync(join(SOURCE, `home-marks/drawings/${id}.json`), 'utf8');
    expect(homeMarksDrawnIn(drawing('ringside'))).toEqual(['ringside']);
    expect(homeMarksDrawnIn(`${drawing('ringside')}${drawing('neon')}`)).toEqual(['neon', 'ringside']);
  });

  it('reads the logo in an imported or synced setting as the default mark', async () => {
    vi.resetModules();
    vi.doMock('@/themes/home-marks-of-build', () => ({
      DEFAULT_HOME_MARK: 'word',
      FIRST_HOME_MARKS: STORE_MARKS,
      ONE_COLOR_HOME_MARK: 'word',
      SAVED_ONLY_HOME_MARKS: [],
    }));
    const { barAttributes, normalizeTopBar } = await import('@/themes/bar-styles');
    for (const homeMark of ['logo', 'logo-sponsor', 'logo-mono']) {
      const topBar = normalizeTopBar({ homeMark, homeMarkColor: 'ink' });
      expect(topBar).toMatchObject({ homeMark: 'default', homeMarkColor: 'plain' });
      expect(barAttributes(topBar)['data-oc-bar-mark']).toBe('word');
      expect(normalizeTopBar({ homeMark, homeMarkColor: 'rank' })).toMatchObject({
        homeMark: 'default',
        homeMarkColor: 'rank',
      });
    }
    const { barAttributes: attributes, DEFAULT_TOP_BAR } = await import('@/themes/bar-styles');
    expect(attributes(DEFAULT_TOP_BAR)).toMatchObject({ 'data-oc-bar-mark': 'word', 'data-oc-bar-mark-color': null });
    expect(normalizeTopBar({ homeMark: 'ringside' }).homeMark).toBe('ringside');
    vi.doUnmock('@/themes/home-marks-of-build');
    vi.resetModules();
  });

  it('names each file of a finished build that still holds a part of the logo', () => {
    const dir = mkdtempSync(join(tmpdir(), 'oc-store-logo-'));
    writeFileSync(join(dir, 'clean.js'), 'const word = "Codeforces";');
    writeFileSync(join(dir, 'leak.css'), '.oc-brand__sub { color: var(--logo-bar-1) }');
    const leaks = logoLeaks(dir);
    rmSync(dir, { recursive: true });
    expect(leaks).toEqual(['leak.css: oc-brand__sub, --logo-bar-1']);
  });
});
