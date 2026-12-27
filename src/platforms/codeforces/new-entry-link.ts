import { whenDocumentReady } from '@/core/dom/document-ready';

const KEY = 'oc-new-entry-link';
const NEW_ENTRY = /^\/blog\/entry\/new\/\d+$/;
/** Only the person's own pages: the number in the address is not theirs for sure anywhere else, such as in a group. */
const OWN_PAGE = /^\/(?:profile|blog)\/([^/]+)\/?$/;

/** Keeps the link to a new blog entry that Codeforces shows on the own profile and on the own blog. */
export async function rememberNewEntryLink(handle: string): Promise<void> {
  if (OWN_PAGE.exec(location.pathname)?.[1]?.toLowerCase() !== handle.toLowerCase()) return;
  await whenDocumentReady();
  const href = [...document.querySelectorAll('#pageContent a[href^="/blog/entry/new/"]')]
    // Not a link that somebody wrote into a post or a comment.
    .filter((link) => !link.closest('.ttypography, .oc'))
    .map((link) => link.getAttribute('href') ?? '')
    .find((address) => NEW_ENTRY.test(address));
  if (!href) return;
  try {
    localStorage.setItem(KEY, `${handle.toLowerCase()}:${href}`);
  } catch {
    // The site may block storage; the own blog then stands in, which has the link too.
  }
}

/** Where `handle` writes a new blog entry: the kept link of Codeforces, or the own blog, which shows that link. */
export function newEntryHref(handle: string): string {
  try {
    const [owner, href = ''] = localStorage.getItem(KEY)?.split(':') ?? [];
    if (owner === handle.toLowerCase() && NEW_ENTRY.test(href)) return href;
  } catch {
    // As above.
  }
  return `/blog/${handle}`;
}
