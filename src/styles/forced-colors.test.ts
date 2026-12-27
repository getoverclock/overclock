import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss, { type AtRule, type Rule } from 'postcss';

const CONTROL = /\.oc-(?:switch|checkbox|segmented|seg-btn|seg|menu__item)(?![\w-])/;
const STATE = /:checked|:indeterminate|\[aria-(?:pressed|checked)='true'\]|\[aria-current='page'\]|\.is-on/;
const SYSTEM_COLOR = /^(?:Highlight|HighlightText|ButtonText|Canvas|CanvasText)$/;

/** The background of every selector of these controls that shows a state, in a contrast theme or outside of one. */
function stateFills(inContrastTheme: boolean): Map<string, string> {
  const fills = new Map<string, string>();
  postcss.parse(readFileSync(join(import.meta.dirname, 'components.css'), 'utf8')).walkRules((rule: Rule) => {
    const parent = rule.parent?.type === 'atrule' ? (rule.parent as AtRule) : null;
    if ((parent?.params ?? '').includes('forced-colors') !== inContrastTheme) return;
    rule.walkDecls('background', ({ value }) => {
      for (const selector of rule.selectors) {
        if (CONTROL.test(selector) && STATE.test(selector)) fills.set(selector, value);
      }
    });
  });
  return fills;
}

describe('switches, checkboxes, chosen options and menu checks in a contrast theme of the system', () => {
  it('fill every state that they fill elsewhere with a system color, which the browser keeps', () => {
    const elsewhere = [...stateFills(false).keys()];
    const inContrastTheme = stateFills(true);
    expect(elsewhere.length).toBeGreaterThan(5);
    expect(elsewhere.filter((selector) => !SYSTEM_COLOR.test(inContrastTheme.get(selector) ?? ''))).toEqual([]);
  });
});
