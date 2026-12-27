import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import postcss, { type Rule } from 'postcss';
import selectorParser, { type Node, type Selector } from 'postcss-selector-parser';

import { SKIN_ADAPTERS } from '../skin/adapters';
import { compounds, fullSelectors, subjectIsOwn } from './own-element-selectors';

const SRC = join(import.meta.dirname, '../../..');

/**
 * Skin adapters that run in Classic (`looks: 'all'`), each with the reason it leaves Codeforces' look as it is. An
 * adapter that changes markup, text or inline styles of a Codeforces element runs only in palette looks.
 */
const CLASSIC_ADAPTERS: Readonly<Record<string, string>> = {
  'tab-row-layout': 'only sets a data attribute that palette rules read',
  'table-columns':
    'only sets a data attribute with the name of its column on each cell; the frame attributes and the marks of a drag are read by palette rules alone',
  'child-markers': 'only sets data attributes that palette rules and user choice rules read',
  'notice-close-button': 'only a role, a name and a tab stop on the cross',
  'popup-close-name': 'only an accessible name on the cross of a popup',
  'popup-close-button': 'only adds keyboard access (tabindex, role, a name); nothing changes at rest',
  'popup-text-button': 'only adds keyboard access (tabindex, role); nothing changes at rest',
  'spoiler-title-button': 'only adds keyboard access (tabindex, role, aria-expanded); nothing changes at rest',
  'catalog-action-button': 'only adds keyboard access (tabindex, role, aria-label); nothing changes at rest',
  'user-handles':
    "only sets data attributes on the handle link; the friend star is Overclock's own element after it, outside the link",
};

/**
 * Classes on `html` that Overclock sets only after a choice the user saved or an action the user took, each with the
 * reason. A rule rooted at one of them may change a Codeforces element in Classic. Classic leaves every Codeforces
 * block as Codeforces draws it by default, so never add a class here that a default setting turns on.
 */
const USER_CHOICE_CLASSES: Readonly<Record<string, string>> = {
  'oc-hide-rating': 'the user turned on "hide problem ratings"',
  'oc-color-rating': 'the user chose to see only the color of a problem rating',
  'oc-hide-tags': 'the user turned on "hide problem tags"',
  'oc-reveal-solved': 'the user chose to show ratings and tags of solved problems while hiding the rest',
  'oc-ps-hide-solved': 'the user pressed "hide solved" in the problem list toolbar',
  'oc-noscroll': 'the user opened an Overclock dialog, which stops the page behind it from scrolling',
  'oc-peek-open': 'the user opened a problem peek panel, which stops the page behind it from scrolling',
  'oc-view-open': 'the user opened My practice, which covers the page and stops it from scrolling',
};

/** Attributes on `html` that Overclock sets only after a choice the user saved, each with the reason. */
const USER_CHOICE_ATTRIBUTES: Readonly<Record<string, string>> = {
  'data-oc-zen': 'the user turned on Zen mode, which hides everything around a problem statement',
  'data-oc-palette-open': 'the user opened the palette, which stops the page behind it from scrolling',
  'data-oc-zen-moving': 'the user toggled Zen mode, and the statement glides to its new place',
};

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

const isRoot = (compound: Node[]): boolean =>
  compound.some(
    (node) => (node.type === 'tag' && node.value === 'html') || (node.type === 'pseudo' && node.value === ':root'),
  );

/**
 * The root compound turns the rule off in Classic by default: `html.oc-skin`, `html[data-oc-ds]` or a class the user
 * turns on.
 */
const offInClassicByDefault = (compound: Node[]): boolean =>
  compound.some(
    (node) =>
      (node.type === 'class' && (node.value === 'oc-skin' || node.value in USER_CHOICE_CLASSES)) ||
      (node.type === 'attribute' && node.attribute === 'data-oc-ds') ||
      (node.type === 'attribute' && node.attribute in USER_CHOICE_ATTRIBUTES) ||
      (node.type === 'attribute' && node.attribute === 'data-oc-theme' && !!node.value && node.value !== 'classic'),
  );

/** `:where(html[data-oc-ds])` with nothing else in it is the same guard as `html[data-oc-ds]`, only weaker. */
function withoutWhere(compound: Node[]): Node[] {
  const [only, ...others] = compound;
  if (others.length || only?.type !== 'pseudo' || only.value !== ':where' || only.nodes.length !== 1) return compound;
  const inside = compounds(only.nodes[0]!);
  return inside.length === 1 ? inside[0]!.nodes : compound;
}

