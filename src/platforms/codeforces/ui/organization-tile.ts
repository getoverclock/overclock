import { el } from '@/core/dom/create-element';
import { drawPicture } from '@/platforms/codeforces/pictures/draw-picture';
import type { Institution } from '@/platforms/codeforces/ratings/institution-data';

/** `sm` (16 px) sits in a line of text, `md` (24 px) starts a list row, `lg` (28 px) heads a page. */
export type OrganizationTileSize = 'sm' | 'md' | 'lg';

const TILE_LETTERS = 2;
const JOINING_WORDS = /^(of|the|and|for|de|di|da|der|und|at|in)$/iu;

/**
 * The two letters of a tile without a logo: the start of an acronym (`BHU` gives `BH`), else the first letters of the
 * two main words, else the first two letters of the only word. `family` is the short name every row around the tile
 * shares ("IIT"); it is left out, so the tile shows the campus.
 */
export function tileLetters(name: string, family: string | null = null): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/u)
    .filter(Boolean);
  const shared = family?.toLowerCase().split(' ') ?? [];
  const own = words.filter((word) => !shared.includes(word.toLowerCase()));
  const main = (own.length > 0 ? own : words).filter((word, _, all) => all.length === 1 || !JOINING_WORDS.test(word));
  const acronym = main.find(
    (word) => word.length >= 2 && word.length <= 4 && word === word.toUpperCase() && /\p{Lu}/u.test(word),
  );
  const [only, second] = main;
  const letters = acronym ?? (second ? main.map((word) => Array.from(word)[0] ?? '').join('') : (only ?? ''));
  return Array.from(letters).slice(0, TILE_LETTERS).join('').toUpperCase();
}

/** An organization's logo on a light tile, or one neutral plate with letters when no logo ships: two, one at 16 px. */
export function organizationTile(
  { name, institution }: { readonly name: string; readonly institution: Pick<Institution, 'logo'> | null },
  size: OrganizationTileSize,
  family: string | null = null,
): HTMLElement {
  const logo = institution?.logo;
  const letters = tileLetters(name, family);
  const tile = el(
    'span',
    { class: `oc-org-tile oc-org-tile--${size}`, 'aria-hidden': 'true' },
    size === 'sm' ? letters.slice(0, 1) : letters,
  );
  if (logo) {
    drawPicture(tile, 'logos', logo, (src) => {
      tile.classList.add('oc-org-tile--logo');
      tile.replaceChildren(el('img', { src, alt: '', loading: 'lazy', decoding: 'async' }));
    });
  }
  return tile;
}
