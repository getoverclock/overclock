import type { LiveHandle } from './handle-lookup';
import { OrganizationIndex, PeopleIndex, pickLiveHandles } from './people-search';
import type { Person, PersonSource } from './people-store';

const person = (handle: string, sources: PersonSource[], rating = 1500, name = '', visitedAt = 0): Person => ({
  handle,
  name,
  rating,
  sources,
  visitedAt,
});

const handles = (found: readonly Person[]): string[] => found.map((p) => p.handle);
const searchPeople = (index: PeopleIndex, query: string, limit: number): Person[] => index.search(query, limit);

describe('searchPeople', () => {
  const index = new PeopleIndex([
    person('tourist', ['top'], 3400, 'Gennady Korotkevich'),
    person('toufiq', ['visited'], 1300, '', 10),
    person('tourmaline', ['visited'], 1700, '', 5),
    person('Rohit_Sharma', ['organization'], 1200),
    person('coder_tou', ['friend'], 1000),
    person('rk', ['friend'], 2000, 'Rohit Kumar'),
    person('stoutman', ['organization'], 2500),
  ]);

  it('ranks a handle prefix above a match inside, whatever the tier', () => {
    expect(handles(searchPeople(index, 'tou', 10))).toEqual([
      'tourmaline',
      'toufiq',
      'tourist',
      'coder_tou',
      'stoutman',
    ]);
  });

  it('ranks by the match first (exact handle, start of the handle or of a name word, inside), then by tier', () => {
    const bands = new PeopleIndex([
      person('MDTousifmemon', ['friend'], 800),
      person('tourist', ['top'], 3400),
      person('tou', ['top'], 900),
      person('Rk', ['friend'], 1000, 'Tou Rana'),
      person('touchy', ['friend'], 1200),
      person('toubab', ['organization'], 2900),
    ]);
    expect(handles(searchPeople(bands, 'tou', 10))).toEqual([
      'tou',
      'touchy',
      'Rk',
      'toubab',
      'tourist',
      'MDTousifmemon',
    ]);
  });

  it('keeps matching friends past the limit, in rank order, and nobody else', () => {
    const crowd = new PeopleIndex([
      ...Array.from({ length: 9 }, (_, i) => person(`shu${String(i)}`, ['organization'], 3000 - i)),
      person('pushup', ['friend'], 0),
      person('Shurik', ['friend'], 0),
      person('crash_shu', ['friend'], 900),
    ]);
    const found = crowd.match('shu', 3, 12).map((match) => match.person.handle);
    expect(found).toEqual(['Shurik', 'shu0', 'shu1', 'crash_shu', 'pushup']);
    expect(crowd.found).toBe(12);
    const many = new PeopleIndex(Array.from({ length: 30 }, (_, i) => person(`shu${String(i)}`, ['friend'], 0)));
    expect(many.match('shu', 6, 12)).toHaveLength(12);
  });

  it('inside one band and tier puts a higher rating first', () => {
    const tier = new PeopleIndex([person('rohit99', ['friend'], 800), person('rohitx', ['friend'], 2000)]);
    expect(handles(searchPeople(tier, 'rohit', 10))).toEqual(['rohitx', 'rohit99']);
  });

  it('finds people by any part of their name, case-insensitive, and by a full name', () => {
    expect(handles(searchPeople(index, 'Rohit', 10))).toEqual(['rk', 'Rohit_Sharma']);
    expect(handles(searchPeople(index, 'korot', 10))).toEqual(['tourist']);
    expect(handles(searchPeople(index, 'gennady k', 10))).toEqual(['tourist']);
  });

  it('needs two characters and reads @ as part of no handle', () => {
    expect(searchPeople(index, 't', 10)).toEqual([]);
    expect(handles(searchPeople(index, '@touri', 10))).toEqual(['tourist']);
  });
});

describe('PeopleIndex full names', () => {
  const index = new PeopleIndex([
    person('tourist', ['top'], 3400, 'Gennady Korotkevich'),
    person('asha7', ['organization'], 1400, 'Asha Devi Menon'),
    person('jlp', ['organization'], 1500, 'José Łukasz Peña-Ortiz'),
    person('ivan_test', ['visited'], 1600, 'Иван Тестов', 1),
    person('obr', ['friend'], 1700, 'Nora O’Brien'),
    person('john_smithers', ['friend'], 1800),
    person('KumarCodes', ['friend'], 1300, 'Dev'),
  ]);
  const found = (query: string): string[] => handles(index.search(query, 10));

  it.each([
    ['korotkevich gennady', 'tourist'],
    ['Gennady Korotkevich', 'tourist'],
    ['gen kor', 'tourist'],
    ['kor g', 'tourist'],
    ['KOROTKEVICH, Gennady', 'tourist'],
    ['korotkevich,gennady', 'tourist'],
    ['gennady tourist', 'tourist'],
    ['tourist', 'tourist'],
    ['asha menon', 'asha7'],
    ['menon devi asha', 'asha7'],
    ['jose', 'jlp'],
    ['lukasz jose', 'jlp'],
    ['pena-ortiz josé', 'jlp'],
    ['ortiz pena', 'jlp'],
    ['тестов иван', 'ivan_test'],
    ["o'brien nora", 'obr'],
    ['obrien', 'obr'],
    ['john smithers', 'john_smithers'],
    ['smi john', 'john_smithers'],
    ['dev codes', 'KumarCodes'],
  ])('finds %s', (query, handle) => {
    expect(found(query)).toEqual([handle]);
  });

  it('needs every word to match, and looks inside a handle only for 3 letters or more', () => {
    for (const query of ['gennady xyz', 'korotkevich asha', 'dev od', '- ,', '@'])
      expect(found(query), query).toEqual([]);
  });

  it('puts a full name before words spread over the handle and the name', () => {
    const both = new PeopleIndex([
      person('rao_x', ['friend'], 2000, 'Mira'),
      person('q1', ['top'], 900, 'Rao Devi Mira'),
    ]);
    expect(handles(both.search('mira rao', 10))).toEqual(['q1', 'rao_x']);
  });
});

