import { describe, expect, it } from 'vitest';

import type { Institution, InstitutionDataset, InstitutionGroup } from './institution-data';
import {
  groupMatches,
  isWithinOneEdit,
  mergeOrganizations,
  mergeOrganizationsInSteps,
  namesNoOrganization,
  organizationGroups,
  searchOrganizations,
  searchWithTypingErrors,
} from './organizations';

const option = (value: string, name: string, count: number) => ({ value, name, count });

const bombay: Institution = {
  id: '02qyf5152',
  name: 'Indian Institute of Technology Bombay',
  shortName: 'IIT Bombay',
  family: 'iit',
  country: 'IN',
  city: 'Mumbai',
  displayCity: null,
  lat: 19.13,
  lng: 72.91,
  domain: 'iitb.ac.in',
  logo: null,
  keys: ['iit bombay', 'iitb'],
  aliases: ['iitb', 'iit'],
};
const dataset: InstitutionDataset = {
  version: 1,
  generatedAt: '2026-12-20',
  institutions: [bombay],
  groups: [
    {
      id: 'iit',
      name: 'Indian Institutes of Technology',
      shortName: 'IIT',
      kind: 'family',
      country: 'IN',
      members: [bombay.id],
    },
  ],
};

const delhi: Institution = {
  ...bombay,
  id: 'delhi',
  name: 'Indian Institute of Technology Delhi',
  shortName: 'IIT Delhi',
  city: 'New Delhi',
  keys: ['iit delhi'],
  aliases: ['iitd'],
};
const twoCampuses: InstitutionDataset = {
  ...dataset,
  institutions: [bombay, delhi],
  groups: dataset.groups.map((group) => ({ ...group, members: [bombay.id, delhi.id] })),
};

describe('mergeOrganizations', () => {
  it('counts small spellings into their organization and leaves out what stays under the limit', () => {
    const entries = mergeOrganizations(
      [
        option('4', 'IIT Bombay', 900),
        option('5', 'IITB', 7),
        option('6', 'Abes', 8),
        option('7', 'ABES ', 6),
        option('8', 'Tiny', 9),
      ],
      dataset,
      10,
    );
    expect(entries.map((entry) => [entry.name, entry.count])).toEqual([
      ['IIT Bombay', 907],
      ['Abes', 14],
    ]);
  });

  it('makes one entry per normalized name with the counts summed, largest spelling first', () => {
    const entries = mergeOrganizations(
      [option('1', 'NIT Agartala', 328), option('2', 'NIT Agartala , 283', 2), option('3', 'MIT', 40)],
      null,
    );
    expect(entries.map((entry) => [entry.name, entry.count, entry.variants.map((variant) => variant.value)])).toEqual([
      ['NIT Agartala', 330, ['1', '2']],
      ['MIT', 40, ['3']],
    ]);
  });

  it('joins the keys the dataset maps to one institution and names it by its short name', () => {
    const [entry] = mergeOrganizations([option('4', 'IIT Bombay', 900), option('5', 'IITB', 120)], dataset);
    expect(entry).toMatchObject({ id: bombay.id, name: 'IIT Bombay', fullName: bombay.name, count: 1020 });
  });
});

describe('mergeOrganizationsInSteps', () => {
  it('yields every 300 options and entries and ends with the same entries as one merge', () => {
    const options = Array.from({ length: 1000 }, (_, at) => option(String(at), `School ${at}`, 1000 - at));
    const steps = mergeOrganizationsInSteps(options, dataset);
    let yields = 0;
    let step = steps.next();
    for (; !step.done; step = steps.next()) yields++;
    expect(yields).toBe(6);
    expect(step.value).toEqual(mergeOrganizations(options, dataset));
  });
});

