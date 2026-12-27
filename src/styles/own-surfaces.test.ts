import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

const SRC = join(import.meta.dirname, '..');
const CODEFORCES = join(SRC, 'platforms', 'codeforces');
const SHEETS = {
  classic: join(SRC, 'styles', 'tokens.css'),
  components: join(SRC, 'styles', 'components.css'),
  popup: join(SRC, 'entrypoints', 'popup', 'style.css'),
  settings: join(CODEFORCES, 'settings-ui', 'settings-ui.css'),
  languages: join(CODEFORCES, 'ui', 'language-picker.css'),
  problemTokens: join(CODEFORCES, 'skin', 'systems', '_defaults-oc-problem.css'),
  toast: join(CODEFORCES, 'skin', 'kit', 'dialog.css'),
  editor: join(CODEFORCES, 'features', 'problem-page', 'editor-card.css'),
  fullScreen: join(CODEFORCES, 'features', 'full-screen', 'full-screen.css'),
  notes: join(CODEFORCES, 'features', 'notes-view', 'notes-view.css'),
  palette: join(CODEFORCES, 'features', 'command-palette', 'command-palette.css'),
  panel: join(CODEFORCES, 'features', 'settings-panel', 'settings-panel.css'),
  reading: join(CODEFORCES, 'features', 'reading-width', 'reading-width.css'),
  solutions: join(CODEFORCES, 'features', 'problem-page', 'solutions.css'),
  timer: join(CODEFORCES, 'features', 'practice-timer', 'practice-timer.css'),
  zen: join(CODEFORCES, 'features', 'zen-mode', 'zen-mode.css'),
} as const;

/** The value `property` has in the last rule outside an at-rule whose selector list holds `selector`. */
function declared(sheet: keyof typeof SHEETS, selector: string, property: string): string | undefined {
  let value: string | undefined;
  postcss.parse(readFileSync(SHEETS[sheet], 'utf8')).walkRules((rule) => {
    if (rule.parent?.type === 'atrule' || !rule.selectors.includes(selector)) return;
    rule.each((node) => {
      if (node.type === 'decl' && node.prop === property) value = node.value;
    });
  });
  return value;
}

