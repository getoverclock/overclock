import { el } from '@/core/dom/create-element';
import { hasAsideColumn } from '@/platforms/codeforces/aside-column';
import { isPaletteFindingPeople, onPaletteFindingPeopleChanged } from '@/platforms/codeforces/palette-people-search';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import type { SkinAdapter } from './adapter';

/** Attribute on an aside box that names the kind of block, for the blocks the Focused aside shows on chosen pages. */
const ASIDE_BLOCK_ATTRIBUTE = 'data-oc-aside-block';
/** Attribute on an aside box that the Focused aside hides on this page. With the value `always`, every aside does. */
const ASIDE_OFF_ATTRIBUTE = 'data-oc-aside-off';
/** Attribute on `#body` when the Focused aside has no column, so the main column takes the whole width. */
const ASIDE_EMPTY_ATTRIBUTE = 'data-oc-aside-empty';
/** Attribute on the aside once all its boxes are parsed: until then the kit keeps a box without a name unseen. */
const ASIDE_READ_ATTRIBUTE = 'data-oc-aside-read';
/** Attribute on a folded aside box while it is open. */
const ASIDE_OPEN_ATTRIBUTE = 'data-oc-open';

/** The blocks Codeforces repeats on many kinds of pages. Every other box belongs to the page it is on. */
type AsideBlock = 'pay-attention' | 'personal' | 'top-rated' | 'recent-actions' | 'streams' | 'find-user';

const HOME = /^\/(?:index)?$/;
const RATINGS = /^\/ratings(?:\/|$)/;
/** Home has every block, so nothing is lost where a page leaves one out. */
const PAGES_OF_BLOCK: Record<AsideBlock, RegExp> = {
  streams: HOME,
  'find-user': HOME,
  'pay-attention': /^\/(?:index)?$|^\/contests(?:\/(?!with\/)|$)/,
  personal: HOME,
  'top-rated': HOME,
  'recent-actions': /^\/(?:index)?$|^\/blog\//,
};

/** Whether the Focused aside shows `block` on the page at `path`. */
export function isAsideBlockShown(block: AsideBlock, path: string): boolean {
  return PAGES_OF_BLOCK[block].test(path);
}

// Each marker is the first child that tells the kind of its box, so the box is marked while the page parses.
const BLOCK_MARKERS: readonly (readonly [selector: string, block: AsideBlock])[] = [
  ['#sidebar > .sidebox > div > div > .contest-state-phase:first-child', 'pay-attention'],
  ['#sidebar > .sidebox > .personal-sidebar', 'personal'],
  ['#sidebar > .sidebox.top-contributed', 'top-rated'],
  ['#sidebar > .sidebox > .recent-actions', 'recent-actions'],
  ['#sidebar > .sidebox > .handleForm', 'find-user'],
  ['#sidebar > .sidebox > ._StreamsSidebarFrame_frame', 'streams'],
];

/**
 * Marks `#body` when the page has no aside column, or has one with no box left to show; runs again when a box leaves the
 * aside or comes back. A box never opens a column: `hasAsideColumn` says which pages have one.
 */
export function markAsideShape(sidebar: Element): void {
  const boxes = [...sidebar.querySelectorAll(':scope > .sidebox')];
  // The boxes of the ratings come from the rows of the page, so they are not there yet when the column is decided.
  const hasOwnBoxes = sidebar.querySelector(':scope > .oc-outline') !== null || RATINGS.test(location.pathname);
  const allOff = !hasOwnBoxes && boxes.length > 0 && boxes.every((box) => box.hasAttribute(ASIDE_OFF_ATTRIBUTE));
  sidebar.closest('#body')?.toggleAttribute(ASIDE_EMPTY_ATTRIBUTE, allOff || !hasAsideColumn(location.pathname));
}

/** Whether `box` is one of the blocks Codeforces repeats, which the pages of {@link PAGES_OF_BLOCK} show. */
export function isRepeatedAsideBox(box: Element): boolean {
  const parts = [box, ...box.children, ...box.querySelectorAll('.contest-state-phase')];
  return parts.some((part) => part.matches(BLOCK_MARKER_SELECTOR));
}

/** The value of {@link ASIDE_OFF_ATTRIBUTE} for `block` on this page, or null when it shows. */
function offValue(block: AsideBlock): '' | 'always' | null {
  if (block === 'find-user' && isPaletteFindingPeople()) return 'always';
  return isAsideBlockShown(block, location.pathname) ? null : '';
}

/** Marks the box that holds `marker` with its kind, and as hidden when the aside leaves it out here. */
function markBlock(marker: Element): void {
  const block = BLOCK_MARKERS.find(([selector]) => marker.matches(selector))?.[1];
  const box = marker.closest('.sidebox');
  if (!block || !box) return;
  box.setAttribute(ASIDE_BLOCK_ATTRIBUTE, block);
  const off = offValue(block);
  if (off === null) box.removeAttribute(ASIDE_OFF_ATTRIBUTE);
  else box.setAttribute(ASIDE_OFF_ATTRIBUTE, off);
}

const BLOCK_MARKER_SELECTOR = BLOCK_MARKERS.map(([selector]) => selector).join(', ');

