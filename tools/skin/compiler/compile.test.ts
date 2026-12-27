import { parseCatalog } from './catalog';
import { compileStylesheet, splitGamut } from './compile';
import { expandSelector } from './expand';
import { specificityOf } from './specificity';
import { ROOT_ID_PREFIX } from './win';

const catalog = parseCatalog([
  {
    component: 'button',
    css: `
      /* The one button family. */
      @custom-selector :--oc-button input[type="submit"], .oc-btn;
      @custom-selector :--oc-button-primary .oc-btn-primary;
    `,
  },
  {
    component: 'table',
    css: `
      @custom-selector :--oc-table .datatable table, table.problems;
      @custom-selector :--oc-table-cell .datatable td, #pageContent table.problems td;
      @custom-selector :--oc-data :--oc-table, :--oc-table-cell;
    `,
  },
]);
const kit = { kind: 'kit' } as const;
const expand = (selector: string): string[] => expandSelector(selector, catalog, kit, ROOT_ID_PREFIX);

/** The weight of a compiled selector: its own specificity, with the padding inside :not() counted as written. */
const weight = (selector: string): string => specificityOf(selector).join(',');

describe('parseCatalog', () => {
  it('resolves names that list other names', () => {
    expect(catalog.get(':--oc-data')?.selectors).toEqual([
      '.datatable table',
      'table.problems',
      '.datatable td',
      '#pageContent table.problems td',
    ]);
    expect(catalog.get(':--oc-table')?.component).toBe('table');
  });

  it('rejects selector shapes that restyle the whole page or test every element', () => {
    expect(() => parseCatalog([{ component: 'x', css: '@custom-selector :--oc-a body:has(> hr) h3;' }])).toThrow(
      /page container/,
    );
    expect(() => parseCatalog([{ component: 'x', css: '@custom-selector :--oc-a .a :is(.b, .c);' }])).toThrow(
      /only inside :is\(\)/,
    );
    expect(() => parseCatalog([{ component: 'x', css: "@custom-selector :--oc-a [class^='_Frame_'];" }])).not.toThrow();
  });

  it('rejects anything but definitions, duplicates and unknown names', () => {
    expect(() => parseCatalog([{ component: 'x', css: '.a { color: red; }' }])).toThrow(/only @custom-selector/);
    expect(() =>
      parseCatalog([{ component: 'x', css: '@custom-selector :--oc-a .a; @custom-selector :--oc-a .b;' }]),
    ).toThrow(/twice/);
    expect(() => parseCatalog([{ component: 'x', css: '@custom-selector :--oc-a :--oc-missing;' }])).toThrow(/unknown/);
    expect(() =>
      parseCatalog([{ component: 'x', css: '@custom-selector :--oc-a :--oc-b; @custom-selector :--oc-b :--oc-a;' }]),
    ).toThrow(/circle/);
  });
});

