import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPO_DIR } from '../lab/paths';
import { checkContract, propertiesIn, savedContract } from './contract';

const SYSTEMS_DIR = join(REPO_DIR, 'src', 'platforms', 'codeforces', 'skin', 'systems');

describe('mock contract', () => {
  it('reads used and declared custom properties from a stylesheet, without comments', () => {
    const found = propertiesIn('/* var(--no) */ a { --_h: 1px; height: var(--_h); color: var( --site-text, red); }');
    expect([...found.used]).toEqual(['--_h', '--site-text']);
    expect([...found.declared]).toEqual(['--_h']);
  });

  // It compiles every design system's stylesheets, which takes about 7 s while other builds share the machine.
  it('defines every token and role the mock kit reads, in every design system', () => {
    const contract = savedContract();
    expect(contract.used.length).toBeGreaterThan(300);
    for (const result of checkContract(contract))
      expect([result.system, result.missingTokens, result.missingRoles]).toEqual([result.system, [], []]);
  }, 30_000);

  it('keeps reduced motion in one place: a design system never sets --oc-motion and scales every duration by it', () => {
    for (const file of readdirSync(SYSTEMS_DIR).filter((name) => name.endsWith('.css'))) {
      const css = readFileSync(join(SYSTEMS_DIR, file), 'utf8');
      if (!file.startsWith('_')) expect([file, css.includes('--oc-motion:')]).toEqual([file, false]);
      for (const [, name, value] of css.matchAll(/(--oc-dur-\d)\s*:\s*([^;]+);/g))
        expect([file, name, value?.includes('var(--oc-motion)')]).toEqual([file, name, true]);
    }
  });
});