/** A selector that can match a Codeforces element (or something inside it) while Classic is on. */
function stylesNativeInClassic(selector: Selector): boolean {
  const parts = compounds(selector);
  const first = parts[0] ? withoutWhere(parts[0].nodes) : [];
  const root = isRoot(first) ? first : null;
  if (root && offInClassicByDefault(root)) return false;
  return !subjectIsOwn(parts.slice(root ? 1 : 0));
}

/** Rules that only set custom properties change nothing on screen by themselves. */
const onlyCustomProperties = (rule: Rule): boolean =>
  rule.nodes.every((node) => node.type !== 'decl' || node.prop.startsWith('--'));

function offenders(file: string): string[] {
  const found: string[] = [];
  postcss.parse(readFileSync(file, 'utf8')).walkRules((rule) => {
    const parent = rule.parent;
    if (parent?.type === 'atrule' && 'name' in parent && parent.name.endsWith('keyframes')) return;
    if (onlyCustomProperties(rule)) return;
    for (const text of fullSelectors(rule))
      selectorParser((list) => {
        list.each((selector) => {
          if (stylesNativeInClassic(selector))
            found.push(
              `src/${relative(SRC, file)}:${String(rule.source?.start?.line ?? 0)}: ${text.replace(/\s+/g, ' ')}`,
            );
        });
      }).processSync(text);
  });
  return found;
}

/** Stylesheets that load on Codeforces. The skin engine is left out: its compiler roots every rule at `html[data-oc-ds]`. */
const codeforcesCss = (): string[] =>
  [...cssFiles(join(SRC, 'platforms/codeforces')), ...cssFiles(join(SRC, 'styles'))].filter(
    (file) => !file.startsWith(join(SRC, 'platforms/codeforces/skin') + '/'),
  );

describe('Classic leaves Codeforces as Codeforces draws it', () => {
  it('styles a Codeforces element only under html.oc-skin, html[data-oc-ds] or a class the user turns on', () => {
    expect(codeforcesCss().flatMap(offenders)).toEqual([]);
  });

  it('flags a rule that restyles a Codeforces element outside the palette guard', () => {
    const selector = (text: string): Selector => selectorParser().astSync(text).nodes[0]!;
    expect(stylesNativeInClassic(selector('.menu-list-container[data-oc-menu-enhanced] > form'))).toBe(true);
    expect(stylesNativeInClassic(selector('.problem-statement > .header:has(> .oc-facts) > .time-limit'))).toBe(true);
    expect(stylesNativeInClassic(selector('html[data-oc-ds] .menu-list-container > form'))).toBe(false);
    expect(stylesNativeInClassic(selector('html.oc-skin .header'))).toBe(false);
    expect(stylesNativeInClassic(selector(':where(html[data-oc-ds]) a'))).toBe(false);
    expect(stylesNativeInClassic(selector(':where(html) a'))).toBe(true);
    expect(stylesNativeInClassic(selector(':where(html[data-oc-ds], body) a'))).toBe(true);
    expect(stylesNativeInClassic(selector(':where(html:not([data-oc-ds])) a'))).toBe(true);
    expect(stylesNativeInClassic(selector('.oc-facts .property-title'))).toBe(false);
    expect(stylesNativeInClassic(selector('html:not(.oc-skin) .menu-box'))).toBe(true);
    expect(stylesNativeInClassic(selector('html.oc-hide-tags table.problems td > div'))).toBe(false);
    expect(stylesNativeInClassic(selector('.oc-x ~ .datatable'))).toBe(true);
    expect(stylesNativeInClassic(selector('.oc-x + table'))).toBe(true);
    expect(stylesNativeInClassic(selector('.oc-x ~ .roundbox .title'))).toBe(true);
    expect(stylesNativeInClassic(selector(':is(.oc-x, .oc-y) + .datatable'))).toBe(true);
    expect(stylesNativeInClassic(selector('.oc-x > .datatable ~ .title'))).toBe(false);
    expect(stylesNativeInClassic(selector('.oc-x + .oc-y'))).toBe(false);
  });

  it('runs only adapters that leave Codeforces as it is in Classic', () => {
    const inClassic = SKIN_ADAPTERS.filter((adapter) => adapter.looks === 'all').map((adapter) => adapter.name);
    expect(inClassic.filter((name) => !CLASSIC_ADAPTERS[name])).toEqual([]);
    expect(Object.keys(CLASSIC_ADAPTERS).filter((name) => !inClassic.includes(name))).toEqual([]);
  });
});
