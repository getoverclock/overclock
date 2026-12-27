import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { DESIGN_SYSTEMS } from '@/themes/design-systems';

const read = (...path: string[]): string => readFileSync(join(process.cwd(), 'src', ...path), 'utf8');

/** The first family in token `name` of design system `id`, with the file and weights of its `@font-face` rule. */
function firstFont(id: string, name: string): Record<string, string | undefined> {
  const systems = ['platforms', 'codeforces', 'skin', 'systems'];
  const token = new RegExp(`${name}:\\s*'([^']+)'`);
  const family =
    token.exec(read(...systems, `${id}.css`))?.[1] ?? token.exec(read(...systems, '_defaults.css'))?.[1] ?? 'none';
  const rule = new RegExp(`font-family: '${family}';\\s*src: url\\('([^']+)'\\)[^;]*;\\s*font-weight: ([^;]+);`);
  const [, path, weight] = rule.exec(read('styles', 'tokens.css')) ?? [];
  return { family, path, weight };
}

const paths = (system: string, pathname: string): string[] =>
  firstScreenFonts(system, pathname).map((font) => font.path);

const { firstScreenFonts } = await import('./early-fonts');

describe('first screen fonts', () => {
  it.each(DESIGN_SYSTEMS.map(({ id }) => id))('names the fonts the stylesheets of %s draw with', (id) => {
    expect(firstScreenFonts(id, '/problemset/problem/4/A')).toEqual([
      firstFont(id, '--oc-font-sans'),
      firstFont(id, '--oc-font-mono'),
    ]);
  });

  it.each([
    '/',
    '/problemset/problem/4/A',
    '/contest/2294/problem/A',
    '/gym/106905/problem/A',
    '/contest/2294/problems',
    '/contest/2294/submission/1',
    '/problemset/submit',
    '/problemset/customtest',
    '/contests',
    '/apiHelp/methods',
  ])('loads the code font on %s', (path) => {
    expect(paths('overclock', path)).toEqual(['/fonts/geist-var.woff2', '/fonts/jetbrains-mono-var.woff2']);
  });

  it.each([
    '/problemset',
    '/problemset/page/2',
    '/favourite/problems',
    '/contest/2294/standings',
    '/contests/with/someone',
    '/submissions/someone',
    '/profile/someone',
  ])('loads only the text font on %s', (path) => {
    expect(paths('overclock', path)).toEqual(['/fonts/geist-var.woff2']);
  });
});

describe('the skin start', () => {
  let faces: { family: string; source: string | Uint8Array; descriptors: FontFaceDescriptors; loads: number }[] = [];
  let fileLoads = true;

  beforeEach(() => {
    vi.resetModules();
    fakeBrowser.reset();
    localStorage.clear();
    // A page that draws its first screen with the text font alone.
    history.replaceState(null, '', '/problemset');
    delete document.documentElement.dataset.ocTheme;
    delete document.documentElement.dataset.ocDs;
    faces = [];
    fileLoads = true;
    vi.stubGlobal(
      'FontFace',
      class {
        loads = 0;
        constructor(
          readonly family: string,
          readonly source: string | Uint8Array,
          readonly descriptors: FontFaceDescriptors,
        ) {}
        load(): Promise<unknown> {
          this.loads++;
          return fileLoads ? Promise.resolve(this) : Promise.reject(new Error('no file'));
        }
      },
    );
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: {
        add: (face: (typeof faces)[number]) => faces.push(face),
        delete: (face: (typeof faces)[number]) => faces.splice(faces.indexOf(face), 1),
      },
    });
    vi.spyOn(fakeBrowser.runtime, 'getURL').mockImplementation((path) => `chrome-extension://oc${path}`);
  });

  /** The fonts that come from a file. The tab font is part of the script. */
  const files = (): typeof faces => faces.filter(({ source }) => typeof source === 'string');

  /** Sets the theme after the imports, or a controller of an earlier test marks the page first. */
  const start = async (theme?: string): Promise<void> => {
    const { startDesignSystemController } = await import('@/themes/design-system-controller');
    const { loadFirstScreenFonts } = await import('./early-fonts');
    if (theme) document.documentElement.dataset.ocTheme = theme;
    startDesignSystemController(loadFirstScreenFonts);
  };

  it('requests the text font in the same task, before the page has any text', async () => {
    await start('overclock-dark');
    expect(files()).toHaveLength(1);
    expect(files()[0]).toMatchObject({
      family: 'Overclock Geist',
      source: 'url("chrome-extension://oc/fonts/geist-var.woff2") format("woff2")',
      descriptors: { weight: '100 900' },
      loads: 1,
    });
  });

  it('requests nothing in Classic', async () => {
    await start();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(faces).toEqual([]);
  });

  it('requests a file once when the look changes back and forth', async () => {
    const root = document.documentElement;
    await start('overclock-dark');
    delete root.dataset.ocTheme;
    await new Promise((resolve) => setTimeout(resolve, 0));
    root.dataset.ocTheme = 'overclock-light';
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(files()).toHaveLength(1);
    expect(faces).toHaveLength(2);
  });

  it('leaves the text to the stylesheet when the file does not load', async () => {
    fileLoads = false;
    await start('overclock-dark');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(files()).toEqual([]);
  });

  it('has the font of the tabs in the script, so that no frame draws them in the wider fallback font', async () => {
    await start('overclock-dark');
    const tabs = faces.find(({ family }) => family === 'Overclock Tabs');
    const file = readFileSync(join(process.cwd(), 'src', 'platforms', 'codeforces', 'skin', 'tab-font.woff2'));
    expect(tabs?.source).toEqual(new Uint8Array(file));
    const bars = read('platforms', 'codeforces', 'skin', 'bars', '_contract.css');
    const weights = [...bars.matchAll(/--oc-nav-item-weight(?:-current)?: (\d+);/g)].map(([, weight]) => weight);
    expect(tabs?.descriptors.weight).toBe(weights.join(' '));
    expect(read('platforms', 'codeforces', 'skin', 'kit', 'nav.css')).toMatch(
      /\.oc-nav__item \{[^}]*font: var\(--oc-nav-item-font\);\s*font-family: 'Overclock Tabs', var\(--oc-font-sans\);/,
    );
  });
});
