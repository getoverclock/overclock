import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { InstitutionDataset } from '../../src/platforms/codeforces/ratings/institution-data';
import { isWordLogo, LOGO_SHAPES, logoSha, needsReview } from './logo-shapes';
import { LOGO_DIR } from './paths';

const RUN = 'run tools/institutions/crop-logos.ts, look at the logo at 20 px, then run it again with --reviewed=<id>';

describe('shapes of the shipped logos', () => {
  it('knows the shape of exactly the files that ship', () => {
    const files = readdirSync(LOGO_DIR);
    expect(Object.keys(LOGO_SHAPES).sort(), RUN).toEqual([...files].sort());
    expect(
      files.filter((file) => LOGO_SHAPES[file]?.sha !== logoSha(join(LOGO_DIR, file))),
      RUN,
    ).toEqual([]);
  });

  it('ships a cut or wide logo only after a person looked at it', () => {
    const unseen = Object.entries(LOGO_SHAPES).filter(([, shape]) => needsReview(shape) && shape.reviewed !== true);
    expect(
      unseen.map(([file]) => file),
      RUN,
    ).toEqual([]);
  });

  it('marks in the data every company logo that is a word, and no other', () => {
    const { institutions, groups } = JSON.parse(
      readFileSync(join(LOGO_DIR, '..', 'institutions.json'), 'utf8'),
    ) as InstitutionDataset;
    const companies = new Set(groups.filter(({ kind }) => kind === 'companies').flatMap(({ members }) => members));
    const words = institutions.filter(({ id, logo }) => companies.has(id) && logo && isWordLogo(logo));
    expect(words.length).toBeGreaterThan(0);
    expect(institutions.filter(({ wordLogo }) => wordLogo)).toEqual(words);
  });

  it('asks for a look at one letter of a name, a wide name and a logo without a source', () => {
    expect(needsReview({ sha: '', aspect: 0.78, cut: true })).toBe(true);
    expect(needsReview({ sha: '', aspect: 2.9, cut: false })).toBe(true);
    expect(needsReview({ sha: '', aspect: 0.5, cut: false })).toBe(true);
    expect(needsReview({ sha: '', aspect: 1, cut: null })).toBe(true);
    expect(needsReview({ sha: '', aspect: 1, cut: false })).toBe(false);
  });
});
