import { el } from '@/core/dom/create-element';
import { whenElementParsed } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { readingWidthToggle } from '@/platforms/codeforces/reading-width';

const POST_BYLINE = '.topic > .info';

/** The reading width control at the end of a blog entry's byline; problem pages carry it in their own head row. */
export const blogEntryReadingWidth: ContentFeature = {
  name: 'blog-entry-reading-width',
  topFrameOnly: true,
  matches: (url) => url.pathname.startsWith('/blog/entry/'),
  start: async () => {
    await whenElementParsed(POST_BYLINE);
    document.querySelector(POST_BYLINE)?.append(el('span', { class: 'oc oc-post-tools' }, readingWidthToggle('xs')));
  },
};
