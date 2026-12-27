import { existsSync, readFileSync } from 'node:fs';

import { type InstitutionDataset, parseLoneSpellings } from '../../src/platforms/codeforces/ratings/institution-data';
import type { LocationOption } from '../../src/platforms/codeforces/ratings/location-options';
import { mergeOrganizations } from '../../src/platforms/codeforces/ratings/organizations';
import { readRatingsPage } from './codeforces-options';
import { loneSpellings } from './lone-spellings';
import { DATASET_FILE, LONE_SPELLINGS_FILE, RATINGS_FIXTURE } from './paths';

const dataset = JSON.parse(readFileSync(DATASET_FILE, 'utf8')) as InstitutionDataset;
const lone = parseLoneSpellings(readFileSync(LONE_SPELLINGS_FILE, 'utf8'));
const MIN_USERS = 10;

describe('loneSpellings', () => {
  it('lists the names that share their organization with no other name', () => {
    const options: LocationOption[] = [
      { value: '900', name: 'Alone School', count: 3 },
      { value: '7', name: 'Quiet Lab', count: 40 },
      { value: '20', name: 'Zed University', count: 12 },
      { value: '21', name: 'ZED UNIV.', count: 1 },
      { value: '30', name: 'Peking University', count: 2 },
      { value: '40', name: 'none', count: 5 },
    ];
    expect(parseLoneSpellings('').size).toBe(0);
    expect([...parseLoneSpellings(loneSpellings(options, dataset))]).toEqual([7, 900]);
  });
});

describe('the packaged lone spellings', () => {
  it('are there, ascending', () => {
    const ids = [...lone];
    expect(ids.length).toBeGreaterThan(15_000);
    expect(ids.every((id, at) => Number.isInteger(id) && id > (ids[at - 1] ?? 0))).toBe(true);
  });

  // The saved page is on a developer's machine only.
  it.skipIf(!existsSync(RATINGS_FIXTURE))('leave out no name that adds to the count of a listed organization', () => {
    const { organizations } = readRatingsPage(RATINGS_FIXTURE);
    const read = organizations.filter(({ count, value }) => count >= MIN_USERS || !lone.has(Number(value)));
    expect(read.length).toBeLessThan(organizations.length / 3);
    expect(mergeOrganizations(read, dataset, MIN_USERS)).toEqual(mergeOrganizations(organizations, dataset, MIN_USERS));
  });
});
