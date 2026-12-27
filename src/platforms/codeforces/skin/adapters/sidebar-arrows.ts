import type { SkinAdapter } from './adapter';

const CAPTION_ARROW_ATTRIBUTE = 'data-oc-caption-arrow';
const LINK_ARROW_ATTRIBUTE = 'data-oc-link-arrow';
const LEADING_ARROW = /^\s*→\s*/;
const TRAILING_ARROW = /\s*[→»]\s*$/;

/** Removes the arrow that starts a box caption ("→ Pay attention"), which the skin draws as a plain title. */
export const captionArrow: SkinAdapter = {
  name: 'caption-arrow',
  // The links holder comes right after the caption text, so the text is complete when the holder is parsed.
  selector: '.caption.titled > .top-links',
  reason: 'The arrow is the first characters of the caption text, which a stylesheet cannot remove.',
  looks: 'skinned',
  adapt(element) {
    const caption = element.parentElement;
    const text = caption?.firstChild;
    if (!caption || !(text instanceof Text)) return;
    const arrow = LEADING_ARROW.exec(text.data)?.[0];
    if (!arrow?.includes('→')) return;
    caption.setAttribute(CAPTION_ARROW_ATTRIBUTE, arrow);
    text.data = text.data.slice(arrow.length);
  },
  revert(element) {
    const caption = element.parentElement;
    const text = caption?.firstChild;
    const arrow = caption?.getAttribute(CAPTION_ARROW_ATTRIBUTE);
    if (!caption || !(text instanceof Text) || !arrow) return;
    text.data = arrow + text.data;
    caption.removeAttribute(CAPTION_ARROW_ATTRIBUTE);
  },
};

/** Removes the arrow that ends a sidebar action link ("View all →", "Register now »"). */
export const sidebarLinkArrow: SkinAdapter = {
  name: 'sidebar-link-arrow',
  selector: '#sidebar .bottom-links a, #sidebar a[href^="/contestRegistration"]',
  reason: 'The arrow is the last characters of the link text, which a stylesheet cannot remove.',
  looks: 'skinned',
  when: 'parsed',
  adapt(element) {
    const text = element.lastChild;
    if (!(text instanceof Text)) return;
    const arrow = TRAILING_ARROW.exec(text.data)?.[0];
    if (!arrow) return;
    element.setAttribute(LINK_ARROW_ATTRIBUTE, arrow);
    text.data = text.data.slice(0, -arrow.length);
  },
  revert(element) {
    const text = element.lastChild;
    const arrow = element.getAttribute(LINK_ARROW_ATTRIBUTE);
    if (!(text instanceof Text) || !arrow) return;
    text.data += arrow;
    element.removeAttribute(LINK_ARROW_ATTRIBUTE);
  },
};
