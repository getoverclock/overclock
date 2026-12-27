import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import postcss from 'postcss';
import selectorParser, { type Node, type Selector } from 'postcss-selector-parser';

import { compounds, fullSelectors, subjectIsOwn } from './own-element-selectors';

const SRC = join(import.meta.dirname, '../../..');

/**
 * Stylesheets outside the skin engine that may restyle Codeforces' own elements in palette looks (`html.oc-skin` or
 * `html[data-oc-ds]`), each with the reason. Paths are relative to src/. Palette themes are drawn only by the skin
 * engine; keep this list short.
 */
const EXEMPT: Readonly<Record<string, string>> = {
  'platforms/codeforces/themes/color-roles.generated.css':
    'palette themes color Codeforces code listings from syntax roles until the kit has a code component',
  'platforms/codeforces/themes/every-look.css':
    'lays out the menu and the profile photo column that features mark (data-oc-menu-enhanced, data-oc-userbox-framed), with widths the compiler never forces',
  'platforms/codeforces/themes/print.css':
    'paper only: takes back the colors, scroll boxes and side column of every look, inside @media print',
  'platforms/codeforces/features/problem-page/problem-page.css':
    'the facts line hides the limit titles and the standard output item of the statement header it joins',
  'platforms/codeforces/features/live-verdict/live-verdict.css':
    'the verdict bloom tints the own status row for under a second, keyed on data-oc-bloom that the live verdict sets (D95)',
  'platforms/codeforces/features/zen-mode/zen-mode.css':
    'Zen mode moves the main column by a shift it measures, over the page grid of the skin engine',
  'platforms/codeforces/features/problem-desk/problem-desk.css':
    'a split layout turns the page grid of the skin engine into two sides, and is on only while a person chose it (D164)',
};

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

/** The root compound turns the rule on only in palette looks: `html.oc-skin` or `html[data-oc-ds]`. */
const onlyInPaletteLooks = (nodes: Node[]): boolean =>
  nodes.some(
    (node) =>
      (node.type === 'class' && node.value === 'oc-skin') ||
      (node.type === 'attribute' && node.attribute === 'data-oc-ds'),
  );

/** A selector rooted at `html` or `:root` that is on only in palette looks and whose subject is a Codeforces element. */
function restylesNativeInPaletteLooks(selector: Selector): boolean {
  const [root, ...rest] = compounds(selector);
  const first = root?.nodes[0];
  const rooted =
    (first?.type === 'tag' && first.value === 'html') || (first?.type === 'pseudo' && first.value === ':root');
  return !!root && rooted && onlyInPaletteLooks(root.nodes) && !subjectIsOwn(rest);
}

/**
 * Every selector in `css` that restyles a Codeforces element in palette looks, with its line and with CSS nesting
 * resolved. Keyframe steps and rules that set only custom properties are left out.
 */
function nativeRestylingSelectors(css: string): { line: number; selector: Selector }[] {
  const found: { line: number; selector: Selector }[] = [];
  postcss.parse(css).walkRules((rule) => {
    const parent = rule.parent;
    if (parent?.type === 'atrule' && 'name' in parent && parent.name.endsWith('keyframes')) return;
    if (rule.nodes.every((node) => node.type !== 'decl' || node.prop.startsWith('--'))) return;
    for (const text of fullSelectors(rule))
      selectorParser((list) => {
        list.each((selector) => {
          if (restylesNativeInPaletteLooks(selector)) found.push({ line: rule.source?.start?.line ?? 0, selector });
        });
      }).processSync(text);
  });
  return found;
}

const where = (file: string, line: number, selector: Selector): string =>
  `src/${relative(SRC, file)}:${line}: ${String(selector).trim().replace(/\s+/g, ' ')}`;

describe('palette themes are drawn only by the skin engine', () => {
  const skin = join(SRC, 'platforms/codeforces/skin');
  const nativeRestyling = (file: string): string[] =>
    nativeRestylingSelectors(readFileSync(file, 'utf8')).map(({ line, selector }) => where(file, line, selector));

  it('leaves restyling Codeforces under html.oc-skin or html[data-oc-ds] to the skin engine', () => {
    const offenders = cssFiles(SRC)
      .filter((file) => !file.startsWith(skin + '/') && !EXEMPT[relative(SRC, file)])
      .flatMap(nativeRestyling);
    expect(offenders).toEqual([]);
  });

  it('lists only exemptions that still restyle Codeforces in palette looks', () => {
    const stale = Object.keys(EXEMPT).filter((path) => nativeRestyling(join(SRC, path)).length === 0);
    expect(stale).toEqual([]);
  });

  it('flags a palette rule that leads out of an own element to a sibling, or that sits nested in a palette rule', () => {
    const flagged = (css: string): number => nativeRestylingSelectors(css).length;
    expect(flagged('html[data-oc-ds] .oc-x ~ .datatable { color: red }')).toBe(1);
    expect(flagged('html[data-oc-ds] { .datatable { color: red } }')).toBe(1);
    expect(flagged('html.oc-skin { --x: 1; & .datatable { color: red } }')).toBe(1);
    expect(flagged('html[data-oc-ds] .oc-x > .datatable { color: red }')).toBe(0);
    expect(flagged('html[data-oc-ds] { --x: 1; .oc-x { color: red } }')).toBe(0);
  });
});
