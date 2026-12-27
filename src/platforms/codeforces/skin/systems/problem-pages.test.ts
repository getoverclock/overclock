import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

const SKIN = join(import.meta.dirname, '..');

/** The value `property` has in the rule of a skin sheet whose selector list holds `selector`. */
function declared(sheet: string, selector: string, property: string): string | undefined {
  let value: string | undefined;
  postcss.parse(readFileSync(join(SKIN, sheet), 'utf8')).walkRules((rule) => {
    if (rule.parent?.type === 'atrule' || !rule.selectors.includes(selector)) return;
    rule.each((node) => {
      if (node.type === 'decl' && node.prop === property) value = node.value;
    });
  });
  return value;
}

const reading = (name: string): string | undefined => declared('systems/_defaults-reading.css', ':--oc-root', name);

describe('problem pages and lists (D123)', () => {
  it('starts the statement on the top line of the aside', () => {
    expect(declared('kit/problem.css', ':--oc-problem-typography', 'margin')).toBe('0');
    expect(declared('kit/problem.css', ':--oc-problem-statement', 'margin')).toBe('0');
  });

  it('starts the code of a sample with several tests under the title of its block', () => {
    expect(reading('--oc-sample-gutter')).toBe('var(--oc-sample-edge)');
    expect(reading('--oc-sample-edge')).toBe(reading('--oc-code-head-padding')?.split(' ').at(-1));
  });

  it('keeps 12 px between the rows of the head and under every heading of a statement', () => {
    expect(reading('--oc-statement-head-gap')).toBe('12px');
    expect(reading('--oc-samples-label-gap')).toBe('12px');
    expect(declared('kit/problem.css', ':--oc-problem-section-title', 'margin')).toBe(
      'var(--oc-space-8) 0 var(--oc-space-3)',
    );
  });

  it('leaves the free width of a filter bar before its tools, never between two filters', () => {
    expect(declared('kit/filter-bar.css', '.oc-filter-bar__extras', 'flex')).toBe('none');
    expect(declared('kit/filter-bar.css', '.oc-filter-bar__tools', 'margin-inline-start')).toBe('auto');
  });

  it('gives every solver count of a problem list one width, so its icon has one place', () => {
    const link = ':--oc-table-count-link-in-list';
    expect(declared('kit/table.css', link, 'min-width')).toBe('var(--oc-table-count-width)');
    expect(declared('kit/table.css', `${link} > .oc-ico`, 'margin-right')).toBe('auto');
  });

  it('gives the head of the solver counts the width of its counts, so the column stands before the first one', () => {
    expect(declared('kit/table.css', ':--oc-table-count-head-in-list', 'min-width')).toBe(
      'calc(var(--oc-table-count-width) + 2 * var(--oc-space-3))',
    );
  });

  it('keeps a problem row 40 px high: the peek button sits on the line of the name', () => {
    expect(declared('kit/table.css', ':--oc-table-name-cell .oc-row-tools > .oc-button--xs', 'vertical-align')).toBe(
      'top',
    );
  });

  it('clips the separator of a page head whose tabs wrapped to a second line', () => {
    expect(declared('kit/tabs.css', '.oc-head', 'overflow-x')).toBe('clip');
    expect(declared('kit/tabs.css', '.oc-head__sep', 'background')).toBeUndefined();
  });
});
