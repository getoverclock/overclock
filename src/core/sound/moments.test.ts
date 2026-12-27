import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { SOUND_MOMENTS } from './moments';

describe('the sound moments', () => {
  it('are each named by code outside of the sound engine, so none is defined and never played', () => {
    const code = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !/^core[\\/]sound/.test(file))
      .map((file) => readFileSync(join('src', file), 'utf8'))
      .join('\n');
    expect(SOUND_MOMENTS.filter((moment) => !code.includes(`'${moment}'`))).toEqual([]);
  });
});
