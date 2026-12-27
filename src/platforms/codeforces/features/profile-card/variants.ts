import { type Child, type Children, el } from '@/core/dom/create-element';
import { CARD_VARIANT_LABELS, type CardVariantId } from '@/platforms/codeforces/profile-layout';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { rankEmblem, requestRankEmblem } from '@/platforms/codeforces/ui/rank-emblem';

import {
  actionsSlot,
  CALENDAR_ICON,
  changeBox,
  contributionValue,
  factIcon,
  factLine,
  FRIEND_OF_TITLE,
  heroName,
  isTwoLineTitle,
  type LateFact,
  lateNote,
  lateText,
  myFriendsArrow,
  myFriendsLink,
  nextRankText,
  organizationMark,
  picture,
  placeLink,
  placeMark,
  placeText,
  presence,
  rankTitle,
  realName,
  shortRankTitle,
} from './card-parts';
import type { HeroRating, HeroValues } from './hero-values';
import { nextRank, rankColorName, rankLadder, rankProgress } from './rank-ladder';

/** One shape of a variant's drawing in the picker, on a 96 by 56 field. */
type ThumbShape = readonly [kind: 'part' | 'rank' | 'picture', x: number, y: number, width: number, height: number];

/** One layout of the profile card. A new card is one row in `CARD_TABLE` and one block in `kit/profile-cards.css`. */
export interface CardVariant {
  readonly id: CardVariantId;
  readonly label: string;
  /** Builds the content of the card from the values alone; numbers that load later stay empty nodes. */
  readonly build: (values: HeroValues) => HTMLElement;
  readonly thumb: readonly ThumbShape[];
}

/** The height of the emblem of each card on a desktop. */
const EMBLEM_SIZES: Readonly<Record<CardVariantId, number>> = { standard: 136, compact: 56, player: 176, quiet: 26 };

/** Requests the emblem of a card while Codeforces still sends the rest of the page. */
export function requestCardEmblem(card: CardVariantId, rating: HeroRating | null): void {
  requestRankEmblem(rating?.rank ?? null, EMBLEM_SIZES[card], { trim: true, rating: rating?.value });
}

const NO_RATING = 'No rated contests yet';
const FIRST_CONTEST = 'First rated contest sets the rank';

const atPeak = ({ rating, peak }: HeroValues): boolean => rating?.value === peak?.value;

/* Standard */

function standardRank(values: HeroValues): HTMLElement {
  const { rating, peak } = values;
  const long = rating !== null && isTwoLineTitle(rating.title);
  return el('div', { class: 'oc-rank-hero' }, [
    el('div', { class: 'oc-rank-hero-top' }, [
      el(
        'span',
        { class: 'oc-rank-hero-emblem' },
        rankEmblem(rating?.rank ?? null, EMBLEM_SIZES.standard, { trim: true, rating: rating?.value }),
      ),
      el('div', { class: 'oc-rank-hero-text' }, [
        el(
          'div',
          { class: `oc-rank-hero-title${long ? ' oc-rank-hero-title-long' : ''}` },
          rating ? rankTitle(rating, true) : 'Unrated',
        ),
        rating
          ? el('div', { class: 'oc-rank-hero-figure' }, [
              el('span', { class: 'oc-rank-hero-rating' }, String(rating.value)),
              values.hasContests ? changeBox() : null,
            ])
          : el('div', { class: 'oc-rank-hero-none' }, NO_RATING),
      ]),
    ]),
    rankLadder(rating, peak),
    el('div', { class: 'oc-rank-hero-foot' }, [
      el('span', { class: 'oc-rank-hero-next' }, rating ? nextRankText(rating) : FIRST_CONTEST),
      rating && peak && atPeak(values) ? el('span', { class: 'oc-rank-hero-at-peak' }, 'At peak') : null,
      rating && peak && !atPeak(values)
        ? el('span', { class: 'oc-rank-hero-peak', 'data-oc-rank': rankColorName(peak.rank) }, [
            rankEmblem(peak.rank, 28, { trim: true, rating: peak.value }),
            el('span', null, [
              'Peak ',
              el('span', { class: 'oc-rank-hero-number' }, String(peak.value)),
              ' ',
              el('span', { class: peak.rank === rating.rank ? null : 'oc-rank-hero-peak-rank' }, shortRankTitle(peak)),
            ]),
          ])
        : null,
    ]),
  ]);
}

