import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

const STYLES = join(import.meta.dirname, '..', '..', '..', '..', 'styles');
const sheets = [
  ...readdirSync(import.meta.dirname)
    .filter((name) => name.endsWith('.css'))
    .map((name) => join(import.meta.dirname, name)),
  join(STYLES, 'tokens.css'),
];

describe('shadow tokens', () => {
  it.each(sheets)(
    'never uses "none" in %s, because a list such as "inset 0 0 0 1px line, none" is invalid',
    (sheet) => {
      const unusable: string[] = [];
      postcss.parse(readFileSync(sheet, 'utf8')).walkDecls(/^--(oc|site)-.*shadow/, (decl) => {
        if (decl.value.trim() === 'none') unusable.push(decl.prop);
      });
      expect(unusable).toEqual([]);
    },
  );
});
