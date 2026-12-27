import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { InstitutionDataset } from '../../src/platforms/codeforces/ratings/institution-data';
import { normalizeOrganizationName } from '../../src/platforms/codeforces/ratings/organization-names';
import { mergeOrganizations, searchOrganizations } from '../../src/platforms/codeforces/ratings/organizations';
import { GROUPS } from './groups';
import { isObviousNonName } from './not-organizations';
import { DATASET_FILE } from './paths';
import { AMBIGUOUS_ACRONYMS, DECIDED_ACRONYMS } from './reviewed';

const dataset = JSON.parse(readFileSync(DATASET_FILE, 'utf8')) as InstitutionDataset;
const byId = new Map(dataset.institutions.map((institution) => [institution.id, institution]));
const titleOf = (id: string): string | undefined => byId.get(id)?.shortName ?? byId.get(id)?.name;
const ownersOf = (term: string): string[] =>
  dataset.institutions
    .filter(({ keys, aliases }) => keys.includes(term) || aliases.includes(term))
    .map(({ id }) => id)
    .sort();

/** The picker's rows for Codeforces spellings with their users. */
const search = (query: string, options: Readonly<Record<string, number>>): string[] =>
  searchOrganizations(
    mergeOrganizations(
      Object.entries(options).map(([name, count], at) => ({ value: String(at), name, count })),
      dataset,
    ),
    query,
  ).map((entry) => entry.name);

describe('the packaged names answer the searches of the product review', () => {
  it.each([
    ['iitb', 'Indian Institute of Technology Bombay', 'IIT Bombay'],
    ['pku', 'Peking University', 'Peking University'],
    ['iisc', 'Indian Institute of Science', 'Indian Institute of Science'],
    ['misis', 'Moscow ISiS', 'MISIS'],
    ['sjtu', 'Shanghai Jiao Tong University', 'Shanghai Jiao Tong University'],
    ['itmo', 'ITMO University', 'ITMO University'],
    ['ИТМО', 'ITMO University', 'ITMO University'],
    ['清华', 'Tsinghua University', 'Tsinghua University'],
    ['北京大学', 'Peking University', 'Peking University'],
    ['東京大学', 'The University of Tokyo', 'The University of Tokyo'],
  ])('%s finds the row of %s', (query, spelling, title) => {
    const others = { 'University of Tyumen': 900, 'IIT BHU Varanasi': 900, 'Fuzhou University': 900 };
    expect(search(query, { ...others, [spelling]: 20 })[0]).toBe(title);
  });

  it('puts Moscow State before the University of Tyumen, whose acronym ends in the same letters', () => {
    const rows = search('МГУ', { 'Moscow State University': 272, TumGU: 900 });
    expect(rows[0]).toBe('Moscow State University');
    expect(search('Московский', { 'Moscow State University': 272, TumGU: 900 })).toEqual(['Moscow State University']);
  });
});