/** One tile for where the person is from: the organization with the location beside it, or the location alone. */
function institutionPlate({ organization, place }: HeroValues): HTMLElement | null {
  if (organization) {
    return el('div', { class: 'oc-institute' }, [
      el('a', { class: 'oc-institute-link', href: organization.href }, [
        organizationMark(organization.name, 36),
        el('span', { class: 'oc-institute-text' }, [
          el('span', { class: 'oc-institute-label' }, 'Organization'),
          el('span', { class: 'oc-institute-name', title: organization.name }, organization.name),
        ]),
      ]),
      place ? placeText(place, 'oc-institute-place') : null,
    ]);
  }
  const [nearest, country] = place?.links ?? [];
  if (!place || !nearest) return null;
  return el('div', { class: 'oc-institute' }, [
    el('span', { class: 'oc-institute-link' }, [
      el('span', { class: 'oc-institute-flag' }, placeMark(place.flag, 20)),
      el('span', { class: 'oc-institute-text' }, [
        el('span', { class: 'oc-institute-label' }, 'Location'),
        el('span', { class: 'oc-institute-name' }, placeLink(nearest)),
        country ? el('span', { class: 'oc-institute-note' }, placeLink(country)) : null,
      ]),
    ]),
  ]);
}

function statTile(fact: LateFact, label: string, note = false): HTMLElement {
  return el('div', { class: 'oc-stat-tile', 'data-oc-fact': fact }, [
    el('dt', { class: 'oc-stat-tile-label' }, [factIcon(fact), label]),
    el('dd', { class: 'oc-stat-tile-line' }, [
      lateText(fact, 'oc-stat-tile-value'),
      note ? lateNote(fact, 'oc-stat-tile-note') : null,
    ]),
  ]);
}

const friendOfTile = (friends: number): HTMLElement =>
  el('div', { class: 'oc-stat-tile oc-stat-tile-friend-of', title: FRIEND_OF_TITLE }, [
    el('dt', { class: 'oc-stat-tile-label' }, [factIcon('friends'), 'Friend of']),
    el(
      'dd',
      { class: 'oc-stat-tile-line' },
      el('span', { class: 'oc-stat-tile-value' }, friends.toLocaleString('en-US')),
    ),
  ]);

const myFriendsTile = (): HTMLElement =>
  el('div', { class: 'oc-stat-tile oc-stat-tile-my-friends oc-my-friends' }, [
    el('dt', { class: 'oc-stat-tile-label' }, [factIcon('my-friends'), myFriendsLink()]),
    el('dd', { class: 'oc-stat-tile-line' }, [lateText('my-friends', 'oc-stat-tile-value'), myFriendsArrow()]),
  ]);

function standard(values: HeroValues): HTMLElement {
  const { memberSince, friends, isOwn, contribution } = values;
  const plate = institutionPlate(values);
  return el('div', { class: 'oc-profile-card' }, [
    el('div', { class: 'oc-profile-card-head' }, [
      el('div', { class: 'oc-profile-card-who' }, [
        heroName(values),
        factLine([
          realName(values),
          memberSince ? el('span', { title: memberSince.exact }, `Member since ${memberSince.text}`) : null,
          contribution ? el('span', null, ['Contribution ', contributionValue(contribution)]) : null,
          presence(values),
        ]),
      ]),
      actionsSlot(),
    ]),
    standardRank(values),
    el('div', { class: 'oc-profile-card-facts' }, [
      plate,
      el('dl', { class: `oc-stat-tiles${plate ? '' : ' oc-stat-tiles-tall'}${isOwn ? ' oc-stat-tiles-own' : ''}` }, [
        statTile('solved', 'Solved', true),
        statTile('best-streak', 'Best streak', true),
        values.hasContests ? statTile('contests', 'Contests') : null,
        friends === null ? null : friendOfTile(friends),
        isOwn ? myFriendsTile() : null,
      ]),
    ]),
    picture(values.photo, 'oc-profile-hero-photo'),
  ]);
}

/* Compact */

