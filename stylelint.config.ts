import stylelint, { type Config } from 'stylelint';

import {
  expensiveSelectorShapes,
  isNestedUnderPosition,
  isNestingWithoutKey,
  NESTING_WITHOUT_KEY_MESSAGE,
  POSITION_ABOVE_NESTING_MESSAGE,
} from './tools/selector-cost/selector-cost.ts';

const CHEAP_SELECTORS = 'overclock/cheap-selectors';

/** Fails on the selector shapes that measured expensive on Codeforces pages (tools/selector-cost). */
const cheapSelectorsRule: stylelint.Rule = Object.assign(
  (enabled: boolean) => (root: stylelint.PostcssResult['root'], result: stylelint.PostcssResult) => {
    if (!enabled) return;
    root.walkRules((rule) => {
      if (rule.parent?.type === 'atrule' && (rule.parent as { name: string }).name.endsWith('keyframes')) return;
      const outer: string[] = [];
      for (let parent = rule.parent as unknown; parent; parent = (parent as { parent?: unknown }).parent) {
        const { type, selector } = parent as { type: string; selector?: string };
        if (type === 'rule' && selector) outer.push(selector);
      }
      const messages = expensiveSelectorShapes(rule.selector);
      if (isNestedUnderPosition(outer)) messages.push(POSITION_ABOVE_NESTING_MESSAGE);
      if (outer[0] && isNestingWithoutKey(rule.selector, outer[0])) messages.push(NESTING_WITHOUT_KEY_MESSAGE);
      for (const message of messages) {
        stylelint.utils.report({
          ruleName: CHEAP_SELECTORS,
          result,
          node: rule,
          message: `${message} (${CHEAP_SELECTORS})`,
        });
      }
    });
  },
  { ruleName: CHEAP_SELECTORS, messages: {} },
);
const cheapSelectors = stylelint.createPlugin(CHEAP_SELECTORS, cheapSelectorsRule);

const config: Config = {
  extends: ['stylelint-config-standard'],
  plugins: [cheapSelectors],
  ignoreFiles: ['.output/**', 'coverage/**', 'docs/**', '**/vendor/**', '**/*.generated.css'],
  rules: {
    // Selectors target Codeforces markup, whose class and id names Overclock does not choose.
    'selector-class-pattern': null,
    'selector-id-pattern': null,
    // Overrides of Codeforces styles depend on source order more than on specificity.
    'no-descending-specificity': null,
    // Overclock's own custom properties use the oc- prefix.
    'custom-property-pattern': [
      '^(oc-[a-z0-9-]+|[a-z][a-zA-Z0-9-]*)$',
      { message: 'Name custom properties --oc-<name>.' },
    ],
    'declaration-no-important': null,
    [CHEAP_SELECTORS]: true,
  },
  overrides: [
    {
      // Colors come from role variables (docs/design-system.md); only token files and generated files hold values.
      files: ['src/**/*.css'],
      rules: {
        'color-no-hex': true,
        'color-named': 'never',
        'function-disallowed-list': ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color'],
        // One engine serves every theme: rules key on data-oc-mode at most, never on a theme or its kind class.
        'selector-disallowed-list': [/oc-theme-(dark|modern)/, /oc-ui-dark/, /data-oc-theme\s*=/],
      },
    },
    {
      files: [
        'src/styles/tokens.css',
        'src/platforms/codeforces/themes/{site,logo}-tokens.css',
        'src/entrypoints/{popup,welcome}/**',
      ],
      rules: {
        'color-no-hex': null,
        'color-named': null,
        'function-disallowed-list': null,
        'selector-disallowed-list': null,
      },
    },
    {
      // The popup and the welcome page are pages of their own with a few hundred elements, not Codeforces pages.
      files: ['src/entrypoints/{popup,welcome}/**'],
      rules: { [CHEAP_SELECTORS]: null },
    },
    {
      // The rank up moment looks the same in all themes: its metal and stones have the colours of a rank, not of a role.
      // It lives in a shadow root of its own, where Chrome tests these rules on none of the elements of the page.
      files: ['src/platforms/codeforces/{promotion/crystal,features/rank-up/scene}.css'],
      rules: { 'color-no-hex': null, 'function-disallowed-list': null, [CHEAP_SELECTORS]: null },
    },
    {
      // The skin catalog declares its vocabulary with @custom-selector, which the skin compiler expands.
      files: ['src/platforms/codeforces/skin/catalog/*.css'],
      rules: { 'at-rule-prelude-no-invalid': null },
    },
    {
      // Skin files never force a declaration by hand: the compiler decides what is forced.
      files: ['src/platforms/codeforces/skin/{kit,systems,bars}/*.css'],
      rules: { 'declaration-no-important': true },
    },
  ],
};

export default config;
