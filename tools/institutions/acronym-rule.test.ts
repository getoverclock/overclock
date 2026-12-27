import { describe, expect, it } from 'vitest';

import { institutionOfSharedAcronym, type SharedAcronym } from './acronym-rule';
import { AMBIGUOUS_ACRONYMS, DECIDED_ACRONYMS, SHARED_ACRONYMS } from './reviewed';

const dhaka = { name: 'Ahsanullah University', country: 'BD', users: 75 };
const anhui = { name: 'Anhui University', country: 'CN', users: 5 };
const absent = { ...anhui, users: 0 };
const decide = (people: SharedAcronym['people'], candidates: SharedAcronym['candidates']): string | null =>
  institutionOfSharedAcronym({ people, candidates });

describe('a bare acronym that several institutions share', () => {
  it('joins an institution when 3 or more of its people have a country and 90% of those are from the country of that candidate only', () => {
    expect(decide({ BD: 3 }, { dhaka, anhui })).toBe('dhaka');
    expect(decide({ BD: 9, CN: 1 }, { dhaka, anhui })).toBe('dhaka');
    expect(decide({ BD: 8, CN: 1 }, { dhaka, anhui })).toBeNull();
    expect(decide({ BD: 9 }, { dhaka, other: { ...dhaka, users: 0 } })).toBeNull();
  });

  it('joins an institution when fewer than 3 people have a country, none contradicts, and nobody writes the name of another candidate', () => {
    expect(decide({}, { dhaka, absent })).toBe('dhaka');
    expect(decide({ BD: 1 }, { dhaka, absent })).toBe('dhaka');
    expect(decide({ CN: 1 }, { dhaka, absent })).toBeNull();
  });

  it('keeps its own row when one or two people are the only evidence', () => {
    expect(decide({ BD: 2 }, { dhaka, anhui })).toBeNull();
    expect(decide({}, { absent, other: { ...dhaka, users: 0 } })).toBeNull();
  });

  it('is decided by the rule, except where a person gave a reason', () => {
    const byHand = [...SHARED_ACRONYMS].filter(([, { byHand }]) => byHand).map(([key]) => key);
    expect(byHand).toEqual(['hkust', 'nsu']);
    expect(DECIDED_ACRONYMS.get('hkust')).toBe('00q4vv597');
    expect(AMBIGUOUS_ACRONYMS.has('nsu')).toBe(true);
    for (const [key, { reason, byHand }] of SHARED_ACRONYMS) {
      if (byHand) continue;
      expect([key, reason === 'keeps its own row']).toEqual([key, AMBIGUOUS_ACRONYMS.has(key)]);
    }
  });
});
