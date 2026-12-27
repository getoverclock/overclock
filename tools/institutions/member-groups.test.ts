import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { InstitutionDataset, LogoAttribution } from '../../src/platforms/codeforces/ratings/institution-data';
import { mergeOrganizations, organizationGroups } from '../../src/platforms/codeforces/ratings/organizations';
import { isSchool } from '../../src/platforms/codeforces/ratings/schools';
import { GROUPS } from './groups';
import { isFreeLicense } from './logo-license';
import { ATTRIBUTION_FILE, DATASET_FILE } from './paths';

const dataset = JSON.parse(readFileSync(DATASET_FILE, 'utf8')) as InstitutionDataset;
const attributions = JSON.parse(readFileSync(ATTRIBUTION_FILE, 'utf8')) as LogoAttribution[];
const groupsOfKind = (kind: string) => dataset.groups.filter((group) => group.kind === kind);

/** The title of the organization that a Codeforces name belongs to; null for a name that stands alone. */
const ownerOf = (name: string): string | null => {
  const [entry] = mergeOrganizations([{ value: '1', name, count: 1 }], dataset);
  return entry?.institution ? entry.name : null;
};

describe('the spellings of companies', () => {
  it.each([
    ['Google UK Ltd', 'Google'],
    ['Amazon Web Services', 'Amazon'],
    ['Mail.Ru Group', 'VK'],
    ['Samsung Bangalore', 'Samsung Electronics'],
    ['Adobe', 'Adobe'],
    ['HCL technologies', 'HCLTech'],
    ['Uber Technologies Inc.', 'Uber'],
    ['Tinkoff Bank', 'T-Bank'],
    ['JP Morgan Chase', 'J.P. Morgan'],
    ['D. E. Shaw', 'D. E. Shaw'],
    ['pinely', 'Pinely'],
    ['SAP Labs India', 'SAP'],
  ])('%s is %s', (spelling, company) => {
    expect(ownerOf(spelling)).toBe(company);
  });

  it.each([
    'Dreaming of Google',
    'Google Developers Group',
    "Google's Boss",
    'Google DSC Obour',
    'Google Deepmind',
    'Yandex.Lyceum',
    'Microsoft Teams University',
    'Green Apple',
    'Apple, Harvard',
    'Samsung SDS',
    'Infosys Ltd (Ex company)',
    'Security Guard at Jane Street',
    'watchman at GRAVITON Capital',
    'Tinkoff Generation',
    'Grand line',
  ])('%s belongs to no company', (name) => {
    expect(ownerOf(name)).toBeNull();
  });
});

describe('groups that hold no university', () => {
  it('name a page that proves each member, which stays out of the package', () => {
    for (const group of GROUPS.filter(({ kind }) => kind !== 'league' && kind !== 'family')) {
      const proof = typeof group.proof === 'object' ? group.proof : [];
      expect(proof.map(([id]) => id)).toEqual(group.members);
      for (const [, name, source] of proof) expect(source, name).toMatch(/^https:\/\//u);
    }
    expect(dataset.groups.filter((group) => 'proof' in group)).toEqual([]);
  });

  it('show each company once', () => {
    const members = groupsOfKind('companies').flatMap((group) => group.members);
    expect(new Set(members).size).toBe(members.length);
    expect(groupsOfKind('companies').map(({ id, members: own }) => [id, own.length])).toEqual([
      ['bigtech', 24],
      ['itservices', 9],
      ['finance', 8],
      ['software', 13],
    ]);
  });

  it('show a logo only from a file with a free license', () => {
    const members = new Set(groupsOfKind('companies').flatMap((group) => group.members));
    const owned = attributions.filter(
      ({ institution, license }) => members.has(institution) && !isFreeLicense(license),
    );
    expect(owned.map(({ institution }) => institution)).toEqual([]);
  });

  it('are listed with a company of five people', () => {
    const options = [
      { value: '1', name: 'Google', count: 400 },
      { value: '2', name: 'Alibaba', count: 5 },
    ];
    const [group] = organizationGroups(mergeOrganizations(options, dataset, 5), dataset);
    expect([group?.group.id, group?.count]).toEqual(['bigtech', 405]);
  });
});

describe('the spellings of schools', () => {
  it.each([
    ['Farzanegan 5 Fateh', 'Farzanegan School'],
    ['Allame Helli 3', 'Allameh Helli High Schools'],
    ['NIS PMd Aktobe', 'Nazarbayev Intellectual Schools'],
    ['BIL Oskemen', 'Bilim-Innovation Lyceums'],
    ['THPT chuyên Lê Khiết', 'Lê Khiết High School for the Gifted'],
    ['Perm, school 9', 'School 9, Perm'],
  ])('%s is %s', (spelling, school) => {
    expect(ownerOf(spelling)).toBe(school);
  });

  it.each([
    'SOI',
    'EOI',
    'GSHS',
    'NIS BIL',
    'BIL',
    'KTL',
    'Soltani',
    'Tokyo KTL',
    'THPT chuyên Lê Hồng Phong',
    'THPT Chuyên Lê Quý Đôn',
  ])('%s belongs to no school', (name) => {
    expect(ownerOf(name)).toBeNull();
  });
});

describe('groups of schools and olympiads', () => {
  const members = new Set([...groupsOfKind('schools'), ...groupsOfKind('olympiads')].flatMap((group) => group.members));
  const institutions = dataset.institutions.filter(({ id }) => members.has(id));

  it('mark every member as a school, so no "Nearby", map or place shows for it', () => {
    expect(institutions).toHaveLength(members.size);
    expect(institutions.filter((institution) => !isSchool(institution))).toEqual([]);
  });

  // A family may hold a school: VNU-HCM runs the High School for the Gifted.
  it('share no member with a league or a group of companies', () => {
    const others = [...groupsOfKind('league'), ...groupsOfKind('companies')];
    expect(others.flatMap((group) => group.members).filter((id) => members.has(id))).toEqual([]);
  });

  it('show no logo from a site or the favicon service, whose owner no page names', () => {
    const unknown = attributions.filter(
      ({ institution, rung }) => members.has(institution) && (rung === 'website' || rung === 'favicon'),
    );
    expect(unknown.map(({ institution }) => institution)).toEqual([]);
  });
});
