import { FAVOURITE_ICON_PATHS, favouriteIcon, onFavouriteIconChanged } from '@/platforms/codeforces/favourite-icon';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import type { SkinAdapter } from './adapter';

const CROSS = ['M18 6 6 18', 'M6 6l12 12'];

/** Line icon paths on a 24 by 24 grid, by the name the bitmap map gives. */
export const ICON_PATHS = {
  star: FAVOURITE_ICON_PATHS.star,
  'star-filled': FAVOURITE_ICON_PATHS.star,
  bookmark: FAVOURITE_ICON_PATHS.bookmark,
  'bookmark-filled': FAVOURITE_ICON_PATHS.bookmark,
  user: ['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'],
  comment: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
  calendar: [
    'M8 2v4',
    'M16 2v4',
    'M3 10h18',
    'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  ],
  tag: [
    'M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z',
    'M7.5 7.5h.01',
  ],
  hourglass: [
    'M5 22h14',
    'M5 2h14',
    'M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22',
    'M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2',
  ],
  pencil: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z'],
  chart: ['M3 3v18h18', 'm7 15 4-4 3 3 5-6'],
  send: ['m22 2-7 20-4-9-9-4Z', 'M22 2 11 13'],
  cross: CROSS,
  paperclip: ['m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5'],
  'users-plus': [
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
    'M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    'M19 8v6',
    'M22 11h-6',
  ],
  'list-plus': ['M11 12H3', 'M16 6H3', 'M16 18H3', 'M18 9v6', 'M21 12h-6'],
  check: ['M20 6 9 17l-5-5'],
  bolt: ['M13 2 3 14h9l-1 8 10-12h-9l1-8z'],
  mail: ['M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'm22 7-10 6L2 7'],
  document: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z', 'M14 2v6h6'],
  settings: ['M4 6h10', 'M18 6h2', 'M4 12h4', 'M12 12h8', 'M4 18h12', 'M16 4v4', 'M10 10v4', 'M18 16v4'],
} as const satisfies Record<string, readonly string[]>;

type BitmapIconName = keyof typeof ICON_PATHS;

/** Codeforces bitmap icons by file name, and the line icon that replaces each. First match wins. */
export const BITMAP_ICONS: readonly (readonly [RegExp, BitmapIconName])[] = [
  [/\/star_(?:yellow|blue)_\d+\.png$/, 'star-filled'],
  [/\/star_gray_\d+\.png$/, 'star'],
  [/\/(?:icons\/user|blog\/user_16x16)\.png$/, 'user'],
  [/\/(?:comment-12x12|comments_16x16|comments-48x48)\.png$/, 'comment'],
  [/\/(?:blog\/date_16x16|icons\/calendar)\.png$/, 'calendar'],
  [/\/blog\/tags\.png$/, 'tag'],
  [/\/icons\/hourglass\.png$/, 'hourglass'],
  [/\/(?:icons\/x-update-12x12|actions\/new_topic)\.png$/, 'pencil'],
  [/\/icons\/rating-\d+x\d+\.png$/, 'chart'],
  [/\/(?:icons\/mail|actions\/mail_generic)\.png$/, 'mail'],
  [/\/icons\/blog\.png$/, 'document'],
  [/\/icons\/settings\.png$/, 'settings'],
  [/\/icons\/submit-22x22\.png$/, 'send'],
  [/\/images\/delete\.png$/, 'cross'],
  [/\/icons\/close-10x10\.png$/, 'cross'],
  [/\/icons\/paperclip-16x16\.png$/, 'paperclip'],
  [/\/actions\/add_group\.png$/, 'users-plus'],
  [/\/actions\/add_list\.png$/, 'list-plus'],
  [/\/icons\/ok-16x16\.png$/, 'check'],
  [/\/icons\/lightning-16x16\.png$/, 'bolt'],
];

/** The line icon for a Codeforces bitmap source, or undefined for an image the set does not cover. */
export function bitmapIconName(source: string): BitmapIconName | undefined {
  const path = source.replace(/[?#].*$/, '');
  return BITMAP_ICONS.find(([pattern]) => pattern.test(path))?.[1];
}

const ICON_SIZE = 16;
const RATING_STAR_SIZE = 12;
const FAVOURITE_IMAGE = '.toggle-favourite, .add-favourite, .remove-favourite';
const CONTROL_IMAGE = `${FAVOURITE_IMAGE}, .friendStar, .starredUserTalk, [onclick]`;

/** True for an image the site makes clickable on its own (the stars of favourites, friends and talks), outside any link. */
export function isBitmapControl(image: HTMLImageElement): boolean {
  if (image.closest('a, button')) return false;
  return image.style.cursor === 'pointer' || image.matches(CONTROL_IMAGE);
}

/** A star that is not a control marks a rating (gym difficulty): it stays small and quiet, never a toggle look. */
function isRatingStar(image: HTMLImageElement, name: BitmapIconName): boolean {
  return (name === 'star' || name === 'star-filled') && !isBitmapControl(image) && !image.closest('a, button');
}

interface Replacement {
  readonly host: HTMLElement;
  readonly observer: MutationObserver;
}

const replacements = new WeakMap<HTMLImageElement, Replacement>();

/** The user's icon for a favourite: friend stars and rating stars stay stars. */
function chosenIconName(image: HTMLImageElement, name: BitmapIconName): BitmapIconName {
  if (favouriteIcon() !== 'bookmark' || !image.matches(FAVOURITE_IMAGE)) return name;
  if (name === 'star-filled') return 'bookmark-filled';
  return name === 'star' ? 'bookmark' : name;
}

function draw(host: HTMLElement, image: HTMLImageElement, bitmapName: BitmapIconName): void {
  const name = chosenIconName(image, bitmapName);
  const rating = isRatingStar(image, name);
  const size = rating ? RATING_STAR_SIZE : ICON_SIZE;
  const icon = lineIcon(ICON_PATHS[name], size);
  if (rating) host.dataset.ocIconRating = '';
  else delete host.dataset.ocIconRating;
  icon.style.display = 'block';
  if (name === 'star-filled' || name === 'bookmark-filled') icon.setAttribute('fill', 'currentColor');
  host.dataset.ocIcon = name;
  host.style.width = `${size}px`;
  host.style.height = `${size}px`;
  host.shadowRoot?.replaceChildren(icon);
}

function restore(image: HTMLImageElement): void {
  const replacement = replacements.get(image);
  if (!replacement) return;
  replacements.delete(image);
  replacement.observer.disconnect();
  replacement.host.remove();
  delete image.dataset.ocIconReplaced;
}

onFavouriteIconChanged(() => {
  for (const image of document.querySelectorAll<HTMLImageElement>('img[data-oc-icon-replaced]')) {
    const host = image.matches(FAVOURITE_IMAGE) ? replacements.get(image)?.host : undefined;
    const name = bitmapIconName(image.getAttribute('src') ?? '');
    if (host && name) draw(host, image, name);
  }
});

/**
 * Replaces Codeforces' 2010 bitmap icons with Overclock line icons in the text color of their place. The image stays
 * in the page, hidden, so site scripts that toggle its source (favourite stars) and its click handler keep working.
 */
export const bitmapIcons: SkinAdapter = {
  name: 'bitmap-icons',
  selector: "img[src*='/images/']",
  reason: 'A bitmap cannot take a color role; only a script can put a line icon in its place.',
  looks: 'skinned',
  adapt(element) {
    if (!(element instanceof HTMLImageElement) || replacements.has(element)) return;
    if (element.closest('.ttypography, .problem-statement, .vote-for-comment, [class^="topic-vote-"]')) return;
    if (element.matches('.delete-resource-link')) return;
    const name = bitmapIconName(element.getAttribute('src') ?? '');
    if (!name) return;
    // The host is an HTML element with the icon in a shadow root: Codeforces' form script reads `className.split`.
    const host = document.createElement('span');
    host.className = 'oc-ico';
    host.setAttribute('data-oc-works-alone', 'icon-of-site');
    host.attachShadow({ mode: 'open' });
    if (element.title) host.title = element.title;
    if (!element.closest('a'))
      host.addEventListener('click', () => {
        element.click();
      });
    if (isBitmapControl(element)) {
      host.dataset.ocIconAction = '';
      host.tabIndex = 0;
      host.setAttribute('role', 'button');
      host.setAttribute('aria-label', element.title || element.alt || name);
      host.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        element.click();
      });
    }
    draw(host, element, name);
    const observer = new MutationObserver(() => {
      const next = bitmapIconName(element.getAttribute('src') ?? '');
      if (next) draw(host, element, next);
      else restore(element);
    });
    observer.observe(element, { attributes: true, attributeFilter: ['src'] });
    replacements.set(element, { host, observer });
    element.dataset.ocIconReplaced = '';
    element.after(host);
  },
  revert(element) {
    if (element instanceof HTMLImageElement) restore(element);
  },
};
