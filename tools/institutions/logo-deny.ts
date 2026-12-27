import { type LogoSource } from '../../src/platforms/codeforces/ratings/institution-data';
import deniedImages from './logo-deny-images.json';

/**
 * Logo sources rejected by eye on the contact sheet, keyed by institution id; the ladder skips the listed rungs.
 * Its counterpart is `logo-overrides.ts`, which names the right logo when the ladder cannot find it.
 */
export const LOGO_DENY: Readonly<Record<string, { readonly skip: readonly LogoSource[]; readonly reason: string }>> = {
  '001ws2a36': { skip: ['wikidata-logo'], reason: 'NIT Silchar: Wikidata logo is the Thundermarch festival mark' },
  '042nb2s44': {
    skip: ['wikipedia'],
    reason: 'MIT: the pale seal vanishes at 20 px; the site icon carries the known MIT mark',
  },
  '00ywema53': {
    skip: ['website', 'favicon'],
    reason: 'EPAM Systems: a company logo ships only from a free file, and Commons has none',
  },
  '020m7t761': {
    skip: ['website', 'favicon', 'wikidata-logo'],
    reason: 'Samsung: the only free files are the wide name, which nobody can read at 20 px',
  },
  '00hhjss72': {
    skip: ['website', 'favicon', 'wikidata-logo'],
    reason: 'Tencent: the only free files are the wide name, which nobody can read at 20 px',
  },
  '05sjrb944': { skip: ['wikipedia'], reason: 'Menofia University: infobox image is a photo of a building' },
};

/** Single images rejected by eye; the ladder goes on to the next image of the same rung. */
const DENIED_IMAGES: Readonly<Record<string, readonly { readonly url: string; readonly reason: string }[]>> =
  deniedImages;

export function isDenied(institution: string, rung: LogoSource, url: string): boolean {
  return (
    LOGO_DENY[institution]?.skip.includes(rung) === true ||
    DENIED_IMAGES[institution]?.some((denied) => denied.url === url) === true
  );
}
