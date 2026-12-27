import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      '.local/**',
      '.output/**',
      '.wxt/**',
      'coverage/**',
      'tools/lab/checks/**',
      'tools/ranks/drawings/*.mjs',
      '**/vendor/**',
    ],
  },
  eslint.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { 'simple-import-sort': simpleImportSort, unicorn },
    rules: {
      // Naming: camelCase values, PascalCase types, UPPER_CASE only for module constants.
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'default', format: ['camelCase'], leadingUnderscore: 'allow' },
        { selector: 'variable', modifiers: ['const'], format: ['camelCase', 'UPPER_CASE'] },
        { selector: 'typeLike', format: ['PascalCase'] },
        { selector: 'enumMember', format: ['PascalCase'] },
        { selector: 'import', format: ['camelCase', 'PascalCase'] },
        // Object keys mirror external formats: API fields, CSS properties, HTML attributes, storage keys.
        { selector: ['objectLiteralProperty', 'typeProperty'], format: null },
      ],
      'unicorn/filename-case': ['error', { case: 'kebabCase' }],
      'unicorn/prefer-dom-node-append': 'error',
      'unicorn/prefer-dom-node-remove': 'error',
      'unicorn/prefer-query-selector': 'error',
      'unicorn/prefer-node-protocol': 'error',
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { arguments: false, attributes: false } },
      ],
      eqeqeq: ['error', 'always'],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'prefer-const': 'error',
      'object-shorthand': 'error',
    },
  },
  {
    // Layering: core holds site-independent building blocks and must not depend on anything above it.
    files: ['src/core/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/platforms/*',
                '@/settings/*',
                '@/themes/*',
                '@/entrypoints/*',
                '../../platforms/*',
                '../../settings/*',
                '../../themes/*',
                '../../entrypoints/*',
              ],
              message: 'src/core must stay independent of sites, settings and themes.',
            },
          ],
        },
      ],
    },
  },
  {
    // A feature folder is private: features share code through api/, analytics/, ui/ and the platform root.
    files: ['src/platforms/*/features/*/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/platforms/*/features/*', '../*/**'],
              message: 'Do not import another feature. Move shared code to the platform folder.',
            },
          ],
        },
      ],
    },
  },
  {
    // Settings sits below themes; it reads only the theme and top bar ids and their normalizers, which import no
    // settings.
    files: ['src/settings/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/themes/*',
                '!@/themes/themes',
                '!@/themes/bar-styles',
                '@/styles/*',
                '@/platforms/*',
                '@/entrypoints/*',
                '../themes/*',
                '!../themes/themes',
                '!../themes/bar-styles',
                '../styles/*',
                '../platforms/*',
                '../entrypoints/*',
              ],
              message: 'src/settings may import src/core, @/themes/themes and @/themes/bar-styles only.',
            },
          ],
        },
      ],
    },
  },
  {
    // Themes and styles stay site independent; tests may build a platform's palette stylesheet to check the output.
    files: ['src/themes/**', 'src/styles/**'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/platforms/*',
                '@/entrypoints/*',
                '../platforms/*',
                '../entrypoints/*',
                '../../platforms/*',
                '../../entrypoints/*',
              ],
              message: 'src/themes and src/styles must not depend on a site or an entrypoint.',
            },
          ],
        },
      ],
    },
  },
  {
    // The usage counts know no site: a platform tells them what a page shows.
    files: ['src/telemetry/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/platforms/*', '@/entrypoints/*', '../platforms/*', '../entrypoints/*'],
              message: 'src/telemetry must not depend on a site or an entrypoint.',
            },
          ],
        },
      ],
    },
  },
  {
    // Platform code outside skin/ and features/ sits below both; tests may check the skin and the features.
    files: ['src/platforms/*/**'],
    ignores: ['src/platforms/*/skin/**', 'src/platforms/*/features/**', '**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/platforms/*/skin/*',
                '@/platforms/*/features/*',
                './skin/*',
                './features/*',
                '../skin/*',
                '../features/*',
                '../../skin/*',
                '../../features/*',
              ],
              message: 'Platform code outside skin/ and features/ must not import the skin engine or a feature.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/**', 'tools/**', '*.config.ts'],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/*.test.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  prettier,
);
