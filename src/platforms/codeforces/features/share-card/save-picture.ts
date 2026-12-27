import { el } from '@/core/dom/create-element';

/** Long enough for the browser to start the download, which it does at once. */
const ADDRESS_LIVES_MS = 1000;

/**
 * Saves a finished card to the downloads. The `blob:` address could be read by a script of the page, so it exists only
 * from the press on Save until the download has started.
 */
export function savePicture(picture: File): void {
  const url = URL.createObjectURL(picture);
  el('a', { href: url, download: picture.name }).click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, ADDRESS_LIVES_MS);
}