describe('expandSelector', () => {
  it('writes one plain selector per raw selector, with no :where() around the subject', () => {
    const result = expand(':--oc-button:hover');
    expect(result).toHaveLength(2);
    expect(result[0]).toMatch(/^html\[data-oc-ds\]:not\([^)]*\) input\[type="submit"\]:hover$/);
    expect(result[1]).toMatch(/ \.oc-btn:hover$/);
    expect(result.join()).not.toContain(':where');
  });

  it('gives every raw selector of a name the same weight', () => {
    const weights = new Set([...expand(':--oc-table-cell'), ...expand(':--oc-button')].map(weight));
    expect(weights.size).toBe(1);
  });

  it('keeps what the author wrote on top of the name weight', () => {
    const [plain] = expand(':--oc-button');
    const [hover] = expand(':--oc-button:hover');
    const [inTable] = expand(':--oc-table :--oc-button');
    const order = (selector: string | undefined): number => {
      const [ids, classes, types] = specificityOf(selector ?? '');
      return ids * 10_000 + classes * 100 + types;
    };
    expect(order(hover)).toBeGreaterThan(order(plain));
    expect(order(inTable)).toBeGreaterThan(order(hover));
  });

  it('multiplies out names in ancestor position', () => {
    expect(expand(':--oc-table :--oc-button')).toHaveLength(4);
  });

  it('starts at the html element for the root name and keeps the guard', () => {
    expect(expand(':--oc-root')[0]).toBe('html[data-oc-ds]:not(#_#_)');
    expect(expand(':--oc-root.oc-clean :--oc-button-primary::before')[0]).toMatch(
      /^html\[data-oc-ds\]:not\([^)]*\)\.oc-clean \.oc-btn-primary::before$/,
    );
  });

  it('scopes a design system file to its own system and above the kit', () => {
    const [system] = expandSelector(':--oc-button', catalog, { kind: 'system', id: 'rail' }, ROOT_ID_PREFIX);
    expect(system).toContain('html[data-oc-ds="rail"]');
    expect(specificityOf(system ?? '')[0]).toBe(specificityOf(expand(':--oc-button')[0] ?? '')[0] + 1);
  });

  it('matches names inside other pseudo-classes in place', () => {
    expect(expand(':--oc-button:not(:--oc-button-primary)')[1]).toMatch(/\.oc-btn:not\(:where\(\.oc-btn-primary\)\)$/);
  });

  it('rejects unknown names and names combined with a tag', () => {
    expect(() => expand(':--oc-nope')).toThrow(/unknown/);
    expect(() => expand('td:--oc-button')).toThrow(/tag/);
  });
});

