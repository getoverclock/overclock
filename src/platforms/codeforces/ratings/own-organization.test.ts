import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { InstitutionDataset } from './institution-data';
import type { OrganizationCardFile } from './organization-cards';
import { type OwnOrganizationWord, ownOrganizationWord } from './own-organization';

const read = (file: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../../../public/institutions', file), 'utf8'));
const dataset = read('institutions.json') as InstitutionDataset;
const cards = read('cards.json') as OrganizationCardFile;

/** What each reviewed type of the organization cards may be called; the general word is never wrong. */
const WORDS_OF_TYPE: Readonly<Record<string, readonly OwnOrganizationWord[]>> = {
  University: ['college', 'organization'],
  'Technical university': ['college', 'organization'],
  College: ['college', 'organization'],
  School: ['school', 'organization'],
  Olympiad: ['organization'],
  'Tech company': ['company', 'organization'],
  Company: ['company', 'organization'],
  Bank: ['company', 'organization'],
  'Trading firm': ['company', 'organization'],
  Government: ['organization'],
  'Research institute': ['organization'],
};

describe('the word for the own organization', () => {
  const wordOf = (id: string): OwnOrganizationWord => {
    const institution = dataset.institutions.find((candidate) => candidate.id === id);
    if (!institution) throw new Error(`no institution ${id}`);
    return ownOrganizationWord(institution.name, institution, dataset.groups);
  };

  it('fits the kind of every group: companies, universities, schools, olympiads', () => {
    const words = {
      companies: 'company',
      family: 'college',
      league: 'college',
      schools: 'school',
      olympiads: 'organization',
    };
    const schools = new Set(dataset.institutions.filter(({ school }) => school).map(({ id }) => id));
    for (const { kind, members, name } of dataset.groups)
      for (const id of members) {
        // One member of the Vietnam National Universities is a high school.
        const isSchoolOfUniversity = (kind === 'family' || kind === 'league') && schools.has(id);
        expect(wordOf(id), `${name}: ${id}`).toBe(isSchoolOfUniversity ? 'school' : words[kind]);
      }
  });

  it('never disagrees with the reviewed type of an organization, and knows nearly all of them', () => {
    const typed = dataset.institutions.flatMap((institution) => {
      const type = cards.types[cards.facts[institution.id]?.[0] ?? -1];
      return type ? [{ name: institution.name, type, word: wordOf(institution.id) }] : [];
    });
    expect(new Set(typed.map(({ type }) => type))).toEqual(new Set(Object.keys(WORDS_OF_TYPE)));
    expect(typed.filter(({ type, word }) => !WORDS_OF_TYPE[type]?.includes(word))).toEqual([]);
    const general = typed.filter(({ word }) => word === 'organization');
    expect(general.length / typed.length).toBeLessThan(0.03);
  });

  it.each([
    ['Riverbend University', 'college'],
    ['Halden Institute of Technology', 'college'],
    ['Lyceum 12', 'school'],
    ['Northlake High School', 'school'],
    ['Bright Rivets', 'organization'],
    ['Halden Research Institute', 'organization'],
  ])('reads a name that the data does not know: %s is %s', (name, word) => {
    expect(ownOrganizationWord(name, null, dataset.groups)).toBe(word);
  });
});
