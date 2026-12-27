import { el, svg } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { timeAgo } from '@/core/format/time';
import { playSound } from '@/core/sound/sound-player';
import { realNameOf } from '@/platforms/codeforces/api/queries';
import type { User } from '@/platforms/codeforces/api/types';
import { changeFriend } from '@/platforms/codeforces/components/user-handle/friend-request';
import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import { profilePath, rankClassForRating } from '@/platforms/codeforces/components/user-handle/user-handle';
import { rankOf } from '@/platforms/codeforces/ranks';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { count } from '@/telemetry/count';

import type { UserCardData } from './card-data';
import { type CardParts, errorLine, setRole } from './cards';
import { showAccountPhotos } from './person-photo';

/** Codeforces shows "online" for a user seen in the last few minutes. */
const ONLINE_WINDOW_SECONDS = 5 * 60;
const STAR_PATH = 'M12 2.8l2.75 5.57 6.15.9-4.45 4.33 1.05 6.12L12 16.83l-5.5 2.89 1.05-6.12L3.1 9.27l6.15-.9z';
const ADD_FRIEND_ICON = [
  'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
  'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  'M19 8v6',
  'M22 11h-6',
];
const PIN_ICON = ['M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z', 'M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'];
const ORG_ICON = ['M3 21h18', 'M5 21V7l7-4 7 4v14', 'M9 21v-6h6v6', 'M9 10h.01', 'M15 10h.01'];

/** "online now" within a few minutes of the last visit, else how long ago, as a sentence part. */
export function lastSeenText(lastOnlineSeconds: number, nowMs = Date.now()): string {
  if (nowMs / 1000 - lastOnlineSeconds < ONLINE_WINDOW_SECONDS) return 'Online now';
  return `Last seen ${timeAgo(lastOnlineSeconds * 1000, nowMs)}`;
}

/** The rank color class of a rating. A rating of 0 is a rating, unlike in the lists, where 0 stands for none. */
const rankClassOf = (rating: number | undefined): string =>
  rankClassForRating(rating === undefined ? undefined : Math.max(rating, 1));

/** The title Codeforces gives the user, which can be more than the rank of the rating, such as "Tourist" from 4000. */
function titleOf({ rank, rating }: User): string {
  if (rank) return rank.replaceAll(/(?<=^|\s)\p{Ll}/gu, (letter) => letter.toUpperCase());
  return rating === undefined ? 'Unrated' : rankOf(rating).title;
}

/** The handle as the card's title: in its rank color, with the legendary first letter as Codeforces marks it. */
function rankedHandle(user: User): HTMLElement {
  const rankClass = rankClassOf(user.rating);
  return el(
    'span',
    { class: rankClass },
    rankClass === 'user-legendary'
      ? [el('span', { class: 'legendary-user-first-letter' }, user.handle.charAt(0)), user.handle.slice(1)]
      : user.handle,
  );
}

const fact = (value: string, label: string, rankClass?: string): HTMLElement =>
  el('div', { class: 'oc-hovercard__fact' }, [el('b', { class: rankClass }, value), el('span', {}, label)]);

const iconLine = (icon: readonly string[], text: string, href?: string): HTMLElement =>
  el('div', { class: 'oc-hovercard__line oc-usercard__line' }, [
    lineIcon(icon, 14),
    href
      ? el('a', { class: 'oc-grow oc-usercard__link', href, title: text }, text)
      : el('span', { class: 'oc-grow', title: text }, text),
  ]);

