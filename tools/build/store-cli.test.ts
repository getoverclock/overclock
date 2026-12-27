import { describe, expect, it } from 'vitest';

import { storeBuildEnvWithoutLabVariables } from './store-cli';

describe('storeBuildEnvWithoutLabVariables', () => {
  it('drops every lab variable a shell may still export and keeps the rest', () => {
    const env = storeBuildEnvWithoutLabVariables({
      PATH: '/usr/bin',
      OC_LAB: '1',
      OC_LAB_PORT: '9000',
      OC_LAB_SOURCEMAP: '1',
      OC_THEME: 'dark',
    });
    expect(env).toEqual({ PATH: '/usr/bin', OC_THEME: 'dark', OC_STORE: '1', OC_OUT_DIR: '.output/store' });
  });
});