describe('PeopleIndex narrowing', () => {
  it('gives the same rows whether the text was typed one key at a time, shortened or typed afresh', () => {
    const people = Array.from({ length: 300 }, (_, i) =>
      person(
        `user${String(i)}`,
        [(['friend', 'organization', 'visited', 'top'] as const)[i % 4] ?? 'top'],
        i * 7,
        `Name${String(i % 13)} Surname${String(i % 29)}`,
        i,
      ),
    );
    const typed = new PeopleIndex(people);
    const fresh = (query: string): string[] => handles(new PeopleIndex(people).search(query, 6));
    for (const query of [
      'us',
      'use',
      'user',
      'user1',
      'user12',
      'user1',
      'na',
      'name1',
      'name12',
      'surname2',
      'su',
      'er2',
    ]) {
      expect(handles(typed.search(query, 6)), query).toEqual(fresh(query));
    }
  });

  it('gives the same rows for every key of a full name', () => {
    const people = [
      person('mirakumar', ['friend'], 1500),
      person('xkumarx', ['friend'], 1400, 'Mira Sen'),
      person('abcode', ['friend'], 1300, 'Mira'),
      person('kum', ['top'], 1200, 'Mira-Lee Kumar'),
      person('mira_k', ['visited'], 1100, 'Ann', 5),
    ];
    for (const text of ['mira kumar', 'kumar, mira', 'mira - kum', 'mi,kum', 'mira-lee kumar', 'ab -code', 'an mir']) {
      const typed = new PeopleIndex(people);
      for (let length = 1; length <= text.length; length++) {
        const query = text.slice(0, length);
        expect(handles(typed.search(query, 6)), query).toEqual(handles(new PeopleIndex(people).search(query, 6)));
      }
    }
  });

  // What keeps a key press fast with 2,000 people. The time itself depends on what else the machine does.
  it('folds every name once and looks only at the matches before while a name is typed', () => {
    let namesRead = 0;
    const people = Array.from({ length: 2000 }, (_, i) => {
      const one = person(`coder_${String(i)}`, ['organization'], i);
      const name = `Given${String(i % 97)} Middle Family${String(i % 89)}`;
      return Object.defineProperty(one, 'name', { get: () => (namesRead++, name) });
    });
    const index = new PeopleIndex(people);
    const text = 'family12 given3';
    let foundBefore = people.length;
    const lookedAtEveryone: string[] = [];
    for (let length = 2; length <= text.length; length++) {
      const query = text.slice(0, length);
      index.search(query, 6);
      if (index.lookedAt > foundBefore) lookedAtEveryone.push(query);
      else expect(index.lookedAt, query).toBe(foundBefore);
      foundBefore = index.found;
    }
    // A last word of 1 or 2 letters gains matches when it grows, so the two keys after it start over.
    expect(lookedAtEveryone).toEqual(['family12 gi', 'family12 giv']);
    expect(foundBefore).toBeLessThan(20);
    expect(namesRead).toBe(people.length);
  });
});

describe('OrganizationIndex', () => {
  const entry = (name: string, count: number, terms: string[]) => ({
    id: `key:${name}`,
    name,
    fullName: null,
    institution: null,
    count,
    variants: [{ value: name, name, count }],
    terms,
    names: terms,
    cities: [],
  });
  const index = new OrganizationIndex([
    entry('IIT Bombay', 900, ['iit bombay', 'iitb']),
    entry('IIT Delhi', 800, ['iit delhi', 'iitd']),
    entry('MIT', 300, ['mit', 'massachusetts institute technology']),
  ]);

  it('finds organizations by name or alias and narrows as the text grows', () => {
    expect(index.search('ii', 3)).toEqual([]);
    expect(index.search('iit', 3).map((e) => e.name)).toEqual(['IIT Bombay', 'IIT Delhi']);
    expect(index.search('iitb', 3).map((e) => e.name)).toEqual(['IIT Bombay']);
    expect(index.search('massa', 3).map((e) => e.name)).toEqual(['MIT']);
    expect(index.search('iit d', 3).map((e) => e.name)).toEqual(['IIT Delhi']);
  });
});

describe('pickLiveHandles', () => {
  const live: LiveHandle[] = [
    { handle: 'touristfan', rankClass: 'user-gray', rankTitle: 'Newbie' },
    { handle: 'tou', rankClass: 'user-green', rankTitle: 'Pupil' },
    { handle: 'tourist', rankClass: 'user-legendary', rankTitle: 'Legendary Grandmaster' },
    { handle: 'touch', rankClass: 'user-legendary', rankTitle: 'Legendary Grandmaster' },
  ];

  it('puts the exact handle first, then the highest rank', () => {
    expect(pickLiveHandles(live, 'tou', 5).map((x) => x.handle)).toEqual(['tou', 'touch', 'tourist', 'touristfan']);
  });

  it('shows at most the limit', () => {
    expect(pickLiveHandles(live, 'zzz', 2).map((x) => x.handle)).toEqual(['touch', 'tourist']);
  });
});
