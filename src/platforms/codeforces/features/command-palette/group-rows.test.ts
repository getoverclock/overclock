import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { OrganizationIndex, PeopleIndex } from '@/platforms/codeforces/people/people-search';
import type { InstitutionDataset } from '@/platforms/codeforces/ratings/institution-data';
import { groupUnit, mergeOrganizations, organizationGroups } from '@/platforms/codeforces/ratings/organizations';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import type { PaletteItem } from './palette-list';
import { renderItems } from './palette-list';
import { organizationListItems, type PeopleSearch } from './people-rows';

const shipped = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../../../public/institutions/institutions.json'), 'utf8'),
) as InstitutionDataset;
const withoutLogos: InstitutionDataset = {
  ...shipped,
  institutions: shipped.institutions.map((institution) => ({ ...institution, logo: null })),
};

function searchIn(dataset: InstitutionDataset): PeopleSearch {
  const options = dataset.institutions.map(({ keys, name }, at) => ({
    value: String(at),
    name: keys[0] ?? name,
    count: 20,
  }));
  const entries = mergeOrganizations(options, dataset);
  return {
    people: new PeopleIndex([]),
    byHandle: new Map(),
    details: new Map(),
    pictures: {},
    organizations: new OrganizationIndex(entries, organizationGroups(entries, dataset)),
  };
}

function drawn(item: PaletteItem): HTMLElement {
  const row = renderItems({
    items: [item],
    active: 0,
    settings: DEFAULT_SETTINGS,
    onHover: () => undefined,
    onChoose: () => undefined,
  }).find((node) => node.classList.contains('oc-palette__item'));
  if (!row) throw new Error(`no row for ${item.title}`);
  return row;
}

const pathsOf = (row: HTMLElement): (string | null)[] =>
  [...row.querySelectorAll('.oc-palette__tile path')].map((path) => path.getAttribute('d'));

describe.each([
  ['with every logo', shipped],
  ['without logos', withoutLogos],
])('every group of the data, %s', (_name, dataset) => {
  const search = searchIn(dataset);
  const rows = organizationListItems(search, '').rows.filter(({ members }) => members);
  const rowOf = (name: string): PaletteItem => {
    const row = rows.find(({ title }) => title.startsWith(name));
    if (!row) throw new Error(`no row for ${name}`);
    return row;
  };
  const schoolSigns = new Set(
    dataset.groups.filter(({ kind }) => kind !== 'companies').flatMap(({ name }) => pathsOf(drawn(rowOf(name)))),
  );

  it('has a row that says what it holds and how many', () => {
    expect(rows).toHaveLength(dataset.groups.length);
    // A member without a spelling of its own is on no list of Codeforces, so the row does not count it.
    const onCodeforces = new Set(dataset.institutions.filter(({ keys }) => keys.length > 0).map(({ id }) => id));
    for (const group of dataset.groups) {
      const count = group.members.filter((id) => onCodeforces.has(id)).length;
      expect(rowOf(group.name).sub, group.name).toBe(`Group of ${String(count)} ${groupUnit(group)}`);
    }
  });

  it('never calls a group of companies institutes, and never gives it the sign of a school', () => {
    expect(schoolSigns.size).toBeGreaterThan(0);
    const companies = dataset.groups.filter(({ kind }) => kind === 'companies');
    expect(companies.length).toBeGreaterThan(0);
    for (const { name } of companies) {
      const row = drawn(rowOf(name));
      expect(row.textContent, name).toMatch(/Group of \d+ companies/);
      expect(row.textContent, name).not.toMatch(/institut|universit|school|campus/i);
      expect(
        pathsOf(row).filter((path) => schoolSigns.has(path)),
        name,
      ).toEqual([]);
    }
  });

  it('gives a company without a logo the sign of a building, not the one of a school', () => {
    const members = organizationListItems(search, 'Big Tech').rows;
    expect(members).toHaveLength(24);
    for (const member of members) {
      const row = drawn(member);
      const paths = pathsOf(row);
      expect(
        paths.some((path) => schoolSigns.has(path)),
        member.title,
      ).toBe(false);
      expect(paths.length > 0 || row.querySelector('.is-logo img') !== null, member.title).toBe(true);
    }
  });

  it('puts two to four logos in the tile of a group of companies, never a word, else the building sign', () => {
    const words = new Set(dataset.institutions.filter(({ wordLogo }) => wordLogo).map(({ logo }) => logo));
    const symbols = new Set(dataset.institutions.filter(({ logo, wordLogo }) => logo && !wordLogo).map(({ id }) => id));
    for (const { name, kind, members } of dataset.groups) {
      if (kind !== 'companies') continue;
      const row = drawn(rowOf(name));
      const logos = [...row.querySelectorAll('.is-logos img')].map((image) =>
        String(image.getAttribute('src')?.split('/').at(-1)),
      );
      const possible = members.filter((id) => symbols.has(id)).length;
      expect(logos, name).toHaveLength(possible < 2 ? 0 : Math.min(4, possible));
      expect(
        logos.filter((logo) => words.has(logo)),
        name,
      ).toEqual([]);
      expect(pathsOf(row).length > 0, name).toBe(possible < 2);
    }
  });

  it.each(['company', 'companies'])('"%s" finds the groups of companies', (typed) => {
    const found = organizationListItems(search, typed).rows.filter(({ members }) => members);
    expect(found.map(({ members }) => members?.section)).toEqual(['companies', 'companies', 'companies', 'companies']);
  });
});

it('calls IIT institutes and Big Tech companies', () => {
  const units = new Map(shipped.groups.map((group) => [group.id, groupUnit(group)]));
  expect([units.get('iit'), units.get('bigtech'), units.get('ivy'), units.get('uc')]).toEqual([
    'institutes',
    'companies',
    'universities',
    'campuses',
  ]);
  expect(groupUnit({ kind: 'league', unit: 'organizations' })).toBe('organizations');
});
