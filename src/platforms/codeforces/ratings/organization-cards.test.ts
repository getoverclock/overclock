import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { type CardFacts, cardFile, type SourcedTexts } from '../../../../tools/institutions/cards';
import type { InstitutionDataset, InstitutionGroup } from './institution-data';
import { groupOfInstitution, organizationCard, type OrganizationCardFile } from './organization-cards';
import { isSchool } from './schools';

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const facts = read('tools/institutions/card-facts.json') as Record<string, CardFacts>;
const texts = read('tools/institutions/card-texts.json') as Record<string, SourcedTexts>;
const { institutions } = read('public/institutions/institutions.json') as InstitutionDataset;
const shipped = read('public/institutions/cards.json') as OrganizationCardFile;
const schools = institutions.filter(isSchool);

describe('the shipped cards of organizations', () => {
  it('are what the reviewed files give', () => {
    expect(shipped).toEqual(JSON.parse(JSON.stringify(cardFile(facts, texts, institutions))));
  });

  it('show no person, year or prize of a school', () => {
    expect(schools.length).toBeGreaterThan(20);
    for (const { id } of schools) {
      const card = organizationCard(id, shipped);
      expect(['School', 'Olympiad']).toContain(card.type);
      expect({ ...card, type: null, line: undefined }).toEqual({
        type: null,
        since: null,
        champion: [],
        medals: [0, 0, 0],
      });
    }
  });

  it('name no competitive programmer and no problem setter', () => {
    // The ones that the research had in a line. A new text is read by a person before it goes in (D227).
    const all = JSON.stringify([shipped, texts]);
    for (const name of ['Korotkevich', 'Manzoor', 'Suryanarayana', 'codeforces.com/profile'])
      expect(all).not.toContain(name);
  });

  it('have an article for every claim, person and thing, and ship none', () => {
    for (const { name, line, sources = [], studiedHere = [], foundedBy = [], madeHere = [] } of Object.values(texts)) {
      if (line !== undefined) expect(sources.length, name).toBeGreaterThan(0);
      for (const { article } of [...sources, ...studiedHere, ...foundedBy, ...madeHere])
        expect(article, name).toMatch(/^https:\/\//u);
    }
    expect(JSON.stringify(shipped)).not.toContain('http');
  });

  it('fit the card: at most three people, two things, no empty text and no dash as punctuation', () => {
    for (const [id, { line, studiedHere = [], foundedBy = [], madeHere = [] }] of Object.entries(shipped.texts)) {
      expect(studiedHere.length + foundedBy.length, id).toBeLessThanOrEqual(3);
      expect(madeHere.length, id).toBeLessThanOrEqual(2);
      for (const text of [line ?? 'none', ...[...studiedHere, ...foundedBy, ...madeHere].flat()]) {
        expect(text?.trim(), id).toBeTruthy();
        expect(text, id).not.toMatch(/[\u2013\u2014]|--/u);
      }
    }
  });
});

describe('groupOfInstitution', () => {
  const group = (id: string, kind: InstitutionGroup['kind'], members: string[]): InstitutionGroup => ({
    id,
    kind,
    name: id,
    country: null,
    shortName: id,
    keys: [],
    members,
  });

  it('prefers the family, then the smallest group', () => {
    const large = group('large', 'league', ['a', 'b', 'c', 'd']);
    const small = group('small', 'league', ['a', 'b']);
    const family = group('family', 'family', ['b', 'c', 'd', 'e', 'f']);
    expect(groupOfInstitution('a', [large, small, family])?.id).toBe('small');
    expect(groupOfInstitution('b', [large, small, family])?.id).toBe('family');
    expect(groupOfInstitution('z', [large, small, family])).toBeNull();
  });
});