describe('organizationGroups', () => {
  it('lists the row that names the family with no campus under the family and counts it', () => {
    const entries = mergeOrganizations(
      [option('4', 'IIT Bombay', 900), option('9', 'IIT Delhi', 800), option('8', 'IIT', 30)],
      twoCampuses,
    );
    const [family] = organizationGroups(entries, twoCampuses);
    expect(family?.members.map((member) => member.name)).toEqual(['IIT Bombay', 'IIT Delhi', 'IIT']);
    expect(family?.count).toBe(1730);
  });

  it('sorts leagues and families together by users, and leaves out a group with one institution', () => {
    const options = [option('4', 'IIT Bombay', 900), option('9', 'IIT Delhi', 800), option('5', 'Old School', 60)];
    const order = (data: InstitutionDataset) =>
      organizationGroups(mergeOrganizations(options, data), data).map(({ group }) => group.id);
    const old = { ...bombay, id: 'old', name: 'Old School', shortName: null, keys: ['old school'], aliases: [] };
    const league = {
      id: 'two',
      name: 'Two',
      shortName: 'Two',
      kind: 'league',
      country: null,
      members: ['old', 'delhi'],
    };
    const data = {
      ...twoCampuses,
      institutions: [...twoCampuses.institutions, old],
      groups: [league, ...twoCampuses.groups],
    } as InstitutionDataset;
    expect(order(data)).toEqual(['iit', 'two']);
    expect(order({ ...data, groups: [{ ...league, members: ['old'] } as InstitutionGroup] })).toEqual([]);
  });
});

describe('searchOrganizations', () => {
  const entries = mergeOrganizations(
    [
      option('4', 'IIT Bombay', 900),
      option('6', 'Smith Bombay College', 5000),
      option('3', 'MIT', 40),
      option('7', 'Summit School', 900),
    ],
    dataset,
  );
  it('finds an institution by alias, short name and full name, exact matches first', () => {
    expect(searchOrganizations(entries, 'iitb')[0]?.name).toBe('IIT Bombay');
    expect(searchOrganizations(entries, 'iit').map((entry) => entry.name)).toEqual(['IIT Bombay']);
    expect(searchOrganizations(entries, 'iit bombay')[0]?.name).toBe('IIT Bombay');
    expect(searchOrganizations(entries, 'Indian Institute of Technology Bombay')[0]?.name).toBe('IIT Bombay');
    expect(searchOrganizations(entries, 'mit').map((entry) => entry.name)).toEqual([
      'MIT',
      'Smith Bombay College',
      'Summit School',
    ]);
  });
});

describe('searchOrganizations order', () => {
  const names = (options: ReturnType<typeof option>[], text: string, data: InstitutionDataset | null = twoCampuses) =>
    searchOrganizations(mergeOrganizations(options, data), text).map((entry) => entry.name);

  it('finds an acronym that is a key of the institution but no spelling on the page', () => {
    expect(names([option('4', 'IIT Bombay', 900), option('9', 'IIT Delhi', 1800)], 'iitb')).toEqual(['IIT Bombay']);
  });

  it('never matches an alias from its middle, where another acronym only shares letters', () => {
    const tyumen = {
      ...bombay,
      id: 'tyumen',
      name: 'University of Tyumen',
      shortName: null,
      keys: [],
      aliases: ['тюмгу'],
    };
    const data = { ...dataset, institutions: [{ ...tyumen, keys: ['university tyumen'] }], groups: [] };
    expect(names([option('1', 'University of Tyumen', 50)], 'МГУ', data)).toEqual([]);
    expect(names([option('1', 'University of Tyumen', 50)], 'ТюмГУ', data)).toEqual(['University of Tyumen']);
  });

  it('finds an organization by its city, after the ones with the word in their name', () => {
    const options = [option('4', 'IIT Bombay', 900), option('1', 'Mumbai School', 20)];
    expect(names(options, 'mumbai')).toEqual(['Mumbai School', 'IIT Bombay']);
  });
});

describe('searchWithTypingErrors', () => {
  const entries = mergeOrganizations(
    [option('4', 'IIT Bombay', 900), option('2', 'IIIT Bangalore', 491), option('3', 'MIT', 40)],
    dataset,
  );
  const found = (text: string) => searchWithTypingErrors(entries, text).map((entry) => entry.name);

  it('allows one typing error per word', () => {
    expect(found('banglore')).toEqual(['IIIT Bangalore']);
    expect(found('iit bomaby')).toEqual(['IIT Bombay']);
    expect(found('mubmai')).toEqual(['IIT Bombay']);
    expect(found('bnglore')).toEqual([]);
  });

  it('leaves short words alone, which have too many neighbours', () => {
    expect(found('nit')).toEqual([]);
  });

  it.each([
    ['bangalore', 'banglore', true],
    ['banglore', 'bangalore', true],
    ['delhi', 'dehli', true],
    ['delhi', 'delho', true],
    ['delhi', 'delhi', true],
    ['delhi', 'dhli', false],
    ['delhi', 'dhle', false],
    ['delhi', 'delhixx', false],
  ])('%s and %s are within one edit: %s', (a, b, within) => {
    expect(isWithinOneEdit(a, b)).toBe(within);
  });
});

