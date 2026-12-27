import {
  CLASS_SUBSTRING_MESSAGE,
  expensiveSelectorShapes,
  isNestedUnderPosition,
  isNestingWithoutKey,
  LARGE_CONTAINER_HAS_MESSAGE,
  LIST_SUBJECT_MESSAGE,
  ROOT_HAS_MESSAGE,
  STYLE_ABOVE_SUBJECT_MESSAGE,
  UNIVERSAL_SUBJECT_MESSAGE,
} from './selector-cost';

describe('expensiveSelectorShapes', () => {
  it.each([
    '.oc-zen-bar > *',
    '.oc-pi .oc-pi-sections > * + *',
    ".oc-zen-bar[data-oc-shown='false'] .oc-zen-bar__end > *::before",
    'html.oc-hide-rating table.problems tr > :nth-last-child(2)',
    '.oc-editor-card > * > *',
    '*',
  ])('rejects a subject with no tag, class, id or attribute: %s', (selector) => {
    expect(expensiveSelectorShapes(selector)).toContain(UNIVERSAL_SUBJECT_MESSAGE);
  });

  it.each([
    '.oc-zen-bar > .oc-zen-bar__end',
    'table.problems tr > td:nth-last-child(2)',
    '.oc-pi .oc-pi-sections > * + .oc-part',
    '.oc-zen-bar[data-oc-shown] > [data-oc-part]',
    ':--oc-blog-prose-block:first-child',
    ':root',
    '.oc *',
  ])('accepts a keyed or allowed subject: %s', (selector) => {
    expect(expensiveSelectorShapes(selector)).not.toContain(UNIVERSAL_SUBJECT_MESSAGE);
  });

  it.each([
    'html.oc-skin:has(#header .oc-user) #sidebar .roundbox',
    'html.oc-skin body:has(> #header + h3 + hr) > hr',
    'html.oc-skin #body > br:has(+ div #pageContent)',
    'html.oc-skin #pageContent:has(> .second-level-menu)',
    'html.oc-skin #sidebar:has(~ #pageContent > .second-level-menu)',
    ':root:has(.oc-open) .x',
    '.oc-skin:has(.problem-statement) .header',
    '[data-oc-ds]:has(.datatable) .title',
  ])('rejects :has() on a page container: %s', (selector) => {
    expect(expensiveSelectorShapes(selector)).toContain(ROOT_HAS_MESSAGE);
  });

  it.each([
    'div:has(> form#locationSelect)',
    "table:has(a[href^='/list/']) th:first-child",
    '.datatable table, table.rtable:not(:has(.contest-state-phase)) td',
    'td:has(> div > a.groupName)',
    'tr:has(> td > table.subformContainer)',
    '#sidebar table.rtable:has(.contest-state-phase) td',
    '.status-frame-datatable:not(:has(tr[data-submission-id]))',
  ])('rejects :has() on a table or a bare common tag: %s', (selector) => {
    expect(expensiveSelectorShapes(selector)).toContain(LARGE_CONTAINER_HAS_MESSAGE);
  });

  it.each([
    '#footer > div:has(> a.switchToMobile)',
    '.topic .ttypography > p:has(> img:only-child)',
    ':--oc-sidebar:has(> .oc-outline)',
    '.usertalks tr:has(> th)',
  ])('accepts :has() whose subject Chrome can reject early or that is allowed: %s', (selector) => {
    expect(expensiveSelectorShapes(selector)).toEqual([]);
  });

  it.each([
    'html.oc-skin :is(.roundbox, .datatable) :is(.lt, .rt)',
    'html.oc-skin :is(input, button):not(.oc):hover',
    ':root :is(.oc .user-red, .x .user-red)',
    'html.oc-skin #body :not(.a)',
    '.a :where(.b, .c)::before',
  ])('rejects a subject that exists only inside a list pseudo-class: %s', (selector) => {
    expect(expensiveSelectorShapes(selector)).toContain(LIST_SUBJECT_MESSAGE);
  });

  it.each(["a:not([class*='user-'])", '[class^="icon-"]', "div[class$='x']"])(
    'rejects a substring match on class: %s',
    (selector) => {
      expect(expensiveSelectorShapes(selector)).toContain(CLASS_SUBSTRING_MESSAGE);
    },
  );

  it.each([
    ".problems td > div[style*='float: right'] > a",
    "#pageContent > [style*='margin:3em 1em'] span.notice",
    ".sidebox div[style^='text-align:center;border-bottom'] + div",
    "#sidebar div.setting-name:not([style*='display: inline']) label",
    ".topic .ttypography p:has(> a[style*='padding'])",
  ])('rejects a style attribute test above the subject or inside :has(): %s', (selector) => {
    expect(expensiveSelectorShapes(selector)).toContain(STYLE_ABOVE_SUBJECT_MESSAGE);
  });

  it.each([
    "span.topic-rating[style*='green']",
    ".topic .ttypography span[style*='background-color'][style*='padding']",
    ".sidebox .bottom-links td[style*='text-align:right']",
    ".topic .ttypography p[data-oc-button-row] > a[style*='padding']",
  ])('accepts a style attribute test on the subject: %s', (selector) => {
    expect(expensiveSelectorShapes(selector)).toEqual([]);
  });

  it.each([
    'html.oc-skin br.oc-menu-gap-break',
    'html.oc-skin #body .comment .info > span.item:not(.oc-item-with-children)',
    'html.oc-skin :is(#pageContent, #sidebar) a:where(:link, :visited)',
    'html.oc-skin .datatable td:is(:first-child, :last-child)',
    "img[src*='lightning']",
    '.oc-x::before',
    ':root',
  ])('accepts %s', (selector) => {
    expect(expensiveSelectorShapes(selector)).toEqual([]);
  });

  it('finds a rule nested in a rule that tests a position', () => {
    expect(isNestedUnderPosition(['html[data-oc-ds]', '& #footer > div:nth-child(3):not(.smaller)'])).toBe(true);
    expect(isNestedUnderPosition(['.x:nth-last-of-type(2)'])).toBe(true);
    expect(isNestedUnderPosition(['html[data-oc-ds]', '& #footer > div:first-child'])).toBe(false);
    expect(isNestedUnderPosition([])).toBe(false);
  });

  it.each([
    ['&:hover', '.x :is(a, button).y', true],
    ['&:focus-visible', '.a, .b', true],
    ['&:hover', '.oc-theme-card', false],
    ['&.is-on', '.a, .b', false],
    ['& > .c', '.a, .b', false],
  ])('knows whether "%s" in "%s" has no key: %s', (selector, outer, expected) => {
    expect(isNestingWithoutKey(selector, outer)).toBe(expected);
  });

  it('checks every selector of a list', () => {
    expect(expensiveSelectorShapes('.a .b, html:has(.c)')).toEqual([ROOT_HAS_MESSAGE]);
  });
});
