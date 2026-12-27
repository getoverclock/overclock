import { type Children, el } from '@/core/dom/create-element';
import { renderUserHandle } from '@/platforms/codeforces/components/user-handle/user-handle';
import { drawPicture } from '@/platforms/codeforces/pictures/draw-picture';
import { HERO_LAST_CHANGE_AGE_ATTRIBUTE } from '@/platforms/codeforces/profile-contract';
import { HERO_CONTEST_COUNT_ATTRIBUTE, HERO_LAST_CHANGE_ATTRIBUTE } from '@/platforms/codeforces/rating-graph/model';
import { extensionUrl, loadInstitutions } from '@/platforms/codeforces/ratings/institution-data';
import { normalizeOrganizationName } from '@/platforms/codeforces/ratings/organization-names';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { institutionGlyph } from '@/platforms/codeforces/ui/rank-emblem';

import type { HeroRating, HeroValues } from './hero-values';
import { nextRank, rankColorName } from './rank-ladder';

export const CALENDAR_ICON = [
  'M8 2v4',
  'M16 2v4',
  'M3 10h18',
  'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
];

/** The facts that arrive after the card is built. A fact the profile turns out not to have leaves the card. */
export type LateFact = 'solved' | 'best-streak' | 'contests';

const FACT_ICONS: Readonly<Record<LateFact | 'friends' | 'my-friends', readonly string[]>> = {
  solved: ['M20 6 9 17l-5-5'],
  'best-streak': [
    'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z',
  ],
  contests: [
    'M6 9H4.5a2.5 2.5 0 0 1 0-5H6',
    'M18 9h1.5a2.5 2.5 0 0 0 0-5H18',
    'M4 22h16',
    'M10 14.7V17c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22',
    'M14 14.7V17c0 .6.5 1 1 1.2 1.1.6 2 2 2 3.8',
    'M18 2H6v7a6 6 0 0 0 12 0z',
  ],
  friends: [
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
    'M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    'M22 21v-2a4 4 0 0 0-3-3.9',
    'M16 3.1a4 4 0 0 1 0 7.8',
  ],
  // The star that marks a friend everywhere on the site.
  'my-friends': ['M12 2l3.1 6.3 6.9 1-5 4.8 1.2 6.9-6.2-3.2L5.8 21 7 14.1 2 9.3l6.9-1z'],
};

const CHEVRON_ICON = ['m9 18 6-6-6-6'];

const PIN_ICON = ['M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z', 'M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'];

export const FRIEND_OF_TITLE = 'Users who added this user as a friend';

export const factIcon = (fact: keyof typeof FACT_ICONS, size = 14): SVGSVGElement => lineIcon(FACT_ICONS[fact], size);

const NBSP = '\u00a0';

/** Which text of a late fact a node holds; `fillHero` in hero-card.ts writes it. */
export type LateText = LateFact | `${LateFact}-short` | `${LateFact}-note` | `${LateFact}-note-month` | 'my-friends';

/** An empty node that holds its line until `fillHero` writes the text. */
export const lateText = (text: LateText, className: string): HTMLElement =>
  el(
    'span',
    { class: className, 'data-oc-late': text, ...(text === 'contests' ? { [HERO_CONTEST_COUNT_ATTRIBUTE]: '' } : {}) },
    NBSP,
  );

/** The way to the user's own friend list. The stylesheet stretches the link over the whole box that holds it. */
export const myFriendsLink = (): HTMLElement =>
  el('a', { class: 'oc-my-friends-link', href: '/friends' }, 'My friends');

export const myFriendsArrow = (): HTMLElement =>
  el('span', { class: 'oc-my-friends-arrow', 'aria-hidden': 'true' }, lineIcon(CHEVRON_ICON, 12));

/** The note of a number: the last year, then the last month where it fits. */
export const lateNote = (fact: LateFact, className: string): HTMLElement =>
  el('span', { class: `oc-late-note ${className}`, 'data-oc-empty': '' }, [
    lateText(`${fact}-note`, 'oc-late-note-part'),
    lateText(`${fact}-note-month`, 'oc-late-note-part'),
  ]);

/** The handle, breakable only after a separator, with the separators a step back so its words read apart. */
export function heroName(values: HeroValues): HTMLElement {
  const handle = renderUserHandle(
    { handle: values.handle, rankClass: values.rankClass },
    { className: 'oc-profile-hero-handle', hoverCard: false, friendMark: false },
  );
  for (const node of [...handle.childNodes]) {
    if (node.nodeType !== Node.TEXT_NODE || !/[_.-]/.test(node.textContent ?? '')) continue;
    const pieces = (node.textContent ?? '').split(/([_.-])/).filter(Boolean);
    node.replaceWith(
      ...pieces.flatMap((piece): (Node | string)[] =>
        /^[_.-]$/.test(piece)
          ? [el('span', { class: 'oc-profile-hero-separator' }, piece), document.createElement('wbr')]
          : [piece],
      ),
    );
  }
  const { length } = values.handle;
  const size = length > 20 ? 'longest' : length > 14 ? 'long' : null;
  return el('h1', { class: 'oc-profile-hero-name', 'data-oc-length': size, title: size && values.handle }, [
    handle,
    values.badges.length
      ? el(
          'span',
          { class: 'oc-profile-hero-badges' },
          values.badges.map((badge) =>
            el('img', { class: 'oc-profile-hero-badge', src: badge.src, alt: badge.title, title: badge.title }),
          ),
        )
      : null,
  ]);
}

