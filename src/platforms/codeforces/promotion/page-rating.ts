/**
 * The rating of the signed-in person where the page itself says it: the box beside the news, and the own profile. Null
 * where the page says none. Codeforces prints a new rating there before Overclock's own copy is due for a new read.
 */
export function ratingOnPage(handle: string): number | null {
  const valueAfter = (label: string, rows: Iterable<Element>): string | undefined =>
    [...rows]
      .find((row) => row.textContent.trim().startsWith(label))
      // Overclock's own icon is a span too, and stands before the number.
      ?.querySelector('span[class*="user-"]')
      ?.textContent.trim();
  const profile = document.querySelector('#pageContent .userbox .info');
  const isOwnProfile = profile?.querySelector('h1 a[href^="/profile/"]')?.textContent.trim() === handle;
  const text =
    valueAfter('Rating:', document.querySelectorAll('.personal-sidebar li')) ??
    (isOwnProfile ? valueAfter('Contest rating:', profile.querySelectorAll('li')) : undefined);
  return text && /^-?\d+$/.test(text) ? Number(text) : null;
}