function friendStar(): SVGElement {
  return svg('svg', { class: 'oc-usercard__star', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [
    svg('path', { d: STAR_PATH }),
  ]);
}

/** Whether the card may offer a friend action: signed in, the list known, and not the user's own handle. */
function canChangeFriend(handle: string): boolean {
  return friendStore.known && !!friendStore.ownerHandle && handle.toLowerCase() !== friendStore.ownerHandle;
}

/** The card's actions: the friend button, which sends Codeforces' request only on a click, and the profile link. */
export function userActions(handle: string, onError: (message: string) => void): HTMLElement {
  const profile = el(
    'a',
    { class: 'oc-button oc-button--sm oc-usercard__profile', href: profilePath(handle) },
    'Profile',
  );
  if (!canChangeFriend(handle)) return el('div', { class: 'oc-usercard__actions' }, profile);
  const friend = friendStore.isFriend(handle);
  const button = el(
    'button',
    friend
      ? {
          type: 'button',
          class: 'oc-button oc-button--sm oc-usercard__friend is-friend',
          'aria-label': `Remove ${handle} from friends`,
        }
      : {
          type: 'button',
          class: 'oc-button oc-button--sm oc-button--primary oc-usercard__friend',
        },
    friend
      ? [
          friendStar(),
          el('span', { class: 'oc-usercard__is' }, 'Friend'),
          el('span', { class: 'oc-usercard__remove' }, 'Remove friend'),
        ]
      : [lineIcon(ADD_FRIEND_ICON, 14), 'Add friend'],
  );
  const actions = el('div', { class: 'oc-usercard__actions' }, [button, profile]);
  const change = (): void => {
    if (button.getAttribute('aria-busy') === 'true') return;
    button.setAttribute('aria-busy', 'true');
    onError('');
    changeFriend(handle, !friend).then(
      () => {
        friendStore.setFriend(handle, !friend);
        playSound(friend ? 'friend-removed' : 'friend-added');
        if (!friend) count('friend.add');
        const next = userActions(handle, onError);
        actions.replaceWith(next);
        next.querySelector<HTMLButtonElement>('.oc-usercard__friend')?.focus();
      },
      (error: unknown) => {
        button.removeAttribute('aria-busy');
        playSound('action-failed');
        onError(error instanceof Error ? error.message : 'Could not change the friend list.');
      },
    );
  };
  button.addEventListener('click', byUser(change));
  return actions;
}

/** Puts the real name between the handle and the rank; a user who gave none gets no line. */
function showRealName(head: HTMLElement, user: User): void {
  const name = realNameOf(user);
  if (!name) return;
  head
    .querySelector('[data-role="title"]')
    ?.after(el('div', { class: 'oc-usercard__name', 'data-role': 'name', title: name }, name));
}

/** Fills a handle card from one `user.info` answer. */
export function fillUserCard(parts: CardParts, user: UserCardData | null): void {
  if (!user) {
    parts.body.replaceChildren(errorLine('No such user.'));
    return;
  }
  const { rating, maxRating = rating } = user;
  const ratingFact = (value: number | undefined, label: string): HTMLElement =>
    fact(String(value ?? 'None'), label, value === undefined ? undefined : rankClassOf(value));
  setRole(parts.head, 'title', rankedHandle(user));
  showRealName(parts.head, user);
  setRole(parts.head, 'sub', titleOf(user));
  const avatar = parts.head.querySelector<HTMLElement>('[data-role="avatar"]');
  if (avatar) showAccountPhotos(avatar, user);

  const place = [user.city, user.country].filter((part): part is string => !!part?.trim()).join(', ');
  const organization = user.organization?.trim();
  const error = el('div', { class: 'oc-hovercard__line oc-usercard__error', role: 'status' });
  const showError = (message: string): void => {
    error.textContent = message;
  };
  const rows: (HTMLElement | null)[] = [
    el('div', { class: 'oc-hovercard__facts' }, [
      ratingFact(rating, 'Rating'),
      ratingFact(maxRating, 'Max'),
      fact((user.friendOfCount ?? 0).toLocaleString('en-US'), 'Friend of'),
    ]),
    place ? iconLine(PIN_ICON, place) : null,
    organization ? iconLine(ORG_ICON, organization, user.organizationHref) : null,
    user.lastOnlineTimeSeconds
      ? el('div', { class: 'oc-hovercard__line oc-faint' }, lastSeenText(user.lastOnlineTimeSeconds))
      : null,
    error,
    el('div', { class: 'oc-hovercard__foot oc-usercard__foot' }, userActions(user.handle, showError)),
  ];
  parts.body.replaceChildren(...rows.filter((row): row is HTMLElement => !!row));
}
