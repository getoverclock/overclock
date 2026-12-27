/**
 * The address that a script may read the photo of a person from, or null without a photo. The API names
 * `userpic.codeforces.org`, which allows no other site to read its files. The pages of Codeforces take the same file
 * from their own host. An `img` needs no such care.
 */
export function photoAddress(photo: string | undefined, page: string): string | null {
  if (!photo || /no-title|no-avatar/.test(photo)) return null;
  const { hostname, pathname, href } = new URL(photo, page);
  return hostname === 'userpic.codeforces.org' ? new URL(`/${hostname}${pathname}`, page).href : href;
}
