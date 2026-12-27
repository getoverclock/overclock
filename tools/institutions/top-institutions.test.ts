import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { InstitutionDataset } from '../../src/platforms/codeforces/ratings/institution-data';

interface TopInstitution {
  readonly id: string;
  readonly users: number;
  readonly name: string;
  readonly shortName: string | null;
  readonly country: string | null;
  readonly city: string | null;
}

const top = JSON.parse(readFileSync(join(import.meta.dirname, 'top-institutions.json'), 'utf8')) as TopInstitution[];
const dataset = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', '..', 'public', 'institutions', 'institutions.json'), 'utf8'),
) as InstitutionDataset;

describe('the 40 largest institutions by Codeforces users', () => {
  it('are listed in top-institutions.json, so a matcher change that moves one shows in review', () => {
    expect(top).toHaveLength(40);
    const byId = new Map(dataset.institutions.map((institution) => [institution.id, institution]));
    for (const entry of top) {
      const institution = byId.get(entry.id);
      expect(institution, entry.name).toBeDefined();
      expect([institution?.name, institution?.shortName, institution?.country, institution?.city]).toEqual([
        entry.name,
        entry.shortName,
        entry.country,
        entry.city,
      ]);
    }
  });

  it('name every family member "<family> <campus>"', () => {
    const shortOf: Record<string, string> = {
      iit: 'IIT ',
      nit: 'NIT ',
      iiit: 'IIIT ',
      bits: 'BITS ',
      iiser: 'IISER ',
      uc: 'UC ',
      vit: 'VIT ',
      vnu: 'VNU',
      fast: 'FAST NUCES ',
      hse: 'HSE ',
      tuit: 'TUIT ',
      ptit: 'PTIT ',
    };
    const wrong = dataset.institutions
      .filter(({ family }) => family)
      .filter(({ name, shortName, family }) => !(shortName ?? name).startsWith(shortOf[family ?? ''] ?? '?'))
      .map(({ name, shortName }) => shortName ?? name);
    // It joined VNU-HCM in 2019 and kept its name.
    expect(wrong).toEqual(['An Giang University']);
  });
});
