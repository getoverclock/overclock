import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type InstitutionDataset } from '../../src/platforms/codeforces/ratings/institution-data';
import { GROUP_NAME_CHARS, groupNameInRow } from '../../src/platforms/codeforces/skin/adapters/ratings/picker-rows';
import { GROUPS } from './groups';

const dataset = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', '..', 'public', 'institutions', 'institutions.json'), 'utf8'),
) as InstitutionDataset;

describe('hand-written groups', () => {
  it.each(['wide', 'narrow'] as const)('show a name their row holds whole in a %s window', (window) => {
    vi.stubGlobal('matchMedia', () => ({ matches: window === 'narrow' }));
    const cut = dataset.groups.map(groupNameInRow).filter((name) => name.length > GROUP_NAME_CHARS[window]);
    vi.unstubAllGlobals();
    expect(cut).toEqual([]);
  });

  it('have the same names in the data that ships', () => {
    expect(new Map(dataset.groups.map(({ id, name }) => [id, name]))).toEqual(
      new Map(GROUPS.map(({ id, name }) => [id, name])),
    );
  });

  it('resolve every member to an institution in the built dataset', () => {
    for (const source of GROUPS) {
      const built = dataset.groups.find((group) => group.id === source.id);
      expect(built, source.id).toBeDefined();
      expect(new Set(built?.members).size, source.id).toBe(source.members.length);
    }
  });
});