describe("Overclock's own surfaces keep the polish standard (D122)", () => {
  it('nothing at the bottom edge covers the Zen submit strip', () => {
    const above = 'calc(var(--oc-zen-strip-top) + var(--oc-space-3))';
    const zen = "html[data-oc-zen~='strip']";
    expect(declared('fullScreen', `${zen} .oc-fs-pill[data-oc-place='bottom']`, 'bottom')).toBe(above);
    expect(declared('reading', `${zen} .oc-reading-notice`, 'bottom')).toBe(above);
    expect(declared('zen', `${zen} .oc-toasts`, 'bottom')).toBe(above);
    expect(declared('zen', `${zen} .oc-reload-notice`, 'bottom')).toBe(above);
    expect(declared('zen', `${zen} .oc-submit--problem`, 'anchor-name')).toBe('--oc-zen-strip');
    expect(declared('zen', `${zen} #jGrowl`, 'bottom')).toBe('var(--oc-zen-strip-top)');
    expect(declared('zen', 'html[data-oc-zen]', '--oc-zen-strip-top')).toMatch(/^anchor\(--oc-zen-strip top, /);
  });

  it('the Zen strip has one control height and one gap', () => {
    const strip = "html[data-oc-zen~='strip'] .oc-submit--problem .oc-editor-card";
    expect(declared('zen', `${strip}__foot > .oc-button`, '--oc-button-h')).toBe('var(--oc-button-height-sm)');
    expect(declared('zen', strip, 'gap')).toBe('var(--oc-space-2)');
    expect(declared('zen', '.oc-zen-paste', 'margin')).toBe('0');
  });

  it('every line of a notice starts beside its mark', () => {
    expect(declared('toast', ':--oc-toast-text', 'display')).toBe('flow-root');
  });

  it('the submit box starts on one left edge and is 24 px under the statement', () => {
    for (const [sheet, root] of [
      ['problemTokens', ':--oc-root'],
      ['classic', 'html:not([data-oc-theme])'],
    ] as const) {
      expect(declared(sheet, root, '--oc-editor-gutter-padding')).toMatch(/ var\(--oc-card-padding\)$/);
      expect(declared(sheet, root, '--oc-editor-card-foot-padding')).toMatch(/ var\(--oc-card-padding\)$/);
      expect(declared(sheet, root, '--oc-editor-card-margin')).toMatch(/^(24px|var\(--oc-space-6\)) 0 /);
    }
    expect(declared('editor', '.oc-editor-card__tools .oc-lang-trigger', 'height')).toBe('var(--oc-size-md)');
  });

  it('captions of 11 px are never in the weakest text color', () => {
    expect(declared('palette', '.oc-palette__group', 'color')).toBe('var(--site-text-2)');
    expect(declared('languages', 'html[data-oc-ds] .oc-lang-section-title', 'color')).toBe('var(--site-text-2)');
    expect(
      declared('editor', ".oc-editor-card__foot .oc-button:is(:disabled, [aria-disabled='true']) .oc-kbd", 'color'),
    ).toBe('var(--site-text-2)');
  });

  it('the title of a group of settings is stronger than the names of its settings', () => {
    expect(declared('settings', '.oc-settings__label', 'font')).toBe('var(--oc-text-title-s)');
    expect(declared('settings', '.oc-settings__label', 'color')).toBe('var(--site-text)');
  });

  it('theme rows and switch rows of the popup have one pitch of 32 px', () => {
    expect(declared('popup', '.oc-themes', 'gap')).toBe('0');
    expect(declared('settings', '.oc-settings__row', 'min-height')).toBe('var(--oc-size-lg)');
  });

  // Chrome shows 600 px of a popup. The limit is on the popup itself, so a new row in a section cannot push the
  // foot out of view: the theme list gives up rows. Check the heights with `lab shot --popup --full` in every mode.
  it('the closed popup is at most 600 px tall and its theme list is the part that shrinks', () => {
    const closed = '.oc-popup:has(> main > #more[hidden])';
    expect(declared('popup', closed, 'max-height')).toBe('600px');
    expect(declared('popup', closed, 'flex-direction')).toBe('column');
    expect(declared('popup', '& .oc-settings__section:has(> .oc-appearance)', 'overflow-y')).toBe('auto');
    expect(declared('popup', '& .oc-appearance', 'min-height')).toBe('0');
    expect(declared('popup', '& .oc-themepicks', 'min-height')).toBe('0');
    for (const fixed of ['& > .oc-popup__head', '& > .oc-popup__foot', '& .oc-themepick', '& .oc-settings__label']) {
      expect(declared('popup', fixed, 'flex')).toBe('none');
    }
  });

  it('a theme list shows whole rows and a bar that stays, which shows that it scrolls', () => {
    expect(declared('popup', '.oc-themes', 'max-height')).toBe('calc(6 * var(--oc-theme-row-height))');
    expect(declared('popup', '.oc-appearance:has(.oc-addtheme) > .oc-themes', 'max-height')).toBe(
      'calc(2 * var(--oc-theme-row-height))',
    );
    expect(declared('popup', '.oc-themes', 'scrollbar-width')).toBe('auto');
    expect(declared('popup', '&::-webkit-scrollbar', 'width')).toBe('6px');
  });

  it('link rows and button rows of the Solutions list are 32 px', () => {
    expect(declared('solutions', '.oc-solutions :is(a, button).oc-solutions__row', 'min-height')).toBe(
      'var(--oc-size-lg)',
    );
  });

  it('bars and sheets have one inset on both sides', () => {
    expect(declared('popup', '.oc-popup__foot', 'padding')).toBe('0 var(--oc-space-4)');
    expect(declared('palette', '.oc-palette__foot', 'padding')).toBe('0 var(--oc-space-4)');
    expect(declared('timer', '.oc-note', 'padding')).toBe('var(--oc-space-3) var(--oc-space-4)');
    expect(declared('components', '.oc-sheet__body', 'padding')).toBe('var(--oc-space-5)');
    expect(declared('components', '.oc-sheet__foot', 'padding')).toBe('var(--oc-space-3) var(--oc-space-5)');
    expect(declared('notes', '.oc-notes__toolbar', 'padding')).toBe('var(--oc-space-3) var(--oc-space-5)');
    expect(declared('notes', '.oc-notes__list', 'padding')).toBe('0 var(--oc-space-5)');
    expect(declared('panel', '.oc-theme-card', 'padding')).toBe('var(--oc-space-2)');
  });

  it('section titles of the language list are as tall as its group titles', () => {
    expect(declared('languages', 'html[data-oc-ds] .oc-lang-section-title', 'height')).toBe(
      declared('languages', 'html[data-oc-ds] .oc-lang-group-title', 'height'),
    );
    expect(declared('languages', '.oc-lang-section-title', 'height')).toBe(
      declared('languages', '.oc-lang-group-title', 'height'),
    );
  });
});
