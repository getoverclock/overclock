import { el } from '@/core/dom/create-element';
import type { PlacePicture } from '@/platforms/codeforces/ratings/place-picture-data';
import { loadPlacePictureCredits } from '@/platforms/codeforces/ratings/place-pictures';
import { openSideSheet } from '@/platforms/codeforces/ui/side-sheet';

import { creditsBackButton, outsideLink } from './credit-parts';

/** One line per photo that ships: the place, the licence with its author, and the landmark with a link to its file. */
export function pictureCreditList(pictures: readonly PlacePicture[]): HTMLElement {
  return el(
    'ul',
    { class: 'oc-credits' },
    [...pictures]
      .sort((a, b) => a.place.localeCompare(b.place))
      .map(({ key, place, landmark, author, licence, licenceUrl, source, changes }) =>
        el('li', { class: 'oc-credits__row', 'data-oc-picture-credit': key }, [
          el('span', { class: 'oc-credits__name' }, place),
          el('span', { class: 'oc-credits__licence' }, [outsideLink(licence, licenceUrl), `, ${author}, ${changes}`]),
          outsideLink(landmark, source),
        ]),
      ),
  );
}

/** Opens the credits of the place pictures, at the picture `key` when the person came from it. */
export async function openPictureCredits(key: string | null, backToSettings: (() => void) | null): Promise<void> {
  const body = el('div', { class: 'oc-sheet__body' }, 'Reading the list');
  openSideSheet({
    title: 'Picture credits',
    body,
    actions: backToSettings && creditsBackButton(backToSettings),
    width: '600px',
    modal: true,
  });
  try {
    const list = pictureCreditList(await loadPlacePictureCredits());
    body.replaceChildren(
      el(
        'p',
        { class: 'oc-credits__note' },
        'The photos on the country and city pages of Ratings come from Wikimedia Commons. Each one keeps its own licence.',
      ),
      list,
    );
    const chosen = key === null ? null : list.querySelector(`[data-oc-picture-credit="${key}"]`);
    if (!chosen) return;
    chosen.setAttribute('aria-current', 'true');
    chosen.scrollIntoView({ block: 'center' });
  } catch {
    body.textContent = 'The list could not be read. Reload the page and try again.';
  }
}
