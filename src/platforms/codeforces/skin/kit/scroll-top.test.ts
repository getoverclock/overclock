import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss, { type AtRule, type Rule } from 'postcss';

const page = postcss.parse(readFileSync(join(import.meta.dirname, 'page.css'), 'utf8'));

function valueIn(parent: AtRule, selector: string, property: string): string | undefined {
  let value: string | undefined;
  parent.walkRules((rule: Rule) => {
    if (rule.selectors.includes(selector)) rule.walkDecls(property, (node) => void (value = node.value));
  });
  return value;
}

function atRule(name: string, params: string): AtRule | undefined {
  const found: AtRule[] = [];
  page.walkAtRules(name, (rule) => {
    if (rule.params === params) found.push(rule);
  });
  return found[0];
}

describe('the back to top button', () => {
  // The drawn page is checked by tools/lab/checks/tall-space.mts.
  it('is away in a window under 1200 px, also with the count of the bell', () => {
    const narrow = atRule('media', '(width < 1200px)');
    const away = atRule('keyframes', 'oc-scroll-top-away');
    expect(narrow && away).toBeDefined();
    for (const button of [':--oc-page-scroll-top', ':--oc-page-scroll-top[data-oc-unread]'])
      expect(valueIn(narrow!, button, 'animation')).toBe('oc-scroll-top-away 0s forwards');
    expect(valueIn(away!, 'to', 'visibility')).toBe('hidden');
  });
});
