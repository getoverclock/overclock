import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss, { type AtRule, type Rule } from 'postcss';

const NARROW_WINDOW = ['@media (width < 768px)', '@container oc-main (width < 640px)'];
const SHEETS = {
  '../skin/kit/table.css': [
    ':--oc-table-problem-columns-row::before',
    ':--oc-table-problem-columns-count-in-round::after',
  ],
  '../features/problem-lists/problem-lists.css': ['table.problems[data-oc-problem-columns] .oc-incontest-line'],
};

/** The conditions around a rule, from the outside in. */
function conditions(rule: Rule): string[] {
  const found: string[] = [];
  for (let at: Rule['parent'] = rule.parent; at?.type === 'atrule'; at = (at as AtRule).parent) {
    const { name, params } = at as AtRule;
    found.unshift(`@${name} ${params}`);
  }
  return found;
}

describe('the problem list of a contest in a narrow window', () => {
  it.each(Object.entries(SHEETS))('has low rows of its own, which no wider window gets: %s', (path, selectors) => {
    const sheet = postcss.parse(readFileSync(join(import.meta.dirname, path), 'utf8'));
    for (const selector of selectors) {
      const places: string[][] = [];
      sheet.walkRules((rule) => {
        if (rule.selectors.includes(selector)) places.push(conditions(rule));
      });
      expect(places, selector).toContainEqual(NARROW_WINDOW);
    }
  });

  it('starts its second and third line only there', () => {
    const sheet = postcss.parse(readFileSync(join(import.meta.dirname, 'kit/table.css'), 'utf8'));
    const places: string[][] = [];
    sheet.walkRules(/problem-columns-(?:row::(?:before|after)|count-in-round)/, (rule) => {
      places.push(conditions(rule));
    });
    expect(places.length).toBeGreaterThan(0);
    for (const place of places) expect(place).toEqual(NARROW_WINDOW);
  });
});
