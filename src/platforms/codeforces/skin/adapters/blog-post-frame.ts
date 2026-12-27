import type { SkinAdapter } from './adapter';

/**
 * Attribute on the unnamed block that holds one blog post: its topic, attached contest line and foot. Its value is
 * "entry" on a post's own page, where the title is the page title, and "feed" in a list of posts.
 */
export const POST_FRAME_ATTRIBUTE = 'data-oc-post';

/** Marks the frame of each blog post, so posts in a feed can be separated without boxes. */
export const blogPostFrame: SkinAdapter = {
  name: 'blog-post-frame',
  selector: 'div.topic',
  reason:
    'The block around a post (topic, attached contest, vote foot) has no class, and :has() on it would re-check every post on each DOM change.',
  looks: 'skinned',
  adapt(element) {
    element.parentElement?.setAttribute(
      POST_FRAME_ATTRIBUTE,
      location.pathname.includes('/blog/entry/') ? 'entry' : 'feed',
    );
  },
  revert(element) {
    element.parentElement?.removeAttribute(POST_FRAME_ATTRIBUTE);
  },
};
