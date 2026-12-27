import { RuleConfigSeverity, type UserConfig } from '@commitlint/types';

const config: UserConfig = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      RuleConfigSeverity.Error,
      'always',
      ['codeforces', 'core', 'settings', 'themes', 'popup', 'build', 'ci', 'deps', 'docs'],
    ],
    'body-max-line-length': [RuleConfigSeverity.Disabled],
  },
};

export default config;