describe('compileStylesheet', () => {
  const compile = (css: string): string => compileStylesheet(css, { catalog, scope: kit, file: 'kit/test.css' });

  it('forces paint and box properties and leaves script-owned ones alone', () => {
    const out = compile(
      ':--oc-button-primary { color: var(--site-text); display: flex; --oc-x: 1px; padding: 0 4px; opacity: 0.5; transition: color 1s; }',
    );
    expect(out).toContain('color: var(--site-text) !important');
    expect(out).toContain('padding: 0 4px !important');
    expect(out).toContain('display: flex;');
    expect(out).toContain('--oc-x: 1px;');
    expect(out).toContain('opacity: 0.5;');
    expect(out).toContain('transition: color 1s;');
  });

  it('leaves the place of an anchored layer normal, so its fallbacks can turn it', () => {
    expect(compile(':--oc-button-primary { position-area: block-end; }')).toContain('position-area: block-end;');
  });

  it('refuses hand-written !important, nesting and definitions outside the catalog', () => {
    expect(() => compile(':--oc-button { margin: 0 !important; }')).toThrow(
      /kit\/test\.css:1: do not write !important/,
    );
    expect(() => compile(':--oc-button { &:hover { margin: 0; } }')).toThrow(/nested/);
    expect(() => compile('@custom-selector :--oc-x .x;')).toThrow(/catalog only/);
  });

  it('refuses a name that tests the style attribute when a rule puts it above the subject', () => {
    const tags = parseCatalog([
      { component: 'tag', css: "@custom-selector :--oc-tag-row-list table.problems td > div[style*='float: right'];" },
    ]);
    const compileTags = (css: string): string =>
      compileStylesheet(css, { catalog: tags, scope: kit, file: 'kit/tag.css' });
    expect(compileTags(':--oc-tag-row-list { margin: 0; }')).toContain("div[style*='float: right']");
    expect(() => compileTags(':--oc-tag-row-list > a { margin: 0; }')).toThrow(/test of the style attribute above/);
  });

  it('leaves keyframes untouched', () => {
    const out = compile('@keyframes oc-spin { to { rotate: 1turn; opacity: 0.5; } }');
    expect(out).toBe('@keyframes oc-spin { to { rotate: 1turn; opacity: 0.5; } }');
  });

  it('moves the wide gamut value under a color-gamut query', () => {
    const srgb = 'color-mix(in srgb, var(--site-ok) 80%, var(--site-text))';
    const wide = 'color-mix(in display-p3, var(--site-ok) 80%, var(--site-text))';
    const out = compile(
      `:--oc-root { --site-ok-strong: oc-gamut(${srgb}, ${wide}); }\n:--oc-button-primary { color: oc-gamut(${srgb}, ${wide}); }`,
    );
    expect(out).toContain(`--site-ok-strong: ${srgb};`);
    expect(out).toMatch(
      /@media \(color-gamut: p3\) \{\s*html\[data-oc-ds\]:not\(#_#_\) \{\s*--site-ok-strong: color-mix\(in display-p3/,
    );
    expect(out).toContain(`color: ${wide} !important`);
  });

  it('refuses anything that would tie the skin to one theme', () => {
    expect(() => compile(':--oc-button { color: #fff; }')).toThrow(/literal color/);
    expect(() => compile(':--oc-button { border: 1px solid rgb(0 0 0 / 10%); }')).toThrow(/literal color/);
    expect(() => compile(':--oc-button { background: white; }')).toThrow(/literal color/);
    expect(() => compile(':--oc-root.oc-theme-dark :--oc-button { margin: 0; }')).toThrow(/cannot name a theme/);
    expect(() => compile(":--oc-root[data-oc-theme='nord'] :--oc-button { margin: 0; }")).toThrow(
      /cannot name a theme/,
    );
    const mixed =
      ':--oc-button { background: color-mix(in oklab, var(--site-text) 8%, transparent) url("/themes/white.png"); }';
    expect(compile(mixed)).toContain('color-mix');
    expect(compile(':--oc-root { --oc-shadow-ink: oklch(from var(--site-bg) calc(l * 0.2) c h); }')).toContain(
      'from var(--site-bg)',
    );
  });

  it('refuses raw Codeforces names outside the catalog', () => {
    expect(() => compile(':--oc-table .dark { margin: 0; }')).toThrow(
      /\.dark: raw Codeforces names belong in the catalog/,
    );
    expect(() => compile('#sidebar :--oc-button { margin: 0; }')).toThrow(/#sidebar/);
    expect(compile(':--oc-table td.oc-reveal > a:first-child { margin: 0; }')).toContain(
      'td.oc-reveal > a:first-child',
    );
  });

  it('allows a light or dark branch only in a design system file, with its reason, and reports it', () => {
    const source =
      "/* mode: a bitmap cannot take a color role. */\n:--oc-root[data-oc-mode='dark'] { --oc-bitmap-filter: invert(1); }";
    expect(() => compile(source)).toThrow(/kit rule cannot branch on data-oc-mode/);
    const branches: { reason: string }[] = [];
    const options = { catalog, scope: { kind: 'system', id: 'rail' } as const, file: 'systems/slab.css' };
    compileStylesheet(source, { ...options, onModeBranch: (branch) => branches.push(branch) });
    expect(branches).toEqual([expect.objectContaining({ reason: 'a bitmap cannot take a color role.' })]);
    expect(() =>
      compileStylesheet(":--oc-root[data-oc-mode='dark'] { --oc-x: 1; }", {
        ...options,
        onModeBranch: () => undefined,
      }),
    ).toThrow(/needs a comment/);
  });
});

describe('splitGamut', () => {
  it('splits calls with nested functions and keeps the rest of the value', () => {
    expect(splitGamut('1px solid oc-gamut(rgb(1 2 3), color(display-p3 0 0.1 0.2))')).toEqual({
      srgb: '1px solid rgb(1 2 3)',
      wide: '1px solid color(display-p3 0 0.1 0.2)',
    });
    expect(splitGamut('var(--site-text)')).toBeNull();
    expect(() => splitGamut('oc-gamut(var(--site-text))')).toThrow(/two values/);
  });
});
