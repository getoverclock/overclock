import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

import { themeRankColors } from '@/platforms/codeforces/ranks';
import { PALETTE_THEMES } from '@/themes/palette-themes';

import { buildColorRolesStylesheet, buildPaletteStylesheet } from './palette-css';

describe('palette theme stylesheet', () => {
  const css = buildPaletteStylesheet(PALETTE_THEMES);

  const roles = buildColorRolesStylesheet();

  it('is up to date: run `pnpm generate:themes` after changing a theme', () => {
    expect(readFileSync(join(import.meta.dirname, 'palette-themes.generated.css'), 'utf8')).toBe(css);
    expect(readFileSync(join(import.meta.dirname, 'color-roles.generated.css'), 'utf8')).toBe(roles);
  });

  it('gives the solid page color under the scrim the same color and strength as the scrim, in both modes', () => {
    const scrims = [...roles.matchAll(/--site-scrim: oklch\((.+) \/ (\d+%)\);/g)].map(([, ink, share]) => [ink, share]);
    const pages = [
      ...roles.matchAll(/--site-scrim-page: color-mix\(in srgb, oklch\((.+)\) (\d+%), var\(--site-bg\)\);/g),
    ];
    expect(scrims).toHaveLength(2);
    expect(pages.map(([, ink, share]) => [ink, share])).toEqual(scrims);
  });

  it('keeps derivation out of the theme blocks: themes only name their own values for derived roles', () => {
    expect(css).not.toContain('color-mix');
    expect(css).not.toMatch(/\b(?:lab|lch|oklab|hwb)\(|color\((?!display-p3)/);
    expect(css).toContain('--oc-theme-surface-2: #1f1d1b;');
    expect(roles).toContain('--site-surface-2: var(--oc-theme-surface-2, color-mix(');
  });

  it('writes one block per theme with its kind and base colors', () => {
    for (const theme of PALETTE_THEMES) {
      const block = new RegExp(`html\\[data-oc-theme='${theme.id}'\\] \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
      expect(block).toContain(`color-scheme: ${theme.kind};`);
      expect(block).toContain(`--site-bg: ${theme.colors.bg};`);
      expect(block).toContain(`--site-text-3: ${theme.colors.text3};`);
      expect(block).toContain(`--oc-rank-cyan: ${themeRankColors(theme).cyan.srgb};`);
      expect(css).toContain(`@media (color-gamut: p3) {\n  html[data-oc-vivid][data-oc-theme='${theme.id}'] {`);
      expect(css).toContain(`--oc-rank-cyan: ${themeRankColors(theme).cyan.p3};`);
    }
  });

  it("derives the shared roles once, with color-mix, and has no rule for Overclock's own components", () => {
    expect(roles.match(/^html\[data-oc-theme\] \{/gm)).toHaveLength(1);
    expect(roles).toContain('--site-hover: color-mix(in oklab, var(--site-text) 6%, transparent);');
    expect(roles).toContain("html[data-oc-theme][data-oc-mode='dark'] {");
    expect(roles).toContain('--rank-first: var(--oc-rank-first);');
    expect(roles).toContain('--syn-keyword: var(--site-syntax-keyword);');
    expect(roles).toContain('--site-knob: oklch(1 0 0);');
    for (const ownComponentRule of ['--ink:', '.oc-btn-primary', '.oc-k-'])
      expect(roles).not.toContain(ownComponentRule);
  });

  it('keeps theme text where it is printed, so a hostile theme adds no rule, selector or declaration', () => {
    const outline = (stylesheet: string): string[] => {
      const nodes: string[] = [];
      postcss.parse(stylesheet).walk((node) => {
        if (node.type === 'rule') nodes.push(`rule ${node.selector.replace(/'[^']*'/g, "'id'")}`);
        else if (node.type === 'decl') nodes.push(`decl ${node.prop}`);
        else if (node.type === 'atrule') nodes.push(`@${node.name} ${node.params}`);
        else nodes.push(node.type);
      });
      return nodes;
    };
    const nord = PALETTE_THEMES.find((theme) => theme.id === 'nord')!;
    const hostile = {
      ...nord,
      id: `user-x'"] body { display: none } html[a='`,
      name: 'x */ body { display: none } /*',
      colors: { ...nord.colors, line: '#000000;} body { display: none } html {' },
      overrides: { lineStrong: 'url(//x.test/a)' },
    };
    const clean = { ...nord, overrides: { lineStrong: nord.colors.line } };
    expect(outline(buildPaletteStylesheet([hostile]))).toEqual(outline(buildPaletteStylesheet([clean])));
    expect(buildPaletteStylesheet([hostile])).not.toContain('url(');
  });
});