describe('names of a whole family, and names of no organization', () => {
  const chennai = {
    ...bombay,
    id: 'chennai',
    name: 'Vellore Tech Chennai',
    shortName: 'VIT Chennai',
    keys: ['vit chennai'],
    aliases: ['vit'],
  };
  const vellore = { ...chennai, id: 'vellore', name: 'Vellore Tech', shortName: 'VIT Vellore', keys: ['vit vellore'] };
  const pune = {
    ...chennai,
    id: 'pune',
    name: 'Vishwakarma Pune',
    shortName: null,
    keys: ['vishwakarma pune'],
    aliases: ['vit'],
  };
  const data: InstitutionDataset = {
    ...dataset,
    institutions: [chennai, vellore, pune],
    groups: [
      {
        id: 'vit',
        name: 'Vellore Tech',
        shortName: 'VIT',
        kind: 'family',
        country: 'IN',
        members: ['chennai', 'vellore'],
        keys: ['vit', 'vit university'],
      },
    ],
    notOrganizations: ['none', 'home alone'],
  };
  const options = [
    option('1', 'VIT Chennai', 90),
    option('2', 'VIT Vellore', 80),
    option('3', 'VIT', 70),
    option('4', 'VIT University', 60),
    option('5', 'Vishwakarma Pune', 500),
    option('6', 'none', 400),
    option('7', 'Home  Alone', 3),
  ];
  const entries = mergeOrganizations(options, data);

  it('lists a name of the whole family under the family, whatever number of words it has', () => {
    const [family] = organizationGroups(entries, data);
    expect(family?.members.map((member) => member.name)).toEqual([
      'VIT Chennai',
      'VIT Vellore',
      'VIT',
      'VIT University',
    ]);
    expect(family?.count).toBe(300);
  });

  it('takes the bare name from the members of the family only', () => {
    const terms = (id: string) => entries.find((entry) => entry.id === id)?.terms;
    expect(terms('chennai')).not.toContain('vit');
    expect(terms('pune')).toContain('vit');
  });

  it('finds the family by each of its names', () => {
    const [group] = data.groups;
    expect(group && ['vit', 'vit univ', 'vellore'].every((text) => groupMatches(group, text))).toBe(true);
    expect(group && groupMatches(group, 'tech')).toBe(false);
  });

  it('gives no row to an answer that names no organization', () => {
    expect(entries.map((entry) => entry.name)).not.toContain('none');
    expect(searchOrganizations(entries, 'none')).toEqual([]);
    expect(searchOrganizations(entries, 'home alone')).toEqual([]);
    expect(searchWithTypingErrors(entries, 'nonee')).toEqual([]);
    expect(namesNoOrganization(' None', data)).toBe(true);
    expect(namesNoOrganization('none', dataset)).toBe(false);
  });
});

describe('a bare acronym that no institution owns', () => {
  const first = {
    ...bombay,
    id: 'first',
    name: 'Zeta Quay',
    shortName: null,
    keys: ['zeta quay'],
    aliases: ['zqt'],
  };
  const second = { ...first, id: 'second', name: 'Zurich Quality', keys: ['zurich quality'] };
  const data: InstitutionDataset = { ...dataset, institutions: [first, second], groups: [] };
  const entries = mergeOrganizations(
    [
      option('1', 'Zeta Quay', 900),
      option('2', 'ZQT', 30),
      option('3', 'Zurich Quality', 40),
      option('4', 'ZQT Lyceum', 700),
    ],
    data,
  );

  it('comes first in a search for it, then each institution it may mean, then longer names', () => {
    expect(searchOrganizations(entries, 'zqt').map((entry) => entry.name)).toEqual([
      'ZQT',
      'Zeta Quay',
      'Zurich Quality',
      'ZQT Lyceum',
    ]);
  });

  it('stays a row of its own with no institution, and typing errors reach it like any other', () => {
    const row = entries.find((entry) => entry.name === 'ZQT');
    expect(row?.institution).toBeNull();
    expect(row?.count).toBe(30);
    expect(searchWithTypingErrors(entries, 'zqtt').map((entry) => entry.name)).toContain('ZQT');
  });
});
