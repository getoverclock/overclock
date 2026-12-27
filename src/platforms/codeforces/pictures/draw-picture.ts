import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';

import { downloadedPacks, PACK_FOLDERS, type PackId } from './picture-packs';
import { drawStoredPicture, expectStoredPicture } from './stored-pictures';

/**
 * The one place that knows where a place photo or an organization logo is. `show` gets its address: at once when the
 * picture is in the package, and later, or never, when it is in a pack that the person downloads. Until then `target`
 * keeps what it was drawn with, and `data-oc-picture` on it says `loading` or `missing`.
 */
export function drawPicture(target: Element, pack: PackId, file: string, show: (address: string) => void): void {
  if (import.meta.env.OC_PICTURES_APART && downloadedPacks()[pack]) drawStoredPicture(target, pack, file, show);
  else show(extensionUrl(`/${PACK_FOLDERS[pack]}${file}`));
}

/** Asks for a stored picture before its place on the page exists, so that it is there with the first paint. */
export function expectPicture(pack: PackId, file: string): void {
  if (import.meta.env.OC_PICTURES_APART && downloadedPacks()[pack]) expectStoredPicture(pack, file);
}
