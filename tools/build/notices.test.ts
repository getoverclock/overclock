import { PALETTE_THEMES } from '../../src/themes/palette-themes';
import { noticeFiles, noticesText } from './notices';

interface Entry {
  readonly names: readonly string[];
  readonly source: string;
  readonly text: string;
}

/** The entries of "Theme palettes": `- <names>: <source>` and the lines under it. */
function themeEntries(notices: string): Entry[] {
  const section = /^## Theme palettes$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(notices)?.[1] ?? '';
  return [...section.matchAll(/^- ([^:]+): (https:\S+)(.*(?:\n {2}.*)*)/gm)].map(
    ([, names = '', source = '', text = '']) => ({ names: names.split(', '), source, text }),
  );
}

type Credited = Pick<(typeof PALETTE_THEMES)[number], 'name' | 'source' | 'license'>;

/** What the notices lack for `themes`. A theme of Overclock itself needs no entry. */
function missingCredits(themes: readonly Credited[], notices: string): string[] {
  const entries = themeEntries(notices);
  return themes
    .filter(({ source }) => source !== 'part of Overclock')
    .flatMap(({ name, source, license }) => {
      const entry = entries.find(({ names }) => names.includes(name));
      if (!entry) return [`${name} has no entry`];
      if (entry.source !== source) return [`${name} comes from ${source}, but its entry names ${entry.source}`];
      const isKnownWithoutLine = name.startsWith('Gruvbox ');
      if (license === 'MIT' && !isKnownWithoutLine && !/^ {2}Copyright \(c\) /m.test(entry.text))
        return [`${name} has no copyright line`];
      return [];
    });
}

describe('the notices that ship', () => {
  const notices = noticesText();

  it('name the project and the copyright line of every theme that is not our own', () => {
    expect(missingCredits(PALETTE_THEMES, notices)).toEqual([]);
  });

  it('name no theme that Overclock does not have', () => {
    const known = new Set(PALETTE_THEMES.map(({ name }) => name));
    expect(themeEntries(notices).flatMap(({ names }) => names.filter((name) => !known.has(name)))).toEqual([]);
  });

  it('miss a theme without an entry, one with another source and one without a copyright line', () => {
    const theme = { name: 'New', source: 'https://example.com/new', license: 'MIT' };
    const withEntry = (entry: string): string => `## Theme palettes\n\n${entry}\n\n## Next\n`;
    expect(missingCredits([theme], notices)).toEqual(['New has no entry']);
    expect(missingCredits([theme], withEntry('- New: https://example.com/old  \n  Copyright (c) 2020 A'))).toEqual([
      'New comes from https://example.com/new, but its entry names https://example.com/old',
    ]);
    expect(missingCredits([theme], withEntry('- New: https://example.com/new'))).toEqual(['New has no copyright line']);
    expect(missingCredits([theme], withEntry('- New: https://example.com/new  \n  Copyright (c) 2020 A'))).toEqual([]);
  });

  it('hold the MIT text, and the package holds the licence file of Lava', () => {
    const [, lava] = noticeFiles();
    const permission = (text = ''): string => /Permission is hereby granted[\s\S]*?SOFTWARE\.$/m.exec(text)?.[0] ?? '';
    expect(permission(notices)).not.toBe('');
    expect(permission(notices)).toBe(permission(lava?.contents));
  });

  it('read as plain text: no link into the repository, and only ASCII, because the browser guesses the encoding', () => {
    expect(notices).not.toContain('](');
    expect(notices).toMatch(/^[\n\x20-\x7E]*$/);
  });
});
