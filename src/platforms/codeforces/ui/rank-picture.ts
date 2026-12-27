import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';

/**
 * The emblems that have pictures of the 3D model in `public/ranks/3d/`. An emblem comes in here when the owner has
 * approved its large picture. Every other emblem stays the drawing.
 */
const APPROVED: ReadonlySet<string> = new Set([
  'newbie',
  'pupil',
  'specialist',
  'expert',
  'candidate-master',
  'master',
  'international-master',
  'grandmaster',
  'international-grandmaster',
  'legendary-grandmaster',
  'tourist',
]);

export const hasRankPicture = (emblem: string): boolean => APPROVED.has(emblem);

/** The files of one emblem: the large picture, and one for the profile card on each page tone. */
const rankPicturePath = (emblem: string, kind: 'large' | 'card-dark' | 'card-light'): string =>
  `/ranks/3d/${emblem}-${kind}.avif`;

export const cardPictureUrl = (emblem: string, tone: 'dark' | 'light'): string =>
  extensionUrl(rankPicturePath(emblem, `card-${tone}`));

/** The large picture of an emblem, 1200 px on the square of the drawings, or null when there is none. Never throws. */
export async function loadRankPicture(emblem: string): Promise<Blob | null> {
  if (!hasRankPicture(emblem)) return null;
  try {
    const response = await fetch(extensionUrl(rankPicturePath(emblem, 'large')));
    return response.ok ? await response.blob() : null;
  } catch {
    return null;
  }
}
