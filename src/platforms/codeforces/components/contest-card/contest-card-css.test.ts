import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

describe('the result links of the contest list', () => {
  it('set their colour above the dark blue Codeforces gives a:link and a:visited', () => {
    const colored: string[] = [];
    postcss.parse(readFileSync(join(import.meta.dirname, 'contest-card.css'), 'utf8')).walkDecls('color', (node) => {
      if (node.parent?.type === 'rule') colored.push(...node.parent.selectors);
    });
    const own = colored.filter((selector) => selector.startsWith('.oc-contest-change'));
    expect(own).toContain('.oc-contest-change:not([data-change])');
    // One class alone loses to `a:link`, which has a type and a pseudo-class.
    expect(own).not.toContain('.oc-contest-change');
  });
});