function compact(values: HeroValues): HTMLElement {
  const { rating, peak, place, organization, memberSince } = values;
  const number = (fact: LateFact, label: string, short = false): HTMLElement =>
    el('div', { class: 'oc-card-number', 'data-oc-fact': fact }, [
      el('dt', { class: 'oc-card-number-label' }, label),
      el('dd', { class: 'oc-card-number-value' }, lateText(short ? `${fact}-short` : fact, 'oc-card-number-text')),
    ]);
  return el('div', { class: 'oc-profile-card' }, [
    picture(values.photo, 'oc-card-picture'),
    el('div', { class: 'oc-profile-card-who' }, [
      heroName(values),
      factLine([
        realName(values),
        place ? placeText(place, 'oc-card-place') : null,
        // A person who gives neither would leave the line under the name empty.
        !place && !organization && memberSince
          ? el('span', { title: memberSince.exact }, `Member since ${memberSince.text}`)
          : null,
        organization
          ? el(
              'span',
              { class: 'oc-profile-hero-item oc-card-organization-item' },
              el(
                'a',
                {
                  class: 'oc-profile-hero-place-link oc-card-organization',
                  href: organization.href,
                  title: organization.name,
                },
                [
                  organizationMark(organization.name, 14),
                  el('span', { class: 'oc-profile-hero-place-name' }, organization.name),
                ],
              ),
            )
          : null,
      ]),
    ]),
    el('div', { class: 'oc-card-rank' }, [
      rankEmblem(rating?.rank ?? null, EMBLEM_SIZES.compact, { trim: true, rating: rating?.value }),
      rating && peak
        ? el('div', { class: 'oc-card-rank-text' }, [
            el('div', { class: 'oc-card-rank-figure' }, [
              el('span', { class: 'oc-rank-hero-rating' }, String(rating.value)),
              values.hasContests ? changeBox() : null,
            ]),
            el('div', { class: 'oc-card-rank-title' }, rankTitle(rating)),
            el('div', { class: 'oc-card-rank-note' }, [
              atPeak(values) ? 'At peak' : `Peak ${String(peak.value)}`,
              ' · ',
              nextRankText(rating),
            ]),
          ])
        : el('div', { class: 'oc-card-rank-text' }, [
            el('div', { class: 'oc-card-unrated' }, 'Unrated'),
            el('div', { class: 'oc-card-rank-note' }, NO_RATING),
          ]),
    ]),
    el('dl', { class: 'oc-card-numbers' }, [
      number('solved', 'Solved'),
      values.hasContests ? number('contests', 'Contests') : null,
      number('best-streak', 'Best streak', true),
    ]),
    actionsSlot(),
  ]);
}

/* Player */

/** The way from the rank's first rating to the next rank; full at the top rank, empty without a rating. */
function progressBar({ rating }: HeroValues): HTMLElement {
  const next = rating && nextRank(rating.value);
  const percent = !rating ? 0 : next ? Math.max(3, Math.round(rankProgress(rating))) : 100;
  return el('div', { class: 'oc-card-progress' }, [
    el(
      'div',
      { class: 'oc-card-progress-bar' },
      percent
        ? el('i', { class: 'oc-card-progress-fill', style: { '--oc-card-progress': `${String(percent)}%` } })
        : null,
    ),
    el('div', { class: 'oc-card-progress-text' }, [
      el('span', null, rating ? nextRankText(rating) : FIRST_CONTEST),
      rating && next
        ? el('span', null, [
            `${String(rating.rank.min)} `,
            el('span', { class: 'oc-rank-hero-number' }, `${String(percent)}%`),
            ` ${String(next.rank.min)}`,
          ])
        : null,
    ]),
  ]);
}

