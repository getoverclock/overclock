import { type ListedShareLogo, SHARE_LOGOS } from '../../src/platforms/codeforces/features/share-card/share-logos';
import { ALL_SHARE_LOGO_FILES, isInPublicFolder, shareLogosOfBuild, STORE_SHARE_LOGO_FILES } from './share-logos';

const ALL = Object.keys(SHARE_LOGOS);
const IN_STORE = Object.entries<ListedShareLogo>(SHARE_LOGOS)
  .filter(([, { isInStoreBuild }]) => isInStoreBuild)
  .map(([id]) => id);

const idsOfBuild = (...build: Parameters<typeof shareLogosOfBuild>): string[] =>
  Object.keys(shareLogosOfBuild(...build));

describe('shareLogosOfBuild', () => {
  const hasAll = (file: string): boolean => ALL_SHARE_LOGO_FILES.has(file);
  const hasPublicOnes = (file: string): boolean => STORE_SHARE_LOGO_FILES.has(file);

  it('shows every logo in the full build and only the allowed ones in the store build', () => {
    expect(idsOfBuild(false, hasAll)).toEqual(ALL);
    expect(idsOfBuild(true, hasAll)).toEqual(IN_STORE);
  });

  it('builds from the public source, which holds only the logos of the store build', () => {
    expect(idsOfBuild(false, hasPublicOnes)).toEqual(IN_STORE);
    expect(idsOfBuild(true, hasPublicOnes)).toEqual(IN_STORE);
  });

  it('leaves out a logo without its file for dark pages', () => {
    const withoutDark = (file: string): boolean => hasAll(file) && file !== 'share-logos/instagram-dark.svg';
    expect(idsOfBuild(false, withoutDark)).toEqual(ALL.filter((id) => id !== 'instagram'));
  });

  it.each([...STORE_SHARE_LOGO_FILES])('stops when %s is missing', (missing) => {
    expect(() => shareLogosOfBuild(false, (file) => hasAll(file) && file !== missing)).toThrow(missing);
  });

  it('gives the store build no logo at all', () => {
    expect(shareLogosOfBuild(true, hasAll)).toEqual({});
  });

  it('finds the files of this checkout', () => {
    expect(idsOfBuild(true, isInPublicFolder)).toEqual(IN_STORE);
  });
});
