import { readFileSync } from 'node:fs';

import { FLAGS_ADDRESS, usableFlagsAddress } from '@/core/availability/flags-address';
import { parseFlags } from '@/core/availability/remote-flags';

import { CODEFORCES_FEATURES } from './features';
import { FEATURE_NAMES, FLAG_NAMES, isFlagName } from './flag-names';
import { SKIN_ADAPTERS } from './skin/adapters';

const readDoc = (name: string): string => readFileSync(`docs/release/${name}`, 'utf8');

describe('flag names', () => {
  it('names every feature of the registry, once, in its order', () => {
    expect(FEATURE_NAMES).toEqual(CODEFORCES_FEATURES.map((feature) => feature.name));
  });

  it('are the names that docs/release/flags.md lists', () => {
    const [, list = ''] = readDoc('flags.md').split('## Every name');
    const listed = [...list.matchAll(/`((?:feature|setting):[\w-]+|skin|all)`/g)].map(([, name]) => name);
    expect(listed.toSorted()).toEqual([...FLAG_NAMES].toSorted());
  });

  it('know every skin adapter by its form', () => {
    expect(SKIN_ADAPTERS.filter(({ name }) => !isFlagName(`adapter:${name}`)).map(({ name }) => name)).toEqual([]);
    expect(isFlagName('adapter:<b>')).toBe(false);
    expect(isFlagName('feature:unknown')).toBe(false);
  });

  it('are asked for only in a build whose privacy policy says so', () => {
    const policy = readFileSync('docs/store/privacy-policy.html', 'utf8').replace(/\s+/g, ' ');
    const saysNothingIsAsked = policy.includes('This version has no address for the file, so it asks for nothing.');
    // Not flagsAddress(): the test setup empties the address of the build.
    expect(saysNothingIsAsked).toBe(usableFlagsAddress(FLAGS_ADDRESS) === null);
  });

  it('are the only ones the example file uses', () => {
    const file = parseFlags(readDoc('flags.example.json'), () => true);
    const known = parseFlags(readDoc('flags.example.json'), (name) => FLAG_NAMES.has(name));
    expect(file?.rules.length).toBeGreaterThan(0);
    expect(known).toEqual(file);
  });
});