function player(values: HeroValues): HTMLElement {
  const { rating, peak, organization, place, memberSince } = values;
  const stat = (fact: LateFact, label: string, short = false): HTMLElement =>
    el('div', { class: 'oc-card-stat', 'data-oc-fact': fact }, [
      el('dt', { class: 'oc-card-stat-label' }, label),
      el('dd', { class: 'oc-card-stat-value' }, [
        factIcon(fact),
        lateText(short ? `${fact}-short` : fact, 'oc-card-stat-text'),
      ]),
    ]);
  const row = (mark: Child, title: Child, note: Children): HTMLElement =>
    el('div', { class: 'oc-card-row' }, [
      mark,
      el('div', { class: 'oc-card-row-text' }, [title, note ? el('span', { class: 'oc-card-row-note' }, note) : null]),
    ]);
  const rowTitle = (text: string, href?: string): HTMLElement =>
    el(href ? 'a' : 'span', { class: 'oc-card-row-title', title: href ? text : null, href }, text);
  return el('div', { class: 'oc-profile-card' }, [
    el(
      'div',
      { class: 'oc-card-medal' },
      rankEmblem(rating?.rank ?? null, EMBLEM_SIZES.player, { trim: true, rating: rating?.value }),
    ),
    el('div', { class: 'oc-card-main' }, [
      el('div', { class: 'oc-card-title' }, rating ? rankTitle(rating) : 'Unrated'),
      rating
        ? el('div', { class: 'oc-card-figure' }, [
            el('span', { class: 'oc-rank-hero-rating' }, String(rating.value)),
            values.hasContests ? changeBox() : null,
          ])
        : el('div', { class: 'oc-rank-hero-none' }, NO_RATING),
      el('div', { class: 'oc-card-name' }, [
        picture(values.photo, 'oc-card-picture'),
        el('div', { class: 'oc-card-name-text' }, [heroName(values), realName(values)]),
      ]),
      progressBar(values),
    ]),
    el('div', { class: 'oc-card-side' }, [
      actionsSlot(),
      el('dl', { class: 'oc-card-stats' }, [
        stat('solved', 'Solved'),
        stat('best-streak', 'Best streak', true),
        values.hasContests ? stat('contests', 'Contests') : null,
      ]),
      peak
        ? el('div', { class: 'oc-card-row', 'data-oc-rank': rankColorName(peak.rank) }, [
            rankEmblem(peak.rank, 36, { rating: peak.value }),
            el('div', { class: 'oc-card-row-text' }, [
              el('div', { class: 'oc-card-peak-label' }, atPeak(values) ? 'At peak' : 'Peak'),
              el('div', { class: 'oc-card-peak-value' }, [
                el('span', { class: 'oc-rank-hero-number' }, String(peak.value)),
                shortRankTitle(peak),
              ]),
            ]),
          ])
        : null,
      organization
        ? row(organizationMark(organization.name, 24), rowTitle(organization.name, organization.href), [
            place ? placeText(place, 'oc-card-place') : null,
            place && memberSince ? ' · ' : null,
            memberSince ? `since ${memberSince.text}` : null,
          ])
        : memberSince
          ? row(
              el('span', { class: 'oc-card-row-icon' }, lineIcon(CALENDAR_ICON, 18)),
              rowTitle(`Member since ${memberSince.text}`),
              place ? placeText(place, 'oc-card-place') : null,
            )
          : null,
    ]),
  ]);
}

/* Quiet */