describe('a shared acronym or name never leads to one namesake', () => {
  it.each([
    ['msu', ['010pmpe69', '05hs6h993']],
    ['bsu', ['021036w13', '05pn4yv70', '054gw3b40']],
    ['nsu', ['05wdbfp45', '04t2ss102']],
    ['hust', ['00p991c53', '04nyv3z04']],
    ['ntu', ['02e7b5302', '05bqach95']],
  ])('%s is an alias of every owner and the spelling of none', (acronym, owners) => {
    expect(ownersOf(acronym)).toEqual(expect.arrayContaining(owners));
    expect(dataset.institutions.filter(({ keys }) => keys.includes(acronym))).toEqual([]);
  });

  it('keeps every ambiguous acronym out of the keys and titles, and gives it to every candidate as an alias', () => {
    const named = [...AMBIGUOUS_ACRONYMS.keys()];
    expect(named).toEqual(expect.arrayContaining(['mit', 'sust', 'ustc', 'vsu', 'msu', 'bsu']));
    const owned = dataset.institutions.flatMap(({ keys }) => keys);
    expect(owned.filter((key) => AMBIGUOUS_ACRONYMS.has(key))).toEqual([]);
    const titles = dataset.institutions.map(({ id }) => normalizeOrganizationName(titleOf(id) ?? ''));
    expect(titles.filter((title) => AMBIGUOUS_ACRONYMS.has(title))).toEqual([]);
    const missing = [...AMBIGUOUS_ACRONYMS].flatMap(([acronym, candidates]) =>
      candidates
        .filter((id) => byId.has(id) && !byId.get(id)?.aliases.includes(acronym))
        .map((id) => `${acronym} ${id}`),
    );
    expect(missing).toEqual([]);
  });

  it('gives a decided acronym to its one institution and never decides one twice', () => {
    for (const [acronym, id] of DECIDED_ACRONYMS) expect(byId.get(id)?.keys, acronym).toContain(acronym);
    expect([...DECIDED_ACRONYMS.keys()].filter((acronym) => AMBIGUOUS_ACRONYMS.has(acronym))).toEqual([]);
  });

  it('shows a bare "MIT" as its own row and still finds Massachusetts and Manipal', () => {
    const options = {
      MIT: 201,
      'Massachusetts Institute of Technology (MIT)': 48,
      'Manipal Institute of Technology': 60,
    };
    expect(search('mit', options).sort()).toEqual([
      'MIT',
      'Manipal Institute of Technology',
      'Massachusetts Institute of Technology',
    ]);
  });

  it('lists the owners of an acronym with the largest first', () => {
    expect(search('msu', { 'Michigan State University': 40, 'Moscow State University': 272 })).toEqual([
      'Moscow State University',
      'Michigan State University',
    ]);
  });

  it('gives a family its bare name and no institution', () => {
    const familyKeys = GROUPS.flatMap((group) => group.keys ?? []);
    expect(familyKeys).toEqual(
      expect.arrayContaining(['iit', 'nit', 'vit', 'uc', 'university california', 'fast nuces']),
    );
    const taken = dataset.institutions.filter(({ keys }) => keys.some((key) => familyKeys.includes(key)));
    expect(taken.map(({ id }) => id)).toEqual([]);
    for (const { family, aliases } of dataset.institutions) {
      const own = GROUPS.find((group) => group.id === family)?.keys ?? [];
      expect(aliases.filter((alias) => own.includes(alias))).toEqual([]);
    }
  });

  it('keeps UFG in Brazil and the Cyrillic acronym in Russia', () => {
    expect(ownersOf('ufg')).toEqual(['0039d5757']);
    expect(ownersOf('мгу').map((id) => byId.get(id)?.country)).toEqual(['RU']);
  });

  it('gives a full name to its owner only, so an alias cannot cross to a namesake', () => {
    const owners = new Map(dataset.institutions.flatMap(({ id, keys }) => keys.map((key) => [key, id] as const)));
    const crossed = dataset.institutions.flatMap(({ id, aliases }) =>
      aliases.filter((alias) => alias.includes(' ') && (owners.get(alias) ?? id) !== id),
    );
    expect(crossed).toEqual([]);
  });
});