/** Facts on one line; the stylesheet puts the dot between two of them, so an empty one leaves no dot. */
export const factLine = (items: readonly (HTMLElement | null)[]): HTMLElement =>
  el(
    'div',
    { class: 'oc-profile-hero-who' },
    items.map((item) =>
      item && !item.classList.contains('oc-profile-hero-item')
        ? el('span', { class: 'oc-profile-hero-item' }, item)
        : item,
    ),
  );

export const realName = ({ realName: name }: HeroValues): HTMLElement | null =>
  name ? el('span', { class: 'oc-profile-hero-real-name' }, name) : null;

export const presence = ({ presence: seen }: HeroValues): HTMLElement | null =>
  seen &&
  el('span', { class: 'oc-profile-hero-seen', title: seen.exact }, [
    seen.online ? el('i', { class: 'oc-profile-hero-online' }) : null,
    seen.text,
  ]);

/** `+173` in green, or `−4` in the colour of the text: a low number is a fact, not an error. */
export function contributionValue(contribution: number): HTMLElement {
  const up = contribution > 0;
  return el(
    'span',
    { class: up ? 'oc-profile-hero-up' : null },
    `${up ? '+' : '\u2212'}${String(Math.abs(contribution))}`,
  );
}

/** The rank title; Codeforces marks the first letter of the legendary rank. */
export function rankTitle({ title, rank }: HeroRating, breakLong = false): Children {
  const legendary = rank.id === 'legendary-grandmaster';
  const first = legendary ? el('span', { class: 'oc-profile-hero-first-letter' }, title.charAt(0)) : null;
  const rest = legendary ? title.slice(1) : title;
  const space = rest.lastIndexOf(' ');
  if (!breakLong || !isTwoLineTitle(title) || space < 0) return [first, rest];
  return [first, rest.slice(0, space), el('br'), rest.slice(space + 1)];
}

/** Two words that do not fit beside the emblem in the size of one: Candidate Master and longer. */
export const isTwoLineTitle = (title: string): boolean => title.length > 11 && title.includes(' ');

/** Titles over 16 characters, such as International Grandmaster, have a short form for small lines. */
const isLongTitle = (title: string): boolean => title.length > 16;

const shortTitle = (title: string): string =>
  isLongTitle(title)
    ? title.replace(/^International /, 'Int. ').replace('Legendary Grandmaster', 'Legendary GM')
    : title;

/** "176 to Expert", with the number and the rank in classes of their own; "Top rank" at the top. */
export function nextRankText(rating: HeroRating): Children {
  const next = nextRank(rating.value);
  if (!next) return 'Top rank';
  return [
    el('span', { class: 'oc-rank-hero-number' }, next.points.toLocaleString('en-US')),
    ' to ',
    el(
      'span',
      { class: 'oc-rank-hero-next-rank', 'data-oc-rank': rankColorName(next.rank) },
      shortTitle(next.rank.title),
    ),
  ];
}

export const shortRankTitle = ({ title }: HeroRating): string => shortTitle(title);

/** The last rating change and its age. The box keeps its size while the page's contest data loads. */
export const changeBox = (): HTMLElement =>
  el('span', { class: 'oc-rank-change', 'data-oc-change-box': '' }, [
    el('span', { class: 'oc-rank-change-chip', [HERO_LAST_CHANGE_ATTRIBUTE]: '' }, NBSP),
    el('span', { class: 'oc-rank-change-age', [HERO_LAST_CHANGE_AGE_ATTRIBUTE]: '' }, NBSP),
  ]);

/** The shipped logo of a known institution, else the building glyph; the dataset ships with the extension. */
export function organizationMark(name: string, glyphSize: number): HTMLElement {
  const mark = el('span', { class: 'oc-institute-mark', 'aria-hidden': 'true' }, institutionGlyph(glyphSize));
  const key = normalizeOrganizationName(name);
  void loadInstitutions().then((dataset) => {
    const logo = dataset?.institutions.find((institution) => institution.keys.includes(key))?.logo;
    if (!logo) return;
    drawPicture(mark, 'logos', logo, (src) => {
      mark.classList.add('oc-institute-mark-logo');
      mark.replaceChildren(el('img', { src, alt: '' }));
    });
  });
  return mark;
}

/** The flag of a country, or a pin for a country that has none. */
export const placeMark = (code: string | null, pinSize = 14): Element =>
  code
    ? el('img', { class: 'oc-profile-hero-flag', src: extensionUrl(`/flags/${code}.svg`), alt: '' })
    : lineIcon(PIN_ICON, pinSize);

type Place = NonNullable<HeroValues['place']>;

const placeName = ({ links }: Place): string => links.map(({ text }) => text).join(', ');

export const placeLink = ({ text, href }: Place['links'][number]): HTMLElement =>
  el('a', { class: 'oc-profile-hero-place-link', href }, text);

/** The flag, then "City, Country" on one line that ends in an ellipsis when it does not fit. */
export const placeText = (place: Place, className: string): HTMLElement =>
  el(
    'span',
    { class: className, role: 'group', title: placeName(place), 'aria-label': `Location: ${placeName(place)}` },
    [
      placeMark(place.flag),
      el(
        'span',
        { class: 'oc-profile-hero-place-name' },
        place.links.map((link, index) => [index ? ', ' : null, placeLink(link)]),
      ),
    ],
  );

export const picture = (photo: string | null, className: string): HTMLElement | null =>
  photo ? el('span', { class: className }, el('img', { src: photo, alt: '' })) : null;

/** Where `mountHero` puts the card's buttons, which outlive a change of variant. */
export const actionsSlot = (): HTMLElement => el('div', { 'data-oc-actions-slot': '' });