function quiet(values: HeroValues): HTMLElement {
  const { rating, peak, organization, place, memberSince, friends, isOwn, contribution } = values;
  const note = (text: Children): HTMLElement => el('span', { class: 'oc-card-cell-note' }, text);
  const cell = (label: Children, value: Children, attributes: Record<string, string> = {}): HTMLElement =>
    el('div', { ...attributes, class: `oc-card-cell ${attributes.class ?? ''}`.trim() }, [
      el('dt', { class: 'oc-card-cell-label' }, label),
      el('dd', { class: 'oc-card-cell-value' }, value),
    ]);
  const late = (fact: LateFact, label: string, noted = false): HTMLElement =>
    cell(label, [lateText(fact, 'oc-card-cell-text'), noted ? lateNote(fact, 'oc-card-cell-note') : null], {
      'data-oc-fact': fact,
    });
  const next = rating && nextRank(rating.value);
  const friendOf =
    friends === null ? null : cell('Friend of', friends.toLocaleString('en-US'), { title: FRIEND_OF_TITLE });
  const myFriends = isOwn
    ? cell([myFriendsLink(), myFriendsArrow()], lateText('my-friends', 'oc-card-cell-text'), {
        class: 'oc-my-friends',
      })
    : null;
  const cells = [
    cell(
      'Rating',
      [
        rankEmblem(rating?.rank ?? null, EMBLEM_SIZES.quiet, { trim: true, rating: rating?.value }),
        rating ? el('span', { class: 'oc-rank-hero-rating' }, String(rating.value)) : null,
        el('span', { class: 'oc-card-cell-rank' }, rating ? rankTitle(rating) : 'Unrated'),
      ],
      { class: 'oc-card-cell-rating' },
    ),
    rating && peak ? cell('Peak', atPeak(values) ? 'At peak' : [String(peak.value), note(shortRankTitle(peak))]) : null,
    rating
      ? cell('Next rank', next ? [next.points.toLocaleString('en-US'), note(`to ${next.rank.title}`)] : 'Top rank')
      : null,
    values.hasContests ? cell('Last contest', changeBox()) : null,
    values.hasContests ? late('contests', 'Contests') : null,
    organization
      ? cell(
          'Organization',
          el('a', { class: 'oc-profile-hero-place-link oc-card-cell-organization', href: organization.href }, [
            organizationMark(organization.name, 16),
            el('span', null, organization.name),
          ]),
          { class: 'oc-card-cell-wide' },
        )
      : null,
    place ? cell('Location', placeText(place, 'oc-card-place'), { class: 'oc-card-cell-place' }) : null,
    memberSince ? cell('Member since', memberSince.text, { title: memberSince.exact }) : null,
    friendOf && myFriends ? el('div', { class: 'oc-card-cell-pair' }, [friendOf, myFriends]) : (friendOf ?? myFriends),
    late('solved', 'Solved', true),
    late('best-streak', 'Best streak', true),
    contribution ? cell('Contribution', contributionValue(contribution)) : null,
  ].filter((node) => node !== null);
  const columns = cells.length + (organization ? 1 : 0);
  return el('div', { class: 'oc-profile-card' }, [
    el('div', { class: 'oc-profile-card-head' }, [
      picture(values.photo, 'oc-card-picture'),
      el('div', { class: 'oc-profile-card-who' }, [heroName(values), factLine([realName(values), presence(values)])]),
      actionsSlot(),
    ]),
    el('dl', { class: `oc-card-cells${columns % 5 === 1 ? ' oc-card-cells-six' : ''}` }, cells),
    rankLadder(rating, peak),
  ]);
}

/** Every card, in the order of the picker. */
export const CARD_TABLE: readonly CardVariant[] = [
  {
    id: 'standard',
    label: CARD_VARIANT_LABELS.standard,
    build: standard,
    thumb: [
      ['part', 6, 6, 34, 5],
      ['rank', 6, 18, 9, 16],
      ['rank', 18, 21, 20, 10],
      ['part', 6, 40, 32, 3],
      ['part', 42, 18, 28, 10],
      ['part', 42, 31, 13, 8],
      ['part', 57, 31, 13, 8],
      ['part', 42, 42, 13, 8],
      ['part', 57, 42, 13, 8],
      ['picture', 74, 6, 16, 44],
    ],
  },
  {
    id: 'compact',
    label: CARD_VARIANT_LABELS.compact,
    build: compact,
    thumb: [
      ['picture', 6, 21, 14, 14],
      ['part', 24, 22, 22, 5],
      ['part', 24, 30, 16, 3],
      ['rank', 52, 22, 14, 12],
      ['part', 72, 23, 7, 10],
      ['part', 82, 23, 7, 10],
    ],
  },
  {
    id: 'player',
    label: 'Player',
    build: player,
    thumb: [
      ['rank', 8, 14, 22, 28],
      ['part', 38, 12, 20, 4],
      ['rank', 38, 20, 26, 9],
      ['part', 38, 38, 28, 4],
      ['part', 72, 10, 5, 12],
      ['part', 79, 10, 5, 12],
      ['part', 86, 10, 5, 12],
      ['part', 72, 26, 19, 8],
      ['part', 72, 38, 19, 8],
    ],
  },
  {
    id: 'quiet',
    label: CARD_VARIANT_LABELS.quiet,
    build: quiet,
    thumb: [
      ['picture', 6, 6, 9, 9],
      ['part', 18, 8, 26, 5],
      ['part', 6, 21, 84, 1],
      ['rank', 6, 25, 12, 5],
      ['part', 24, 25, 10, 5],
      ['part', 42, 25, 10, 5],
      ['part', 60, 25, 10, 5],
      ['part', 6, 34, 84, 1],
      ['part', 6, 38, 22, 5],
      ['part', 42, 38, 10, 5],
      ['part', 60, 38, 10, 5],
      ['part', 6, 47, 84, 1],
    ],
  },
];
