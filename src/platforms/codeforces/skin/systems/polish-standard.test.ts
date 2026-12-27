import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

const SKIN = join(import.meta.dirname, '..');
const STYLES = join(SKIN, '..', '..', '..', 'styles');

/** The value `property` has in the last rule of `file` whose selector list holds `selector`. */
function declared(file: string, selector: string, property: string): string | undefined {
  let value: string | undefined;
  postcss.parse(readFileSync(file, 'utf8')).walkRules((rule) => {
    if (rule.parent?.type === 'atrule' || !rule.selectors.includes(selector)) return;
    rule.each((node) => {
      if (node.type === 'decl' && node.prop === property) value = node.value;
    });
  });
  return value;
}

const token = (sheet: string, name: string): string | undefined =>
  declared(join(SKIN, 'systems', sheet), ':--oc-root', name);
const kit = (sheet: string, selector: string, property: string): string | undefined =>
  declared(join(SKIN, 'kit', sheet), selector, property);
const classic = (name: string): string | undefined =>
  declared(join(STYLES, 'tokens.css'), 'html:not([data-oc-theme])', name);

describe('the polish standard (D120)', () => {
  it('S2: the page head is 24 px above the first block, with or without an aside', () => {
    expect(token('_defaults.css', '--oc-head-gap')).toBe('var(--oc-space-6)');
    expect(kit('page.css', ':--oc-root:not(.oc-aside-all) :--oc-page-columns-aside-empty', 'row-gap')).toBeUndefined();
    expect(kit('page.css', ':--oc-root:not(.oc-aside-all) :--oc-page-aside-empty', 'display')).toBe('none');
  });

  it('S2: a table title is 12 px above its table', () => {
    expect(kit('table.css', ':--oc-table-title', 'margin')).toBe('0 0 var(--oc-space-3)');
  });

  it('S2: form labels, help text, groups and sections keep one rhythm', () => {
    expect(token('_defaults-controls.css', '--oc-field-gap')).toBe('6px');
    expect(kit('form.css', ':--oc-form-message-row', 'position')).toBe('static');
    expect(kit('form.css', ':--oc-form-settings-help-row', 'padding-top')).toBe('var(--oc-field-gap)');
    expect(kit('form.css', ':--oc-form-settings-row', 'padding')).toBe('var(--oc-space-5) 0 0');
    expect(kit('form.css', '.oc-form-section-label', 'margin')).toBe('var(--oc-space-8) 0 var(--oc-space-3)');
  });

  it('S3: hover cards, toasts and code blocks have paddings on the 4 px grid', () => {
    expect(token('_defaults.css', '--oc-hovercard-padding')).toBe('16px');
    expect(token('_defaults.css', '--oc-toast-padding')).toBe('12px 12px 12px 16px');
    expect(token('_defaults.css', '--oc-code-padding')).toBe('12px 16px');
    expect(token('_defaults-controls.css', '--oc-textarea-padding-block')).toBe('var(--oc-space-2)');
    expect(classic('--oc-hovercard-padding')).toBe('16px');
    expect(classic('--oc-toast-padding')).toBe('12px 12px 12px 16px');
  });

  it('S3: the mark of a notice starts at the padding of its toast', () => {
    const [top, , , left] = token('_defaults.css', '--oc-toast-padding')?.split(' ') ?? [];
    expect(token('_defaults-community.css', '--oc-toast-mark-top')).toBe(top);
    expect(token('_defaults-community.css', '--oc-toast-mark-left')).toBe(left);
  });

  it('S4: the head row height includes the padding of its cells', () => {
    expect(kit('table.css', ':--oc-table-head-cell', 'box-sizing')).toBe('border-box');
  });

  it('S4: a 24 px button never makes a dense row taller', () => {
    expect(kit('table.css', ':--oc-table-cell-dense > .oc-button--xs', 'margin-block')).toBe(
      'calc(-1 * var(--oc-space-0))',
    );
  });

  it('S4: a verdict fills the line of its cell', () => {
    expect(kit('verdict.css', ':--oc-verdict', 'vertical-align')).toBe('top');
  });

  it('S8: 11 px text has weight 500 or more', () => {
    expect(token('_defaults.css', '--oc-score-sub-font')).toMatch(/^500 11px/);
    expect(kit('text.css', ':--oc-text-timezone', 'font-size')).toBe('max(11px, 0.75em)');
    expect(kit('text.css', ':--oc-text-timezone', 'font-weight')).toBe('var(--oc-weight-medium)');
  });

  it('S9: a flag and an empty flag slot take the same width', () => {
    expect(token('_defaults-icons.css', '--oc-flag-slot')).toBe('calc(16px + var(--oc-standings-flag-gap))');
  });

  it('S9: a checkbox is one 8 px gap away from its label', () => {
    expect(kit('form.css', ':--oc-form-toggle-row', 'column-gap')).toBe('var(--oc-space-2)');
    expect(kit('form.css', ':--oc-form-toggle-row > input', 'margin')).toBe('0');
  });

  it('S2: rows of an aside list are 32 px high', () => {
    expect(kit('sidebar.css', ':--oc-sidebar :--oc-sidebar-table-cell', 'height')).toBe('var(--oc-size-lg)');
    expect(kit('sidebar.css', ':--oc-sidebar-menu-item', 'padding')).toBe('6px 0');
  });
});
