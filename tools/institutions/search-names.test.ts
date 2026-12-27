import { describe, expect, it } from 'vitest';

import { type RorRecord } from './ror';
import { searchNames, sharesName } from './search-names';
import { titleOf, unofficialWords } from './titles';
import { type WikidataNames } from './wikidata-names';

const record = (fields: Partial<RorRecord>): RorRecord => ({
  id: '0a',
  name: '',
  labels: [],
  aliases: [],
  acronyms: [],
  types: ['education'],
  country: null,
  city: null,
  lat: null,
  lng: null,
  domain: null,
  wikidata: 'Q1',
  ...fields,
});
const names = (labels: WikidataNames['labels'], aliases: WikidataNames['aliases'] = {}): WikidataNames => ({
  labels,
  aliases,
});

describe('sharesName', () => {
  const samara = record({ name: 'Samara University', country: 'RU', aliases: ['Samara State Aerospace University'] });

  it('takes an item that has one of the ROR names', () => {
    expect(sharesName(samara, names({ en: 'Samara State Aerospace University' }))).toBe(true);
  });

  it('refuses the item of a namesake with another name', () => {
    expect(sharesName(samara, names({ en: 'University of Samara (Ethiopia)' }))).toBe(false);
    const dhaka = record({ name: 'East West University', country: 'BD', city: 'Dhaka' });
    expect(sharesName(dhaka, names({ en: 'East–West University Chicago' }))).toBe(false);
  });
});

describe('searchNames', () => {
  it('keeps acronyms, short native names and the native name apart, in the scripts of the country', () => {
    const tsinghua = record({
      name: 'Tsinghua University',
      labels: ['Tsinghua University', '清华大学'],
      acronyms: ['THU'],
      country: 'CN',
    });
    const found = searchNames(
      tsinghua,
      names({ en: 'Tsinghua University', zh: '清华大学' }, { zh: ['清华'], en: ['Tsinghua', 'Университет Цинхуа'] }),
    );
    expect(found.acronyms).toEqual(['thu', '清华']);
    expect(found.native).toEqual(['清华大学']);
    expect(found.others).toContain('tsinghua');
    expect(found.others.join(' ')).not.toMatch(/\p{Script=Cyrillic}/u);
  });

  it('joins a dotted acronym and drops a web address', () => {
    const found = searchNames(record({ country: 'US' }), names({}, { en: ['M.I.T.', 'svu.edu.eg'] }));
    expect(found).toEqual({ acronyms: ['mit'], native: [], others: [] });
  });
});

describe('titleOf', () => {
  const context = (users: Readonly<Record<string, number>>, shared = false) => ({
    family: null,
    wikidata: names({ en: 'University of Brasília', pt: 'Universidade de Brasília' }),
    usersOf: (key: string) => users[key] ?? 0,
    users: Object.values(users).reduce((sum, count) => sum + count, 0),
    isShared: () => shared,
  });
  const goias = record({ name: 'Universidade Federal de Goiás', acronyms: ['UFG'], country: 'BR' });

  it('never shows a user spelling, however many people type it', () => {
    expect(titleOf(goias, context({ 'ufg universidade feredal de goias': 500 }))).toBeNull();
  });

  it('takes the ROR acronym when people call it that and no other institution has it', () => {
    expect(titleOf(goias, context({ ufg: 500, 'universidade federal de goias': 20 }))).toBe('UFG');
    expect(titleOf(goias, context({ ufg: 500 }, true))).toBeNull();
    expect(titleOf(goias, context({ ufg: 20, 'universidade feredal': 500 }))).toBeNull();
  });

  it('takes the Wikidata label people type instead of the ROR name', () => {
    const brasilia = record({ name: 'Universidade de Brasília', country: 'BR' });
    expect(titleOf(brasilia, context({ 'university brasilia': 9, 'universidade de brasilia': 2 }))).toBe(
      'University of Brasília',
    );
  });
});

describe('unofficialWords', () => {
  it('finds the words of a title that no official name holds', () => {
    const iet = record({ name: 'Institute of Engineering and Technology, Lucknow', city: 'Lucknow' });
    expect(unofficialWords('IET Lucknow', iet, undefined)).toEqual([]);
    expect(unofficialWords('Fci Lucknow Insitute', iet, undefined)).toEqual(['fci']);
    expect(unofficialWords('Lucknow Technolngy', iet, undefined)).toEqual(['technolngy']);
  });
});
