import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';

/** Codeforces' own handle links, which the user handle adapter upgrades. Catalog name: `:--oc-rating-user`. */
export const NATIVE_USER_HANDLE = 'a.rated-user';
/** Handles that Overclock prints itself through {@link renderUserHandle} and {@link renderUserHandleText}. */
export const OWN_USER_HANDLE = '.oc-user';
/** Every handle on the page, native or Overclock's own, once upgraded. */
export const ANY_USER_HANDLE = '[data-oc-user]';

/** The rank color classes Codeforces puts on a handle, from the lowest rating each one starts at. */
const RANK_CLASS_FLOORS: readonly (readonly [floor: number, rankClass: string])[] = [
  [3000, 'user-legendary'],
  [2400, 'user-red'],
  [2100, 'user-orange'],
  [1900, 'user-violet'],
  [1600, 'user-blue'],
  [1400, 'user-cyan'],
  [1200, 'user-green'],
  [0, 'user-gray'],
];

/** The handle a user has; the rank comes from `rating` or, when the page already shows it, `rankClass`. */
export interface HandleUser {
  readonly handle: string;
  /** Current rating; `undefined` or 0 draws the handle as unrated. */
  readonly rating?: number;
  /** A Codeforces rank class such as `user-cyan`, read from the page; wins over `rating`. Empty: rank not known. */
  readonly rankClass?: string;
}

/** How one place shows a handle. */
export interface UserHandleOptions {
  /** A star after a friend's handle. Default true. */
  readonly friendMark?: boolean;
  /** The user card on hover and focus. Default true. */
  readonly hoverCard?: boolean;
  /** 'inherit' takes the size of the text around it. */
  readonly size?: 'inherit' | 'small' | 'large';
  /** Extra classes of the place, for its layout only, never its color. */
  readonly className?: string;
  /** Text shown instead of the handle, such as a shortened handle; the profile link and the card stay. */
  readonly label?: string;
  /** Link target; default the handle's profile. */
  readonly href?: string;
  readonly title?: string;
}

/** The Codeforces rank class for a rating: `user-black` when unrated, as Codeforces draws unrated users. */
export function rankClassForRating(rating: number | undefined): string {
  if (!rating) return 'user-black';
  return RANK_CLASS_FLOORS.find(([floor]) => rating >= floor)?.[1] ?? 'user-gray';
}

/** The profile path of a handle. */
export function profilePath(handle: string): string {
  return `/profile/${encodeURIComponent(handle)}`;
}

function rankClassOf(user: HandleUser): string | null {
  if (user.rankClass === '') return null;
  return user.rankClass?.match(/\buser-[a-z]+\b/)?.[0] ?? rankClassForRating(user.rating);
}

function handleParts(
  user: HandleUser,
  options: UserHandleOptions,
): {
  attributes: Record<string, string | null | undefined>;
  label: (Node | string)[] | string;
} {
  const rankClass = rankClassOf(user);
  const label = options.label ?? user.handle;
  return {
    attributes: {
      class: ['oc-user', rankClass, options.className].filter(Boolean).join(' '),
      title: options.title,
      'data-oc-user': user.handle,
      'data-oc-card': options.hoverCard === false ? 'off' : null,
      'data-oc-mark': options.friendMark === false ? 'off' : null,
      'data-oc-size': options.size && options.size !== 'inherit' ? options.size : null,
    },
    label:
      rankClass === 'user-legendary' && label.length > 0
        ? [el('span', { class: 'legendary-user-first-letter' }, label.charAt(0)), label.slice(1)]
        : label,
  };
}

/**
 * The one way Overclock prints a handle: a link with Codeforces' rank class, so every look colors it as Codeforces
 * colors its own handles, with the legendary first letter as Codeforces marks it. The user handle adapter gives the
 * link its friend state and mark, the same as for native handles.
 */
export function renderUserHandle(user: HandleUser, options: UserHandleOptions = {}): HTMLAnchorElement {
  const { attributes, label } = handleParts(user, options);
  return keepUntranslated(el('a', { ...attributes, href: options.href ?? profilePath(user.handle) }, label));
}

/**
 * The same handle for a place that is itself a link or a button, such as a palette row or a solution row, where a
 * nested link is not allowed: a span with the same classes, attributes and friend mark, and no card of its own.
 */
export function renderUserHandleText(user: HandleUser, options: UserHandleOptions = {}): HTMLSpanElement {
  const { attributes, label } = handleParts(user, { ...options, hoverCard: false });
  return keepUntranslated(el('span', attributes, label));
}

/** The handle a native Codeforces handle link points to, from its href; null when it points elsewhere. */
export function handleOfLink(link: HTMLAnchorElement): string | null {
  const href = link.getAttribute('href') ?? '';
  const match = /\/profile\/([^/?#]+)\/?(?:[?#]|$)/.exec(href);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}
