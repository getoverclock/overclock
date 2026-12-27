import { readFileSync } from 'node:fs';

import { DEFAULT_SETTINGS } from '@/settings/settings';

import { settingRows } from './settings-sections';

/** The settings that only an Overclock theme draws. */
const NOT_IN_CLASSIC = [
  'asideBlocks',
  'cleanMode',
  'commentEditor',
  'contestsLayout',
  'friendsGroup',
  'friendsPictures',
  'friendsSort',
  'friendsView',
  'homeSeenLine',
  'organizationCard',
  'placePictures',
  'problemId',
  'problemLayout',
  'problemRowColours',
  'readingWidth',
  'tableColumns',
  'vividColors',
  'writerPhotos',
];

describe('names of the settings (D243)', () => {
  const rows = settingRows({ ...DEFAULT_SETTINGS, soundEnabled: true });

  it('have at most five words, and no two are the same', () => {
    expect(rows.map(({ label }) => label).filter((label) => label.split(' ').length > 5)).toEqual([]);
    expect(new Set(rows.map(({ label }) => label)).size).toBe(rows.length);
  });

  it('spell colour one way and use no word of the makers', () => {
    const texts = rows.map(({ label, hint }) => `${label}. ${hint}`);
    expect(texts.filter((text) => /colors?\b|palette|wide-gamut|debriefs|\bpeek\b/iu.test(text))).toEqual([]);
  });

  it('have help of one line, except where the help says what is read or sent', () => {
    const long = rows.filter(({ hint }) => hint.length > 105).map(({ key }) => key);
    expect(long).toEqual(['peopleSearch']);
  });

  it('are the names that the release check tells a person to look for', () => {
    const labels = new Set(rows.map(({ label }) => label));
    const cells = [...readFileSync('docs/release/live-smoke.md', 'utf8').matchAll(/Setting ("[^|.]*)/gu)];
    const named = cells.flatMap(([, cell = '']) => [...cell.matchAll(/"([^"]+)"/gu)].map(([, name = '']) => name));
    expect(named.length).toBeGreaterThan(10);
    expect(named.filter((name) => !labels.has(name))).toEqual([]);
  });

  it('say in the help which settings do nothing in Classic', () => {
    const said = rows.filter(({ hint }) => hint.includes('Not in Classic.')).map(({ key }) => key);
    expect(said.toSorted()).toEqual(NOT_IN_CLASSIC);
  });
});
