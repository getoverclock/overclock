import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const sources = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', 'src'], { encoding: 'utf8' })
  .split('\0')
  .filter((file) => /\.(?:ts|css)$/.test(file) && !file.endsWith('.test.ts') && !file.includes('/pictures/'));

describe('addresses of photos and logos', () => {
  it('are made only by drawPicture(): another one is a broken picture in a build that downloads them', () => {
    const address = /[`'"(]\/?(?:institutions\/logos\/|places\/(?!places\.json))/;
    expect(sources.filter((file) => address.test(readFileSync(file, 'utf8')))).toEqual([]);
  });
});
