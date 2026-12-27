import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

const FOCUSED = ':not(.oc-aside-all)';

/** The selectors of the rules of contest-list.css that set `property` to `value`. */
function selectorsWith(property: string, value: string): string[] {
  const found: string[] = [];
  postcss.parse(readFileSync(join(import.meta.dirname, 'contest-list.css'), 'utf8')).walkDecls(property, (node) => {
    if (node.value === value && node.parent?.type === 'rule') found.push(...node.parent.selectors);
  });
  return found;
}

describe('the aside of the Contests page', () => {
  // The drawn result is checked by tools/lab/checks/aside-top.js.
  it('has no line over its first box in every state in which Lineup leaves the attention box out', () => {
    const states = (part: string, selectors: readonly string[]): string[] =>
      selectors
        .flatMap((selector) => (selector.includes(part) ? selector.split(/\s/)[0]!.replace(FOCUSED, '') : []))
        .toSorted();
    const hidden = selectorsWith('display', 'none');
    const boxes = [...states(':--oc-contest-repeated-box', hidden), ...states(':--oc-contest-attention-box', hidden)];
    expect(boxes).toHaveLength(2);
    const lineless = selectorsWith('border-top', '0');
    expect(states(':--oc-contest-aside-lead', lineless)).toEqual(boxes.toSorted());
    expect(states(':--oc-contest-focused-lead', lineless)).toEqual(boxes.toSorted());
  });
});
