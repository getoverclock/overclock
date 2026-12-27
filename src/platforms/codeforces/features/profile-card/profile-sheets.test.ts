import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

const CODEFORCES = join(import.meta.dirname, '..', '..');

/** The profile's own stylesheets. They load on every page, so a rule for a shared part must name the profile. */
const SHEETS = [
  'skin/kit/profile.css',
  'skin/kit/profile-cards.css',
  'features/profile-card/profile-card.css',
  'features/profile-insights/profile-insights.css',
];

it.each(SHEETS)('%s sets no shared part of every page without a profile container', (sheet) => {
  const bare: string[] = [];
  postcss.parse(readFileSync(join(CODEFORCES, sheet), 'utf8')).walkRules((rule) => {
    bare.push(
      ...rule.selectors.filter((selector) => /^(?:button|a)?\.oc-(?:chip|badge|button)(?![\w-])/.test(selector)),
    );
  });
  expect(bare).toEqual([]);
});

it('draws the emblem and the large type of a rank in one colour', () => {
  const css = readFileSync(join(CODEFORCES, 'skin/kit/profile.css'), 'utf8');
  for (const color of ['gray', 'green', 'cyan', 'blue', 'violet', 'orange', 'red']) {
    expect(css).toContain(`--oc-emblem-${color}: var(--oc-rank-display-${color});`);
    expect(css).toContain(`--oc-rank-type: var(--oc-rank-display-${color});`);
  }
});
