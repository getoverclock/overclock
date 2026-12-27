import { type Children, el } from '@/core/dom/create-element';
import { handleOfLink, NATIVE_USER_HANDLE } from '@/platforms/codeforces/components/user-handle/user-handle';
import type { FriendCard, FriendInstitute } from '@/platforms/codeforces/people/friend-cards';
import { rankAt } from '@/platforms/codeforces/rating-graph/model';
import { countryCode } from '@/platforms/codeforces/ratings/countries';
import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';
import { restoreColumns } from '@/platforms/codeforces/table-columns';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { organizationTile } from '@/platforms/codeforces/ui/organization-tile';
import { rankEmblem } from '@/platforms/codeforces/ui/rank-emblem';

import { choiceMark } from './marks';
import { averageRating, type Friend, type FriendGroup, lastSeenText, rankOfTitle, rankRange } from './model';

const PICTURE_SIZE = 36;
const TITLE_MARK_SIZE = 24;
const CHEVRON = ['m6 9 6 6 6-6'];

interface FriendParts {
  readonly picture: HTMLElement;
  readonly rating: HTMLElement;
  readonly name: HTMLElement;
  readonly institute: HTMLElement;
  readonly country: HTMLElement;
  readonly seen: HTMLElement;
}

/** One friend: Codeforces' own table row with the parts Overclock adds to it. */
export interface FriendRow {
  readonly row: HTMLTableRowElement;
  readonly link: HTMLAnchorElement;
  friend: Friend;
  /** Null until the row is dressed. Its height is the same before and after. */
  parts: FriendParts | null;
  /** The page itself says that the person has no rating. */
  readonly isUnrated: boolean;
}

/** Codeforces' own rows of the friends table, read and marked, without Overclock's parts yet. */
export function takeFriendRows(body: HTMLTableSectionElement): FriendRow[] {
  const table = body.closest('table');
  // Moved in Classic. This page draws no heads, so here the columns cannot move.
  if (table) restoreColumns(table);
  return [...body.querySelectorAll('tr')].flatMap((row, place): FriendRow[] => {
    const link = row.querySelector<HTMLAnchorElement>(NATIVE_USER_HANDLE);
    const handle = link && handleOfLink(link);
    if (!handle || row.childElementCount !== 3) return [];
    const { title } = link;
    const friend = { handle, place, rank: rankOfTitle(title, handle), card: null };
    row.dataset.ocFriend = handle;
    return [{ row, link, friend, parts: null, isUnrated: /^unrated/iu.test(title) }];
  });
}

/** Adds Overclock's parts to a row and writes what is known of the friend. */
export function dressFriendRow(friendRow: FriendRow, showPictures: boolean): void {
  const { row, link, friend } = friendRow;
  const parts: FriendParts = {
    picture: el('span', { class: 'oc-friend__picture', 'aria-hidden': 'true' }),
    rating: el('span', { class: 'oc-friend__rating' }),
    name: el('td', { class: 'oc-friend__name' }),
    institute: el('td', { class: 'oc-friend__fact oc-friend__institute' }),
    country: el('td', { class: 'oc-friend__fact oc-friend__country' }),
    seen: el('td', { class: 'oc-friend__fact oc-friend__seen' }),
  };
  friendRow.parts = parts;
  fillFriendRow(friendRow, showPictures);
  link.before(parts.picture);
  link.after(parts.rating);
  row.lastElementChild?.before(parts.name, parts.institute, parts.country, parts.seen);
  row.style.setProperty('--oc-friend-rank', `var(${friend.rank?.color ?? '--oc-rank-unrated'})`);
}

/** Gives a row back to Codeforces as it was. */
export function releaseFriendRow({ row, parts }: FriendRow): void {
  for (const part of Object.values(parts ?? {}) as HTMLElement[]) part.remove();
  for (const name of [...row.getAttributeNames()].filter((attribute) => attribute.startsWith('data-oc-friend')))
    row.removeAttribute(name);
  row.style.removeProperty('--oc-friend-rank');
  if (row.getAttribute('style') === '') row.removeAttribute('style');
}

function flag(country: string): HTMLElement | null {
  const code = countryCode(country);
  if (!code) return null;
  const src = extensionUrl(`/flags/${code}.svg`);
  return el('img', { class: 'oc-friend__flag', src, alt: '', title: country, width: 16, height: 12, loading: 'lazy' });
}

const tileOf = ({ name, logo }: FriendInstitute, size: 'sm' | 'md'): HTMLElement => {
  const tile = organizationTile({ name, institution: { logo } }, size);
  tile.title = name;
  return tile;
};

const textOf = (text: string): HTMLElement => el('span', { class: 'oc-friend__text', title: text }, text);

function photo({ picture }: FriendCard): HTMLElement {
  return el('img', {
    class: 'oc-friend__photo',
    src: picture,
    alt: '',
    width: PICTURE_SIZE,
    height: PICTURE_SIZE,
    loading: 'lazy',
    decoding: 'async',
    referrerpolicy: 'no-referrer',
    onerror: (event) => {
      (event.currentTarget as Element).remove();
    },
  });
}

