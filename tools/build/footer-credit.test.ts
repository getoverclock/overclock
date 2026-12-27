import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

import { REPO_DIR } from '../lab/paths';
import { compileSkin } from '../skin/compiler/build';
import { LOGO_KIT_FILE } from './store-logo';

const SOURCE = join(REPO_DIR, 'src', 'platforms', 'codeforces');
const HIDES = /^(?:display:none|visibility:hidden|visibility:collapse|opacity:0|content-visibility:hidden)$/;

/** Rules that would hide Codeforces' footer, or a part of it that is not a separate control. */
function rulesThatHideTheFooter(css: string): string[] {
  const found: string[] = [];
  postcss.parse(css).walkRules((rule) => {
    const names = rule.selectors.filter((selector) => /#footer(?![\w-])[^\s>+~]*$/.test(selector));
    if (names.length === 0) return;
    rule.walkDecls((declaration) => {
      if (HIDES.test(`${declaration.prop}:${declaration.value.trim()}`))
        found.push(`${names[0] ?? ''}: ${declaration.prop}`);
    });
  });
  return found;
}

describe("Codeforces' footer, which names its author", () => {
  it('sees a rule that hides it', () => {
    expect(rulesThatHideTheFooter('html[data-oc-ds] #footer { display: none !important }')).toHaveLength(1);
  });

  // It compiles the whole skin twice, which is slow while other builds share the machine.
  it.each([
    ['the full build', []],
    ['the store build', [LOGO_KIT_FILE]],
  ])(
    'stays visible in every theme of %s',
    (_, leaveOut) => {
      for (const [file, css] of compileSkin(join(SOURCE, 'skin'), { leaveOut }).files) {
        if (file.endsWith('.css')) expect([file, rulesThatHideTheFooter(css)]).toEqual([file, []]);
      }
    },
    30_000,
  );

  it("stays visible under the features' own stylesheets, except in Zen mode, which the user turns on per page", () => {
    for (const file of globSync('{features,themes,components}/**/*.css', { cwd: SOURCE })) {
      if (file.endsWith('zen-mode.css')) continue;
      expect([file, rulesThatHideTheFooter(readFileSync(join(SOURCE, file), 'utf8'))]).toEqual([file, []]);
    }
  });
});
