import { describe, expect, it } from 'vitest';

import { acronymIsEnough, matchKey } from './match';
import { RorIndex } from './resolve';
import { type RorRecord } from './ror';

const record = (id: string, name: string, acronyms: string[], country: string, city: string): RorRecord =>
  ({ id, name, labels: [], aliases: [], acronyms, types: ['education'], country, city }) as unknown as RorRecord;

const index = new RorIndex([
  record('0a', 'Nawroz Institute of Technology', ['NIT'], 'IQ', 'Sulaymaniyah'),
  record('0b', 'Korea Advanced Institute of Science and Technology', ['KAIST'], 'KR', 'Daejeon'),
  record('0c', 'Some Small University', ['SSU'], 'US', 'Boston'),
]);

describe('reviewed matches', () => {
  it('beat the automatic rules, and an extra record never matches by its own name', () => {
    const extra = record('Q6973735', 'National Institute of Technology Mizoram', [], 'IN', 'Aizawl');
    const withExtra = new RorIndex([], [extra]);
    expect(matchKey('nit mizoram', withExtra, new Set())).toMatchObject({ rule: 'reviewed', record: { id: extra.id } });
    const unreviewed = record('Q1', 'Some Unreviewed Academy', [], 'IN', 'Aizawl');
    expect(matchKey('some unreviewed academy', new RorIndex([], [unreviewed]), new Set())).toBeUndefined();
  });
});

describe('acronym matches need a second signal', () => {
  it('never matches a bare family acronym to one institution', () => {
    expect(matchKey('nit', index, new Set())).toBeUndefined();
    expect(matchKey('iit', index, new Set())).toBeUndefined();
    expect(acronymIsEnough('bits', [...index.byId.values()].slice(0, 1))).toBe(false);
  });

  it('takes a unique acronym of 5 or more letters and leaves a shorter one unmatched', () => {
    expect(matchKey('kaist', index, new Set())?.record.id).toBe('0b');
    expect(matchKey('ssu', index, new Set())).toBeUndefined();
  });
});
