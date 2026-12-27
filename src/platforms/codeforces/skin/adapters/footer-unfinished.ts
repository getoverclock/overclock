import type { SkinAdapter } from './adapter';

const UNFINISHED_ATTRIBUTE = 'data-oc-footer-unfinished';

/**
 * Keeps the bottom line unseen while the parser is still in it. Its items get their places by what follows them, so a
 * paint in between would move them all. At the latest the end of the page shows it: some footers have no logo.
 */
export const footerUnfinished: SkinAdapter = {
  name: 'footer-unfinished',
  selector: '#footer',
  reason: 'A stylesheet cannot tell a footer that is still being parsed from a short one.',
  looks: 'skinned',
  adapt(footer) {
    const doc = footer.ownerDocument;
    if (doc.readyState !== 'loading' || footer.querySelector('img')) return;
    footer.setAttribute(UNFINISHED_ATTRIBUTE, '');
    doc.addEventListener(
      'DOMContentLoaded',
      () => {
        footer.removeAttribute(UNFINISHED_ATTRIBUTE);
      },
      { once: true },
    );
  },
  revert(footer) {
    footer.removeAttribute(UNFINISHED_ATTRIBUTE);
  },
};

/** The logo is the last part of a whole footer, so the line does not wait for the end of the page. */
export const footerFinished: SkinAdapter = {
  name: 'footer-finished',
  selector: '#footer img',
  reason: footerUnfinished.reason,
  looks: 'skinned',
  adapt(logo) {
    logo.closest('#footer')?.removeAttribute(UNFINISHED_ATTRIBUTE);
  },
};
