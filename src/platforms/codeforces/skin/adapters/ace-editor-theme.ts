import type { SkinAdapter } from './adapter';

const THEME_STYLE_ID = 'oc-ace-editor-theme';
const SCOPE = 'html[data-oc-ds] .ace_editor[data-oc-ace-theme]';

/** Every color comes from a role, so the editor follows the theme with no regeneration. */
const THEME_RULES: readonly (readonly [string, string])[] = [
  ['', 'background: var(--oc-input-background); color: var(--site-text);'],
  [
    ' .ace_gutter',
    'background: var(--oc-card-background); color: var(--site-text-3); box-shadow: inset calc(-1 * var(--oc-border)) 0 0 var(--site-line-soft);',
  ],
  [' .ace_gutter-active-line', 'background: var(--site-hover);'],
  [' .ace_gutter-cell.ace_gutter-active-line', 'color: var(--site-text-2);'],
  [' .ace_print-margin', 'width: var(--oc-border); background: var(--site-line-soft);'],
  [' .ace_cursor', 'color: var(--site-text);'],
  [' .ace_marker-layer .ace_active-line', 'background: var(--site-hover);'],
  [' .ace_marker-layer .ace_selection', 'background: color-mix(in oklab, var(--site-accent) 28%, transparent);'],
  [' .ace_marker-layer .ace_selected-word', 'border: 0; background: var(--site-accent-soft);'],
  [' .ace_marker-layer .ace_bracket', 'margin: -1px 0 0 -1px; border: var(--oc-border) solid var(--site-line-strong);'],
  [' .ace_marker-layer .ace_step', 'background: var(--site-warn-soft);'],
  [' .ace_invisible', 'color: var(--site-text-3);'],
  [' .ace_fold', 'border-color: var(--site-accent); background-color: var(--site-accent-soft);'],
  [' .ace_keyword, ' + SCOPE + ' .ace_storage, ' + SCOPE + ' .ace_meta.ace_tag', 'color: var(--syn-keyword);'],
  [' .ace_keyword.ace_operator, ' + SCOPE + ' .ace_paren, ' + SCOPE + ' .ace_punctuation', 'color: var(--site-text);'],
  [' .ace_string, ' + SCOPE + ' .ace_string.ace_regexp', 'color: var(--syn-string);'],
  [
    ' .ace_constant.ace_numeric, ' +
      SCOPE +
      ' .ace_constant.ace_language, ' +
      SCOPE +
      ' .ace_constant.ace_character, ' +
      SCOPE +
      ' .ace_constant.ace_other',
    'color: var(--syn-number);',
  ],
  [' .ace_comment', 'color: var(--syn-comment); font-style: italic;'],
  [
    ' .ace_support.ace_type, ' +
      SCOPE +
      ' .ace_storage.ace_type, ' +
      SCOPE +
      ' .ace_support.ace_class, ' +
      SCOPE +
      ' .ace_entity.ace_name.ace_type',
    'color: var(--syn-type);',
  ],
  [
    ' .ace_entity.ace_name.ace_function, ' +
      SCOPE +
      ' .ace_support.ace_function, ' +
      SCOPE +
      ' .ace_variable.ace_language',
    'color: var(--syn-function);',
  ],
  [' .ace_invalid', 'color: var(--site-bad); background: var(--site-bad-soft);'],
];

function addThemeStyleOnce(): void {
  if (document.querySelector(`#${THEME_STYLE_ID}`)) return;
  const style = document.createElement('style');
  style.id = THEME_STYLE_ID;
  style.textContent = THEME_RULES.map(([part, body]) => `${SCOPE}${part} { ${body} }`).join('\n');
  document.head.append(style);
}

/** Gives Codeforces' Ace editor a theme drawn from the syntax and site roles in every palette theme. */
export const aceEditorTheme: SkinAdapter = {
  name: 'ace-editor-theme',
  selector: 'div#editor',
  reason:
    'Ace turns div#editor into the editor from script and injects its own theme stylesheet (ace-chrome) after the page loads, so the editor needs a theme of its own that outranks it, scoped to the editor this script marks.',
  looks: 'skinned',
  adapt(element) {
    addThemeStyleOnce();
    element.dataset.ocAceTheme = '';
  },
  revert(element) {
    delete element.dataset.ocAceTheme;
  },
};
