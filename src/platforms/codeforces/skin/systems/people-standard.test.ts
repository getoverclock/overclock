import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

const SKIN = join(import.meta.dirname, '..');
const WIDE = '(width >= 1280px)';
const FOOTER_LINES = '(width < 880px)';

/** The value `property` has in the last rule of `file` for `selector`, inside the media query `media` or outside any. */
function declared(file: string, selector: string, property: string, media?: string): string | undefined {
  let value: string | undefined;
  postcss.parse(readFileSync(join(SKIN, file), 'utf8')).walkRules((rule) => {
    const parent = rule.parent;
    const query = parent?.type === 'atrule' && 'params' in parent ? parent.params : undefined;
    if (query !== media || !rule.selectors.includes(selector)) return;
    rule.each((node) => {
      if (node.type === 'decl' && node.prop === property) value = node.value;
    });
  });
  return value;
}

describe('the people pages (D125)', () => {
  it('S12: the settings form fills its column, with no fixed form width', () => {
    expect(declared('kit/profile.css', ':--oc-profile-userbox-framed-info', 'flex')).toBe('1 1 0');
    expect(readFileSync(join(SKIN, 'systems/_defaults-controls.css'), 'utf8')).not.toContain(
      '--oc-form-settings-column-width',
    );
  });

  it('S12: a wide window sets Account and Preferences side by side and the checks in two columns', () => {
    const form = (selector: string, property: string) => declared('kit/form.css', selector, property, WIDE);
    expect(form(':--oc-form-settings-two-sections', 'grid-template-columns')).toBe(
      'var(--oc-form-settings-field-width) minmax(0, 1fr)',
    );
    expect(form(':--oc-form-settings-two-sections > .oc-form-section-label', 'grid-row')).toBe('1');
    expect(form(':--oc-form-settings-check-columns', 'grid-template-columns')).toBe('repeat(2, minmax(0, 1fr))');
  });

  it('S9: the first check row stands on the line of the first field label', () => {
    expect(declared('kit/form.css', ':--oc-form-settings-check-columns', 'margin-top', WIDE)).toBe('-6px');
  });

  it('S12: the Social fields fill the column in four columns of two fields', () => {
    const form = (selector: string, property: string) => declared('kit/form.css', selector, property, WIDE);
    expect(form(':--oc-form-settings-social-body', 'columns')).toBe('4');
    expect(form(':--oc-form-settings-social-body', 'max-width')).toBeUndefined();
    expect(form(':--oc-form-settings-social-body', '--oc-form-table-field-width')).toBe('100%');
    expect(form(':--oc-form-settings-social-body', '--oc-form-settings-field-width')).toBe('100%');
    expect(form(':--oc-form-settings-social-cell', 'width')).toBe('100%');
    expect(form(':--oc-form-settings-social-column-start', 'break-before')).toBe('column');
    expect(form(':--oc-form-settings-social-save', 'column-span')).toBe('all');
  });

  it('S10: the photo links are 24 px buttons', () => {
    expect(declared('kit/form.css', ':--oc-form-settings-photo-links a', 'height')).toBe('var(--oc-button-height-xs)');
  });

  it('S10: the photo box is as tall as the tallest photo before the photo arrives, so the form under it stays', () => {
    const photo = 'html[data-oc-ds] .userbox > .right-frame .title-photo';
    const look = (selector: string, property: string) => declared('../themes/every-look.css', selector, property);
    expect(look(`${photo} img`, 'max-height')).toBe('240px');
    expect(look(`${photo} > div > div:first-child > div`, 'height')).toBe('240px');
  });

  it('S4: the title change of a user contest ends in an ellipsis inside the cell padding', () => {
    expect(declared('systems/_defaults-people.css', ':--oc-root', '--oc-contest-title-change-max')).toBe('12em');
    expect(declared('kit/contest.css', ':--oc-contest-user-title > div', 'text-overflow')).toBe('ellipsis');
    expect(declared('kit/contest.css', ':--oc-contest-user-name:nth-child(n)', 'min-width')).toBe(
      'var(--oc-contest-name-min)',
    );
  });

  it('S8: a rating change has the weight of a number, and a rise, a fall and no change differ in color', () => {
    expect(declared('kit/contest.css', ':--oc-contest-user-change', 'font-weight')).toBe('var(--oc-weight-medium)');
    expect(declared('kit/contest.css', ':--oc-contest-user-change', 'color')).toBe('var(--site-text-2)');
    expect(declared('kit/contest.css', ':--oc-contest-user-change-rise', 'color')).toBe('var(--site-ok)');
    expect(declared('kit/contest.css', ':--oc-contest-user-change-fall', 'color')).toBe('var(--site-bad)');
  });

  it('S7: an aside with no section draws no hairline under a full width table', () => {
    const empty = ':--oc-root:not(.oc-aside-all) :--oc-page-shell-full-aside-empty :--oc-sidebar';
    expect(declared('kit/sidebar.css', empty, 'display')).toBe('none');
  });

  it('S12: the friends list is a grid whose columns the page sets', () => {
    const page = ':--oc-root[data-oc-friends-view][data-oc-friends-group]';
    expect(declared('kit/friends.css', `${page} :--oc-friends-body`, 'display')).toBe('grid');
    expect(declared('kit/friends.css', `${page} :--oc-friends-body`, 'grid-template-columns')).toBe(
      'repeat(var(--oc-friends-columns, 1), minmax(0, 1fr))',
    );
  });

  it('S4: the friends list repeats no friend mark', () => {
    const page = ':--oc-root[data-oc-friends-view][data-oc-friends-group]';
    expect(declared('kit/friends.css', `${page} :--oc-friends-mark`, 'display')).toBe('none');
  });

  it('S5: the search field in a table head is 24 px high, on the centre of its icon', () => {
    const input = ':--oc-table-caption-tools :--oc-table-filter-input';
    expect(declared('kit/table.css', input, 'min-height')).toBe('var(--oc-size-sm)');
    expect(declared('kit/table.css', input, 'box-sizing')).toBe('border-box');
    expect(declared('kit/table.css', input, 'top')).toBe('0');
    expect(declared('kit/table.css', input, 'vertical-align')).toBe('middle');
  });

  it('S3: the country list shows whole rows of 36 px', () => {
    const height = /min\((\d+)px/.exec(declared('kit/location-picker.css', '.oc-loc-list', 'max-height') ?? '')?.[1];
    expect(Number(height) % 36).toBe(0);
  });

  it('the organization list is as high while it counts as with its rows, so the panel never grows', () => {
    const waiting = declared('kit/location-picker.css', '.oc-loc-list[data-oc-waiting]', 'min-height');
    expect(waiting).toBe(declared('kit/location-picker.css', '.oc-loc-list', 'max-height'));
  });

  it('S12: the footer wraps where its line does not fit and grows with its lines, so no page scrolls sideways for it', () => {
    expect(declared('kit/footer.css', ':--oc-footer', 'flex-wrap', FOOTER_LINES)).toBe('wrap');
    expect(declared('kit/footer.css', ':--oc-footer', 'height')).toBe('auto');
    expect(declared('kit/footer.css', ':--oc-footer-line', 'white-space', FOOTER_LINES)).toBe('normal');
    expect(declared('kit/footer.css', ':--oc-footer', 'flex-wrap')).toBe('nowrap');
  });
});
