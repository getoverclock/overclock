import { el } from '@/core/dom/create-element';
import { drawPicture } from '@/platforms/codeforces/pictures/draw-picture';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

const BUILDING_ICON = [
  'M4 21h16',
  'M6 21V8l6-4 6 4v13',
  'M10 21v-4h4v4',
  'M10 11h.01',
  'M14 11h.01',
  'M10 14h.01',
  'M14 14h.01',
];

/** The mark of an organization: its logo on a light plate, or a building where no logo ships. The kit sets its size. */
export function placeTile(logo: string | null): HTMLElement {
  const tile = el('span', { class: 'oc-place-tile', 'aria-hidden': 'true' }, lineIcon(BUILDING_ICON, 24));
  if (logo) {
    drawPicture(tile, 'logos', logo, (src) => {
      tile.classList.add('oc-place-tile--logo');
      tile.replaceChildren(el('img', { src, alt: '', loading: 'lazy', decoding: 'async' }));
    });
  }
  return tile;
}
