import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss, { type Root } from 'postcss';

import { BAR_STYLES } from '../../src/themes/bar-styles';
import { REPO_DIR } from '../lab/paths';
import { compileSkin } from './compiler/build';
import { parseCatalog } from './compiler/catalog';
import { compileStylesheet } from './compiler/compile';
import { ROOT_ID_PREFIX } from './compiler/win';

const SKIN = join(REPO_DIR, 'src', 'platforms', 'codeforces', 'skin');
const BARS = join(SKIN, 'bars');
const parse = (file: string): Root => postcss.parse(readFileSync(join(BARS, file), 'utf8'));

/** The words of each mode token; kit/topbar-modes.css and row-fit.ts know no others. */
const MODES: Readonly<Record<string, readonly string[]>> = {
  '--oc-bar-home': ['text', 'mark', 'none', 'logo'],
  '--oc-bar-home-with-icons': ['text', 'mark', 'none', 'logo'],
  '--oc-nav-labels': ['text', 'icons', 'both', 'stacked'],
  '--oc-nav-place': ['start', 'center', 'hug'],
  '--oc-nav-fit': ['measure', 'menu', 'none'],
  '--oc-jump-mode': ['field', 'key', 'icon', 'wide'],
};

const contract = new Set<string>();
parse('_contract.css').walkDecls(/^--/, (declaration) => {
  contract.add(declaration.prop);
});
const styleFiles = readdirSync(BARS).filter((file) => !file.startsWith('_'));

describe('the top bar styles', () => {
  it('have one stylesheet per row of BAR_STYLES and none without a row', () => {
    expect(styleFiles.sort()).toEqual(BAR_STYLES.map(({ id }) => `${id}.css`).sort());
  });

  it.each(styleFiles)('%s sets its own id, only tokens of the contract and only known words', (file) => {
    const root = parse(file);
    const ids: string[] = [];
    root.walkDecls((declaration) => {
      const { prop, value } = declaration;
      if (prop === '--oc-bar-style') ids.push(value);
      if (prop.startsWith('--')) expect(contract).toContain(prop);
      const words = MODES[prop];
      if (words) expect(words).toContain(value);
    });
    expect(ids).toEqual([file.replace('.css', '')]);
  });

  it('never read a theme or a design system by name', () => {
    for (const file of styleFiles)
      expect(readFileSync(join(BARS, file), 'utf8')).not.toMatch(/data-oc-(?:theme|ds|mode)/);
  });
});

describe('the compiled top bar styles', () => {
  // It compiles the whole skin, which is slow while other builds share the machine.
  it('put the default style into the kit, for the page and for its preview', () => {
    const { files, bars } = compileSkin(SKIN);
    expect([...bars].sort()).toEqual(BAR_STYLES.map(({ id }) => id).sort());
    const kit = files.get('skin/kit.css') ?? '';
    expect(kit).toContain('--oc-bar-style: dock');
    expect(kit).toContain('[data-oc-bar-preview="dock"]');
    expect(files.has('skin/bar-dock.css')).toBe(false);
    // An anchor jump clears the stuck bar only while this sits on <html> itself.
    const anchors: string[] = [];
    postcss.parse(kit).walkDecls('scroll-padding-top', ({ parent }) => {
      if (parent?.type === 'rule') anchors.push(parent.selector);
    });
    expect(anchors).toHaveLength(1);
    expect(anchors[0]).not.toMatch(/\shtml$/);
    // The page can paint before the bar is mounted, so the bar gives back exactly the room Codeforces' header keeps.
    const room: Record<string, string[]> = { height: [], 'margin-bottom': [] };
    postcss.parse(kit).walkDecls(/^(?:height|margin-bottom)$/, ({ parent, prop, value }) => {
      if (parent?.type === 'rule' && value.includes('--oc-bar-reserve')) room[prop]?.push(value);
    });
    expect(room).toEqual({
      height: ['var(--oc-bar-reserve)'],
      'margin-bottom': ['calc(-1 * var(--oc-bar-reserve))'],
    });
  }, 30_000);

  const compile = (css: string): string =>
    compileStylesheet(css, {
      catalog: parseCatalog([]),
      scope: { kind: 'bar', id: 'tabstrip' },
      file: 'bars/tabstrip.css',
      win: ROOT_ID_PREFIX,
    });

  it('keep the tokens of a style behind its id on <html>, and give the same tokens to its preview', () => {
    const compiled = compile(':--oc-root { --oc-bar-style: tabstrip; --oc-bar-height: 40px; }');
    expect(compiled).toContain('data-oc-bar="tabstrip"');
    expect(compiled).toContain('data-oc-bar-preview="tabstrip"');
  });
});
