import { el } from '@/core/dom/create-element';
import { pictureRow } from '@/platforms/codeforces/pictures/pack-control';

import styles from './picture-offer.css?inline';

/** The offer at the end of the welcome page, for a build that leaves pictures out. Nothing in any other build. */
export function welcomePictureOffer(): HTMLElement[] {
  return import.meta.env.OC_PICTURES_APART ? [el('style', {}, styles), pictureRow('pictures')] : [];
}