/** Writes what is known of a friend into a dressed row. Every part keeps its box, so nothing moves. */
export function fillFriendRow({ friend: { handle, card }, parts, isUnrated }: FriendRow, showPictures: boolean): void {
  if (!parts) return;
  const country = card?.country ?? '';
  const institute = card?.institute;
  parts.picture.replaceChildren(
    ...[
      Array.from(handle)[0]?.toUpperCase() ?? '',
      card?.picture && showPictures ? photo(card) : null,
      flag(country),
    ].filter((part) => part !== null),
  );
  const isRated = Boolean(card?.rating);
  parts.rating.textContent = isRated ? String(card?.rating) : isUnrated || card ? 'Unrated' : '';
  parts.rating.toggleAttribute('data-unrated', !isRated);
  parts.name.replaceChildren(
    ...(card?.name ? [textOf(card.name)] : []),
    ...(institute
      ? [
          tileOf(institute, 'sm'),
          el('span', { class: 'oc-friend__also' }, [tileOf(institute, 'sm'), textOf(institute.name)]),
        ]
      : []),
  );
  parts.institute.replaceChildren(...(institute ? [tileOf(institute, 'sm'), textOf(institute.name)] : []));
  const countryFlag = flag(country);
  parts.country.replaceChildren(...(countryFlag ? [countryFlag] : []), ...(country ? [textOf(country)] : []));
  parts.seen.textContent = lastSeenText(card?.seenAt ?? 0, Date.now());
}

const LABELS = [
  ['who', 'Who'],
  ['name', 'Name'],
  ['institute', 'Organization'],
  ['country', 'Country'],
  ['seen', 'Last seen'],
] as const;

const labels = (): HTMLElement =>
  el(
    'div',
    { class: 'oc-friends-columns' },
    LABELS.map(([fact, label]) => el('span', { 'data-fact': fact }, label)),
  );

// No cell here is a th: Codeforces' own script hides or moves a column on a press or a drag of any th in the table.

/** The names of the List columns over the first group. */
export const labelsRow = (): HTMLTableRowElement =>
  el('tr', { class: 'oc-friends-labels' }, el('td', { role: 'columnheader' }, labels()));

/** A row that draws the box behind the friends after it. Its `rows` is the number of lines the box holds. */
export interface BoxRow {
  readonly row: HTMLTableRowElement;
  /** Shows how many of its friends are on screen, and their average. */
  readonly paint: (friends: readonly Friend[], shown: number, isClosed: boolean) => void;
}

/** The box of a list without groups: List has the column names as its head, Grid starts with the first friend. */
export function plainBox(hasLabels: boolean): BoxRow {
  const row = el('tr', { class: `oc-friends-box oc-friends-box--${hasLabels ? 'labels' : 'plain'}` }, [
    el('td', hasLabels ? { role: 'columnheader' } : { 'aria-hidden': 'true' }, hasLabels ? labels() : null),
  ]);
  return { row, paint: () => undefined };
}

function markOf({ mark }: FriendGroup): HTMLElement {
  const slot = (content: Children, isPlain = false): HTMLElement =>
    el('span', { class: `oc-friends-title__mark${isPlain ? ' oc-friends-title__mark--plain' : ''}` }, content);
  switch (mark.kind) {
    case 'institute':
      return slot(tileOf(mark.institute, 'md'));
    case 'rank':
      return slot(rankEmblem(mark.rank, TITLE_MARK_SIZE));
    case 'country': {
      const countryFlag = flag(mark.country);
      return countryFlag ? slot(countryFlag) : slot(choiceMark('country'), true);
    }
    case 'plain':
      return slot(choiceMark(mark.of), true);
  }
}

/** The title row of a group. A press closes and opens the group. */
export function groupBox(group: FriendGroup, onToggle: (event: MouseEvent) => void): BoxRow {
  const meta = el('span', { class: 'oc-friends-title__meta' });
  const rank = group.mark.kind === 'rank' ? group.mark.rank : undefined;
  const ownWord = (group.mark.kind === 'institute' ? group.mark.institute.word : undefined) ?? 'organization';
  const name = el('span', { class: 'oc-friends-title__name', title: group.title }, group.title);
  if (rank) name.style.color = `var(${rank.color})`;
  const button = el(
    'button',
    { class: 'oc-friends-title', type: 'button', 'data-oc-works-alone': 'friends-group', onclick: onToggle },
    [markOf(group), name, meta, el('span', { class: 'oc-friends-title__chevron' }, lineIcon(CHEVRON, 16))],
  );
  return {
    row: el('tr', { class: 'oc-friends-box' }, el('td', { role: 'rowheader' }, button)),
    paint(friends, shown, isClosed) {
      button.setAttribute('aria-expanded', String(!isClosed));
      const total = friends.length;
      const count = `${shown < total ? `${String(shown)} of ` : ''}${String(total)} ${total === 1 ? 'friend' : 'friends'}`;
      const average = averageRating(friends);
      const stat =
        rank === undefined
          ? average > 0 && [
              ' · avg ',
              el(
                'b',
                { class: 'oc-friends-title__average', style: { '--oc-friend-rank': `var(${rankAt(average).color})` } },
                average,
              ),
            ]
          : ` · ${rankRange(rank)}`;
      meta.replaceChildren(el('span', null, [group.isOwn && `Your ${ownWord} · `, count, stat]));
    },
  };
}
