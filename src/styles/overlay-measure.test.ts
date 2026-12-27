import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss, { type Rule } from 'postcss';

const SRC = join(import.meta.dirname, '..');

const read = (path: string): string => readFileSync(join(SRC, path), 'utf8');

/** Custom properties a rule sets, as a name to value map. */
function propertiesOf(css: string, selector: string): Map<string, string> {
  const found = new Map<string, string>();
  postcss.parse(css).walkRules((rule: Rule) => {
    if (!rule.selectors.includes(selector)) return;
    rule.walkDecls((declaration) => {
      found.set(declaration.prop, declaration.value);
    });
  });
  return found;
}

const NARROW_MEASURE_TOKENS = [
  ...propertiesOf(
    read('platforms/codeforces/skin/systems/_defaults-reading.css'),
    ":--oc-root[data-oc-reading='narrow']",
  ).keys(),
];

function sourceFiles(dir: string): string[] {
  return readdirSync(join(SRC, dir), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .map((file) => join(dir, file));
}

describe('overlays own their measure', () => {
  it('reads the narrow measure tokens', () => {
    expect(NARROW_MEASURE_TOKENS).toContain('--oc-statement-measure');
  });

  it.each(['dialog', 'div[popover]', '.oc-note'])('%s resets every narrow measure token to none', (root) => {
    const reset = propertiesOf(read('styles/components.css'), root);
    for (const token of NARROW_MEASURE_TOKENS) expect([token, reset.get(token)]).toEqual([token, 'none']);
  });

  it("resets every narrow measure token on Codeforces' own popups", () => {
    const reset = propertiesOf(read('platforms/codeforces/skin/kit/dialog.css'), ':--oc-dialog');
    for (const token of NARROW_MEASURE_TOKENS) expect([token, reset.get(token)]).toEqual([token, 'none']);
  });

  it('builds every popover on a div, so the reset reaches it', () => {
    const offenders = sourceFiles('platforms').flatMap((file) =>
      [...read(file).matchAll(/el\(\s*'(\w+)',\s*\{[^}]*\bpopover:/g)]
        .filter((match) => match[1] !== 'div')
        .map((match) => `${file}: ${match[1]}`),
    );
    expect(offenders).toEqual([]);
  });
});
