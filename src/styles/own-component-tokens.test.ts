import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import postcss, { type Rule } from 'postcss';

const SRC = join(import.meta.dirname, '..');
const THEMES = join(SRC, 'platforms/codeforces/themes');
const SYSTEMS = join(SRC, 'platforms/codeforces/skin/systems');

/** A design token or a color role: a name every look must give a value. */
const SHARED_NAME = /^--(oc|site|shadow|rank|syn|topic|chart)-/;
const VAR_READ = /var\(\s*(--[\w-]+)\s*(,)?/g;

function filesIn(dir: string, extension: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesIn(path, extension);
    return entry.name.endsWith(extension) ? [path] : [];
  });
}

/** Stylesheets of Overclock's own components: everything outside the skin engine, the popup and generated files. */
const componentSheets = filesIn(SRC, '.css').filter((file) => {
  const path = relative(SRC, file);
  return !path.includes('/skin/') && !path.startsWith('entrypoints/popup') && !path.endsWith('.generated.css');
});

type Values = Map<string, string>;

/** Custom properties declared by the rules of `file` that `keep` accepts; a later rule replaces an earlier one. */
function declared(file: string, keep: (rule: Rule) => boolean, into: Values = new Map()): Values {
  postcss.parse(readFileSync(file, 'utf8')).walkDecls(/^--/, (decl) => {
    const rule = decl.parent;
    if (rule?.type === 'rule' && keep(rule)) into.set(decl.prop, decl.value);
  });
  return into;
}

const notInMedia = (rule: Rule): boolean => rule.parent?.type !== 'atrule';
const selectorIs =
  (...selectors: string[]) =>
  (rule: Rule): boolean =>
    notInMedia(rule) && selectors.includes(rule.selector.replace(/\s+/g, ' '));

/** What a palette theme gives a component: the design system's tokens, the shared roles and the theme's block. */
function paletteLook(theme: string, mode: 'light' | 'dark'): Values {
  const values = declared(join(THEMES, 'site-tokens.css'), selectorIs('html'));
  for (const file of filesIn(SYSTEMS, '.css').filter((name) => /\/(_[\w-]+|overclock)\.css$/.test(name))) {
    declared(file, notInMedia, values);
  }
  const roles = join(THEMES, 'color-roles.generated.css');
  declared(roles, selectorIs('html[data-oc-theme]'), values);
  if (mode === 'dark') declared(roles, selectorIs("html[data-oc-theme][data-oc-mode='dark']"), values);
  declared(join(THEMES, 'palette-themes.generated.css'), selectorIs(`html[data-oc-theme='${theme}']`), values);
  return values;
}

const classicLook = (): Values =>
  declared(
    join(SRC, 'styles/tokens.css'),
    selectorIs('html:not([data-oc-theme])'),
    declared(join(THEMES, 'site-tokens.css'), selectorIs('html')),
  );

/**
 * Names a component gives itself: declared on one of its own selectors, or set from script. They are not part of
 * a look. The Classic set and the root blocks of site-tokens.css are looks, so their names do not count here.
 */
function privateNames(): Set<string> {
  const names = new Set<string>();
  const lookBlock = /^html(:not\(\[data-oc-theme\]\)|\.oc-[\w-]+)?$/;
  for (const file of componentSheets) {
    for (const name of declared(file, (rule) => !lookBlock.test(rule.selector.trim())).keys()) names.add(name);
  }
  for (const file of filesIn(SRC, '.ts')) {
    if (file.endsWith('.test.ts')) continue;
    for (const match of readFileSync(file, 'utf8').matchAll(/['"`](--[\w-]+)['"`]/g)) names.add(match[1] ?? '');
  }
  return names;
}

/** Every token and role the component stylesheets read with no fallback, with one place that reads it. */
function sharedReads(): Map<string, string> {
  const reads = new Map<string, string>();
  for (const file of componentSheets) {
    postcss.parse(readFileSync(file, 'utf8')).walkDecls((decl) => {
      for (const [, name, fallback] of decl.value.matchAll(VAR_READ)) {
        if (name && !fallback && SHARED_NAME.test(name) && !reads.has(name)) {
          reads.set(name, `src/${relative(SRC, file)}:${decl.source?.start?.line ?? 0}`);
        }
      }
    });
  }
  return reads;
}

/** The names `name` needs, itself included, that `look` gives no value: followed through var() without fallback. */
function missing(name: string, look: Values, local: Set<string>, seen = new Set<string>()): string[] {
  if (seen.has(name) || local.has(name)) return [];
  seen.add(name);
  const value = look.get(name);
  if (value === undefined) return [name];
  return [...value.matchAll(VAR_READ)].flatMap(([, inner, fallback]) =>
    inner && !fallback ? missing(inner, look, local, seen) : [],
  );
}

describe("Overclock's own components have every token and role in every look", () => {
  const local = privateNames();
  const reads = sharedReads();
  const looks: [string, Values][] = [
    ['Classic', classicLook()],
    ['a light theme (overclock-light)', paletteLook('overclock-light', 'light')],
    ['a dark theme (overclock-dark)', paletteLook('overclock-dark', 'dark')],
  ];

  it('finds the component stylesheets and what they read', () => {
    expect(componentSheets.length).toBeGreaterThan(10);
    expect(reads.size).toBeGreaterThan(100);
    expect(reads.has('--oc-button-height')).toBe(true);
  });

  it.each(looks)('gives every name a value under %s', (_label, look) => {
    const gaps = [...reads].flatMap(([name, where]) =>
      missing(name, look, local).map((gap) => (gap === name ? `${name} (${where})` : `${gap}, needed by ${name}`)),
    );
    expect([...new Set(gaps)].sort()).toEqual([]);
  });

  it('keeps the Classic set apart from the engine: it applies only without data-oc-theme', () => {
    const tokens = postcss.parse(readFileSync(join(SRC, 'styles/tokens.css'), 'utf8'));
    const rootBlocks: string[] = [];
    tokens.walkDecls(/^--(oc|site|shadow|rank)-/, (decl) => {
      const rule = decl.parent;
      if (rule?.type === 'rule' && rule.selector.startsWith('html')) rootBlocks.push(rule.selector);
    });
    expect([...new Set(rootBlocks)]).toEqual(['html:not([data-oc-theme])']);
  });
});
