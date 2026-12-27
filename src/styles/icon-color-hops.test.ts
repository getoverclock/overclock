import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import postcss, { type Rule } from 'postcss';
import selectorParser from 'postcss-selector-parser';

const SRC = join(import.meta.dirname, '..');
const ICON_PAINT = /^(color|stroke|fill|opacity)$/;

const ICON_CONTROLS: { pattern: RegExp; reason: string }[] = [
  { pattern: /^\.oc-account(?![\w-])/, reason: 'the top bar account button is the control' },
  { pattern: /^\.oc-barmenu__item(?![\w-])/, reason: 'a top bar menu item is the control' },
  { pattern: /^\.oc-head__scope(?![\w-])/, reason: 'a page head scope switch is the control' },
  { pattern: /^\.oc-tab(?![\w-])/, reason: 'a tab is the control' },
  { pattern: /^\.oc-pc-btn(?![\w-])/, reason: 'a profile toggle button is the control' },
];

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith('.css') && !entry.name.endsWith('.generated.css') ? [path] : [];
  });
}

const isIcon = (node: selectorParser.Node): boolean =>
  (node.type === 'class' && (node.value === 'oc-ico' || node.value === 'oc-icon')) ||
  (node.type === 'tag' && node.value === 'svg');

interface IconHop {
  where: string;
  selector: string;
  container: string;
}

/** Selectors that paint an icon through a descendant hop: `.box .oc-ico`, not `.box > .oc-ico`. */
function iconHops(css: string, where: string): IconHop[] {
  const hops: IconHop[] = [];
  postcss.parse(css).walkRules((rule: Rule) => {
    if (!rule.nodes.some((node) => node.type === 'decl' && ICON_PAINT.test(node.prop))) return;
    for (const selector of rule.selectors) {
      selectorParser((root) => {
        root.each((sel) => {
          const nodes = sel.nodes;
          const lastCombinator = nodes.findLastIndex((node) => node.type === 'combinator');
          if (lastCombinator < 0) return;
          if (!nodes.slice(lastCombinator + 1).some(isIcon)) return;
          if ((nodes[lastCombinator]?.value ?? '').trim() !== '') return;
          const before = nodes.slice(0, lastCombinator);
          const start = before.findLastIndex((node) => node.type === 'combinator') + 1;
          hops.push({ where, selector: selector.trim(), container: before.slice(start).join('').trim() });
        });
      }).processSync(selector);
    }
  });
  return hops;
}

function hopsInSource(): IconHop[] {
  return [join(SRC, 'styles'), join(SRC, 'platforms')].flatMap(cssFiles).flatMap((file) => {
    const css = readFileSync(file, 'utf8');
    return iconHops(css, `src/${relative(SRC, file)}`);
  });
}

const allowed = (hop: IconHop) => ICON_CONTROLS.some(({ pattern }) => pattern.test(hop.container));

describe('icon colors', () => {
  it('paint an icon only from the control that holds it or through a child combinator', () => {
    const offenders = hopsInSource()
      .filter((hop) => !allowed(hop))
      .map((hop) => `${hop.where}: ${hop.selector}`);
    expect(offenders).toEqual([]);
  });

  it('lists only controls that still paint their own icons', () => {
    const containers = hopsInSource().map((hop) => hop.container);
    const unused = ICON_CONTROLS.filter(({ pattern }) => !containers.some((c) => pattern.test(c))).map(({ pattern }) =>
      String(pattern),
    );
    expect(unused).toEqual([]);
  });

  it('catches a card rule that would dim the icon inside a button in the card foot', () => {
    const css = '.oc-hovercard__foot .oc-ico { color: var(--site-text-3); }';
    expect(iconHops(css, 'probe').filter((hop) => !allowed(hop))).toHaveLength(1);
    expect(iconHops('.oc-hovercard__line > .oc-ico { color: red; }', 'probe')).toEqual([]);
  });
});
