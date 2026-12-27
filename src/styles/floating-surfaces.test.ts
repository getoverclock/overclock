import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import postcss, { type Rule } from 'postcss';

import { PALETTE_THEMES } from '@/themes/palette-themes';

const SRC = join(import.meta.dirname, '..');
const THEMES = join(SRC, 'platforms/codeforces/themes');
const SYSTEMS = join(SRC, 'platforms/codeforces/skin/systems');

/** The last compound of a selector names a floating layer: a popover, a dialog, a card, a menu or a picker panel. */
const FLOATING_SUBJECT =
  /(\[popover\]|:popover-open|\bdialog(?![\w-])|\.oc-(hovercard|menu|popover|tooltip|palette|barmenu|sheet|dialog|tagpop|tabs-pop|lang-pop|loc-panel)(?![\w-])|picker__panel(?![\w-])|:--oc-[\w-]*(dialog|dialog-card|dialog-frame|popup|menu|popover|dropdown|custom-list|bell-panel|toast)(?![\w-]))[^\s>+~]*$/;
/** A state or a part of the layer, not the layer itself. */
const NOT_THE_SURFACE =
  /:(hover|active|focus|focus-visible|checked|disabled)|::|__(item|row|option|head|foot|link|section|group)|\[aria-(selected|current|checked)/;
/** A value that lets the page show through: an alpha, transparency, or a tint meant for fills inside a surface. */
const SEE_THROUGH =
  /transparent|\/\s*[\d.]+%?\s*\)|#[\da-f]{8}\b|#[\da-f]{4}\b|rgba\(|hsla\(|--[\w-]*-soft\b|--site-(glass|bar|glow|shine|selected)\b/i;

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith('.css') && !entry.name.endsWith('.generated.css') ? [path] : [];
  });
}

type Scope = Map<string, string>;

function declare(scope: Scope, file: string, selectorMatches: (selector: string) => boolean): void {
  postcss.parse(readFileSync(file, 'utf8')).walkRules((rule: Rule) => {
    if (rule.parent?.type === 'atrule') return;
    if (!rule.selectors.some(selectorMatches)) return;
    rule.walkDecls(/^--/, (decl) => {
      scope.set(decl.prop, decl.value);
    });
  });
}

/** Every value `value` can take once its var() chain is followed, fallbacks included. */
function expand(value: string, scope: Scope, seen = new Set<string>()): string[] {
  const out = [value];
  for (const match of value.matchAll(/var\((--[\w-]+)/g)) {
    const name = match[1] ?? '';
    if (seen.has(name)) continue;
    seen.add(name);
    out.push(name);
    const next = scope.get(name);
    if (next !== undefined) out.push(...expand(next, scope, seen));
  }
  return out;
}

function floatingSurfaces(): { where: string; selector: string; value: string }[] {
  const files = [join(SRC, 'styles'), join(SRC, 'platforms')].flatMap(cssFiles);
  const found: { where: string; selector: string; value: string }[] = [];
  for (const file of files) {
    if (file.startsWith(SYSTEMS)) continue;
    postcss.parse(readFileSync(file, 'utf8')).walkDecls(/^background(-color)?$/, (decl) => {
      const rule = decl.parent;
      if (rule?.type !== 'rule') return;
      for (const selector of rule.selectors) {
        const subject = selector.trim();
        if (!FLOATING_SUBJECT.test(subject) || NOT_THE_SURFACE.test(subject.split(/[\s>+~]+/).pop() ?? '')) continue;
        found.push({
          where: `src/${relative(SRC, file)}:${String(decl.source?.start?.line)}`,
          selector: subject,
          value: decl.value,
        });
      }
    });
  }
  return found;
}

const classic: Scope = new Map();
declare(classic, join(THEMES, 'site-tokens.css'), (s) => s === 'html');
declare(classic, join(SRC, 'styles/tokens.css'), (s) => s === 'html:not([data-oc-theme])');

function paletteScope(themeId: string, dark: boolean): Scope {
  const scope: Scope = new Map();
  declare(scope, join(THEMES, 'site-tokens.css'), (s) => s === 'html');
  for (const file of cssFiles(SYSTEMS)) declare(scope, file, () => true);
  declare(scope, join(THEMES, 'color-roles.generated.css'), (s) => s === 'html[data-oc-theme]');
  if (dark)
    declare(scope, join(THEMES, 'color-roles.generated.css'), (s) => s === "html[data-oc-theme][data-oc-mode='dark']");
  declare(scope, join(THEMES, 'palette-themes.generated.css'), (s) => s === `html[data-oc-theme='${themeId}']`);
  return scope;
}

describe('floating surfaces', () => {
  const surfaces = floatingSurfaces();

  it('are found: popovers, cards, menus, dialogs and picker panels', () => {
    expect(surfaces.length).toBeGreaterThanOrEqual(15);
    expect(surfaces.some((surface) => surface.selector.includes('oc-hovercard'))).toBe(true);
  });

  it('draw an opaque background in Classic', () => {
    const seeThrough = surfaces
      .filter((surface) => expand(surface.value, classic).some((part) => SEE_THROUGH.test(part)))
      .map((surface) => `${surface.where} ${surface.selector}: ${surface.value}`);
    expect(seeThrough).toEqual([]);
  });

  it.each(PALETTE_THEMES.map((theme) => [theme.id, theme.kind === 'dark'] as const))(
    '%s: draw an opaque background',
    (themeId, dark) => {
      const scope = paletteScope(themeId, dark);
      const seeThrough = surfaces
        .filter((surface) => expand(surface.value, scope).some((part) => SEE_THROUGH.test(part)))
        .map((surface) => `${surface.where} ${surface.selector}: ${surface.value}`);
      expect(seeThrough).toEqual([]);
    },
  );
});