/** Marks the aside boxes that the Focused aside shows only on chosen pages, and hides them on the other pages. */
export const asideBlocks: SkinAdapter = {
  name: 'aside-blocks',
  selector: BLOCK_MARKER_SELECTOR,
  reason:
    'Which aside boxes a page shows depends on the URL and on what each box holds, which a stylesheet cannot read.',
  looks: 'skinned',
  adapt(marker) {
    markBlock(marker);
    const sidebar = marker.closest('#sidebar');
    if (sidebar && document.querySelector('#pageContent')) markAsideShape(sidebar);
  },
  revert(marker) {
    const box = marker.closest('.sidebox');
    box?.removeAttribute(ASIDE_BLOCK_ATTRIBUTE);
    box?.removeAttribute(ASIDE_OFF_ATTRIBUTE);
  },
};

const paletteFollowers = new WeakMap<Element, () => void>();

/** Takes "Find user" out of the aside while the palette finds people, and brings it back when the palette goes. */
export const asideFindUser: SkinAdapter = {
  name: 'aside-find-user',
  selector: '#sidebar > .sidebox > .handleForm',
  reason: 'Whether the palette can replace the box is a setting, and the shape of the aside depends on the box.',
  looks: 'skinned',
  adapt(form) {
    const follow = (): void => {
      markBlock(form);
      const sidebar = form.closest('#sidebar');
      if (sidebar) markAsideShape(sidebar);
    };
    paletteFollowers.set(form, onPaletteFindingPeopleChanged(follow));
  },
  revert(form) {
    paletteFollowers.get(form)?.();
    paletteFollowers.delete(form);
  },
};

/**
 * Marks `#body` when the page has no aside column: from its address before anything in it is parsed, and once more when
 * the content starts. Codeforces sends the aside before the content, so by then it is known whether a column has a box.
 */
export const asideShape: SkinAdapter = {
  name: 'aside-shape',
  selector: '#body, #pageContent',
  reason: 'Only the address tells which pages have an aside column, and :has() on #body is too costly for the rest.',
  looks: 'skinned',
  adapt(part) {
    if (part.id === 'body') {
      part.toggleAttribute(ASIDE_EMPTY_ATTRIBUTE, !hasAsideColumn(location.pathname));
      return;
    }
    const sidebar = document.querySelector('#sidebar');
    if (!sidebar) return;
    for (const marker of sidebar.querySelectorAll(BLOCK_MARKER_SELECTOR)) markBlock(marker);
    sidebar.setAttribute(ASIDE_READ_ATTRIBUTE, '');
    markAsideShape(sidebar);
  },
  revert() {
    document.querySelector('#body')?.removeAttribute(ASIDE_EMPTY_ATTRIBUTE);
  },
};

/** Marks the aside as read on a page where it does not come before the content, so no box without a name stays unseen. */
export const asideRead: SkinAdapter = {
  name: 'aside-read',
  selector: '#sidebar',
  reason: 'A stylesheet cannot tell a parsed aside from one the parser still fills.',
  looks: 'skinned',
  when: 'parsed',
  adapt(sidebar) {
    sidebar.setAttribute(ASIDE_READ_ATTRIBUTE, '');
  },
  revert(sidebar) {
    sidebar.removeAttribute(ASIDE_READ_ATTRIBUTE);
  },
};

/**
 * Says that the bar will hold the account menu as soon as the personal box is parsed, on the condition the bar itself
 * uses. The menu replaces the box, and a box that goes when the bar mounts pulls the boxes under it up.
 */
export const asidePersonalBox: SkinAdapter = {
  name: 'aside-personal-box',
  selector: '#sidebar > .sidebox > .personal-sidebar',
  reason: 'The bar mounts after the aside is painted, and only the parsed header tells whether it gets the menu.',
  looks: 'skinned',
  adapt(box) {
    const doc = box.ownerDocument;
    if (doc.querySelector('#header .lang-chooser a[href^="/profile/"]')?.textContent.trim())
      doc.documentElement.classList.add('oc-account-menu');
  },
};

const FOLD_KEY_PREFIX = 'oc-aside-open:';
const foldHandlers = new WeakMap<HTMLElement, (event: Event) => void>();

function readOpen(key: string): boolean {
  try {
    return localStorage.getItem(FOLD_KEY_PREFIX + key) === '1';
  } catch {
    return false;
  }
}

function saveOpen(key: string, open: boolean): void {
  try {
    if (open) localStorage.setItem(FOLD_KEY_PREFIX + key, '1');
    else localStorage.removeItem(FOLD_KEY_PREFIX + key);
  } catch {
    // The site may block storage; the box then opens closed on the next page.
  }
}

interface FoldedBox {
  /** The name the open state is remembered under. */
  readonly key: string;
  readonly box: string;
  /** The pages that fold the box; every page when left out. */
  readonly pages?: RegExp;
}

