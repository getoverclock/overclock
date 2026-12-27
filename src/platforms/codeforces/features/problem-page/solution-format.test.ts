import { formatStatusDate, rankTier, shortLanguageName, shortRankTitle } from './solution-format';

describe('shortRankTitle and rankTier', () => {
  it.each([
    ['Legendary Grandmaster tourist', 'LGM', 10],
    ['International Grandmaster Um_nik', 'IGM', 9],
    ['Grandmaster jiangly', 'GM', 8],
    ['Candidate Master someone', 'CM', 5],
    ['Newbie newcomer', 'Newbie', 1],
  ])('reads %s', (title, short, tier) => {
    expect(shortRankTitle(title)).toBe(short);
    expect(rankTier(title)).toBe(tier);
  });

  it('returns nothing for unknown titles', () => {
    expect(shortRankTitle('Headquarters')).toBe('');
    expect(rankTier('')).toBe(0);
  });
});

describe('shortLanguageName', () => {
  it('drops the compiler details', () => {
    expect(shortLanguageName('GNU G++20 13.2 (64 bit, winlibs)')).toBe('G++20 13.2');
    expect(shortLanguageName('Java 21 64bit')).toBe('Java 21');
    expect(shortLanguageName('PyPy 3.10 (7.3.15, 64bit)')).toBe('PyPy 3.10');
  });

  it('cuts long names to 14 characters', () => {
    expect(shortLanguageName('Kotlin 1.9.21 with a very long suffix')).toHaveLength(14);
  });
});

describe('formatStatusDate', () => {
  it('turns status page dates into short dates', () => {
    expect(formatStatusDate('Mar/05/2025 17:35')).toBe('Mar 5, 2025');
  });

  it('returns other text unchanged', () => {
    expect(formatStatusDate('5 minutes ago')).toBe('5 minutes ago');
    expect(formatStatusDate(undefined)).toBeUndefined();
  });
});
