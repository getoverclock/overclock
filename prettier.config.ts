import type { Config } from 'prettier';

const config: Config = {
  printWidth: 120,
  singleQuote: true,
  trailingComma: 'all',
  overrides: [
    {
      // KEEP: with proseWrap 'never' Prettier prints a table wider than printWidth one row per line without padding,
      // so a row appended on one branch does not rewrite every other row and merges cleanly.
      files: ['docs/decisions/decision-log.md', 'docs/features.md'],
      options: { proseWrap: 'never' },
    },
  ],
};

export default config;