const FOLDED_BOXES: readonly FoldedBox[] = [
  { key: 'ContestVirtualFrame', box: '#sidebar > .ContestVirtualFrame' },
  { key: 'ContestCloneSidebarFrame', box: '#sidebar > .ContestCloneSidebarFrame' },
  // Codeforces gives both lists of people one class: top rated comes first, top contributors after it.
  { key: 'TopContributors', box: '#sidebar > .top-contributed ~ .top-contributed', pages: HOME },
];
const FOLD_CHEVRON = 'oc-aside-fold__chevron';

/**
 * "Virtual participation", "Clone Contest to Mashup" and the top contributors of home become one row each that opens
 * on a click, closed by default, with the open state remembered in this browser. The click never reaches Codeforces'
 * own toggle, which saves the state on the server.
 */
export const asideFold: SkinAdapter = {
  name: 'aside-fold',
  selector: FOLDED_BOXES.map(({ box }) => `${box} > .caption`).join(', '),
  reason: 'A row that opens and closes needs a click handler and a remembered state.',
  looks: 'skinned',
  adapt(caption) {
    const box = caption.parentElement;
    const folded = FOLDED_BOXES.find((entry) => box?.matches(entry.box));
    if (!box || !folded || folded.pages?.test(location.pathname) === false || foldHandlers.has(caption)) return;
    const { key } = folded;
    // Codeforces draws a chevron in the boxes it folds itself.
    if (folded.pages) caption.append(el('span', { class: FOLD_CHEVRON }, lineIcon(['m6 9 6 6 6-6'])));
    const show = (open: boolean): void => {
      box.toggleAttribute(ASIDE_OPEN_ATTRIBUTE, open);
      caption.setAttribute('aria-expanded', String(open));
      if (open)
        for (const part of box.querySelectorAll<HTMLElement>(':scope > [data-page-url]'))
          part.style.removeProperty('display');
    };
    const handle = (event: Event): void => {
      if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return;
      if ((event.target as Element).closest('a')) return;
      event.preventDefault();
      event.stopPropagation();
      const open = !box.hasAttribute(ASIDE_OPEN_ATTRIBUTE);
      show(open);
      saveOpen(key, open);
    };
    foldHandlers.set(caption, handle);
    caption.setAttribute('role', 'button');
    caption.tabIndex = 0;
    caption.addEventListener('click', handle, true);
    caption.addEventListener('keydown', handle);
    show(readOpen(key));
  },
  revert(caption) {
    const handle = foldHandlers.get(caption);
    if (!handle) return;
    foldHandlers.delete(caption);
    caption.removeEventListener('click', handle, true);
    caption.removeEventListener('keydown', handle);
    caption.removeAttribute('role');
    caption.removeAttribute('tabindex');
    caption.removeAttribute('aria-expanded');
    caption.querySelector(`.${FOLD_CHEVRON}`)?.remove();
    caption.parentElement?.removeAttribute(ASIDE_OPEN_ATTRIBUTE);
  },
};

/** Marks a broken image, and its holder when the image is all the holder shows. */
function markBroken(image: Element): void {
  image.setAttribute('data-oc-broken', '');
  const holder = image.parentElement;
  if (holder && !holder.matches('#sidebar, .sidebox') && holder.children.length === 1 && !holder.textContent.trim())
    holder.setAttribute('data-oc-broken', '');
}

const hideBrokenImage = (event: Event): void => {
  markBroken(event.target as Element);
};

/** Hides an aside image that failed to load, in place of the browser's broken image glyph and its alt text. */
export const asideBrokenImage: SkinAdapter = {
  name: 'aside-broken-image',
  // The logo of an Edu course has an adapter of its own, which keeps the box.
  selector: '#sidebar img:not(._logo_div > img)',
  reason: 'Whether an image failed to load is known only from its error event.',
  looks: 'skinned',
  adapt(image) {
    if (!(image instanceof HTMLImageElement)) return;
    if (image.complete && image.naturalWidth === 0 && image.currentSrc) markBroken(image);
    else image.addEventListener('error', hideBrokenImage, { once: true });
  },
  revert(image) {
    image.removeEventListener('error', hideBrokenImage);
    image.removeAttribute('data-oc-broken');
    image.parentElement?.removeAttribute('data-oc-broken');
  },
};

const shortenedHandles = new WeakMap<HTMLElement, string>();

/** Shows the whole handle where Codeforces cut it in the middle ("idontwannadothis…e"); the aside has room for it. */
export const asideFullHandle: SkinAdapter = {
  name: 'aside-full-handle',
  selector: "#sidebar a.rated-user[href^='/profile/']",
  reason: 'Codeforces cuts long handles in the server text; only the link target holds the whole handle.',
  looks: 'skinned',
  when: 'parsed',
  adapt(link) {
    const handle = decodeURIComponent(link.getAttribute('href')?.slice('/profile/'.length) ?? '');
    const text = link.lastChild;
    if (!handle || !link.textContent.includes('\u2026') || !(text instanceof Text)) return;
    const head = link.firstElementChild?.textContent ?? '';
    shortenedHandles.set(link, text.data);
    text.data = handle.slice(head.length);
  },
  revert(link) {
    const original = shortenedHandles.get(link);
    if (original === undefined || !(link.lastChild instanceof Text)) return;
    link.lastChild.data = original;
    shortenedHandles.delete(link);
  },
};