describe('titles', () => {
  it.each([
    ['0039d5757', 'Universidade Federal de Goiás'],
    ['003szmg30', 'VNU-HCM International University'],
    ['001ekgz09', 'Babu Banarasi Das University'],
    ['00h55v928', 'Helwan University'],
    ['002tchr49', 'Jawaharlal Nehru Technological University, Hyderabad'],
    ['00jxshx33', 'South Valley University'],
    ['00rjdhd62', 'Zhejiang Wanli University'],
    ['01zzkcm34', 'Irkutsk National Research Technical University'],
    ['05fw97k56', 'Siberian Federal University'],
    ['019vsm959', 'MISIS'],
    ['02qyf5152', 'IIT Bombay'],
    ['042nb2s44', 'Massachusetts Institute of Technology'],
  ])('%s is %s', (id, title) => {
    expect(titleOf(id)).toBe(title);
  });

  it('names all of Universidad de Buenos Aires, not one faculty', () => {
    expect(titleOf('0081fs513')).toMatch(/Buenos Aires/u);
  });

  it('holds no known typo, faculty prefix, hash or unit of a user spelling', () => {
    const typo =
      /feredal|univeristy|universty|unversity|univercity|insitut|institue|technolngy|shcool|menofia|banarsi das|techniology/iu;
    const unit = /^(?:fci|fcai|bfcai|dept|faculty of (?:computer|engineering|science))\b|\s(?:U|SU|FU|STU)$/iu;
    const wrong = dataset.institutions
      .map(({ id }) => titleOf(id) ?? '')
      .filter((title) => typo.test(title) || unit.test(title) || /^[a-z]+$/u.test(title));
    expect(wrong).toEqual([]);
  });
});

describe('campuses', () => {
  it('keeps VIT Vellore and VIT Chennai apart, each with its own spellings and city', () => {
    const chennai = byId.get('x-vitchennai');
    const vellore = byId.get('00qzypv28');
    expect([vellore?.shortName, vellore?.city]).toEqual(['VIT Vellore', 'Vellore']);
    expect([chennai?.shortName, chennai?.city, chennai?.logo]).toEqual(['VIT Chennai', 'Chennai', null]);
    expect(vellore?.keys.filter((key) => key.includes('chennai'))).toEqual([]);
    expect(chennai?.keys.filter((key) => !key.includes('chennai'))).toEqual([]);
  });

  it('gives a member of a campus family no spelling that names the city of another member', () => {
    for (const id of ['vit', 'hse', 'fast']) {
      const members = (dataset.groups.find((group) => group.id === id)?.members ?? []).flatMap(
        (member) => byId.get(member) ?? [],
      );
      for (const member of members)
        for (const other of members) {
          const city = normalizeOrganizationName(other.city ?? '');
          // VIT itself is named after its first city.
          if (other === member || city === 'vellore') continue;
          expect(member.keys.filter((key) => key.includes(city))).toEqual([]);
        }
    }
  });

  it.each([
    ['iit', 23],
    ['nit', 31],
    ['iiit', 30],
    ['bits', 4],
    ['uc', 10],
    ['iiser', 7],
    ['vit', 4],
    ['vnu', 20],
    ['fast', 6],
    ['hse', 4],
    ['tuit', 3],
    ['ptit', 2],
  ])('family %s has %i members, each marked with it', (id, count) => {
    const group = dataset.groups.find((candidate) => candidate.id === id);
    expect(group?.kind).toBe('family');
    expect(group?.members).toHaveLength(count);
    expect(group?.members.map((member) => byId.get(member)?.family)).toEqual(Array<string>(count).fill(id));
  });

  it('puts Moscow State and Saint Petersburg State into no group', () => {
    const grouped = new Set(dataset.groups.flatMap((group) => group.members));
    expect([grouped.has('010pmpe69'), grouped.has('023znxa73')]).toEqual([false, false]);
  });
});

describe('names that are no organization', () => {
  const denied = new Set(dataset.notOrganizations);

  it('holds the values the review named and the obvious non-names', () => {
    for (const name of ['None@', 'student', 'NA', 'no', '# school', 'UnEmployed !!!', 'horny'])
      expect(denied, name).toContain(normalizeOrganizationName(name));
    expect(['na', '51', '!', '---'].map(isObviousNonName)).toEqual([true, true, true, true]);
    expect(['清华', 'mit', 'cyf', '0x3f club'].map(isObviousNonName)).toEqual([false, false, false, false]);
  });

  it('never holds a name an institution or a family owns', () => {
    const owned = [
      ...dataset.institutions.flatMap(({ keys }) => keys),
      ...dataset.groups.flatMap(({ keys }) => keys ?? []),
    ];
    expect(owned.filter((key) => denied.has(key))).toEqual([]);
  });
});
