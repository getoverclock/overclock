import { el } from '@/core/dom/create-element';
import type { Institution, InstitutionGroup } from '@/platforms/codeforces/ratings/institution-data';
import type { LocationOption } from '@/platforms/codeforces/ratings/location-options';
import {
  type CardItem,
  groupOfInstitution,
  loadedOrganizationFacts,
  loadOrganizationFacts,
  type OrganizationCard,
  organizationCard,
  type OrganizationFacts,
} from '@/platforms/codeforces/ratings/organization-cards';
import {
  institutionOfName,
  type OrganizationEntry,
  type OrganizationGroupEntry,
} from '@/platforms/codeforces/ratings/organizations';
import { placePicture, type PlacePictureChoice } from '@/platforms/codeforces/ratings/place-pictures';
import { isSchool } from '@/platforms/codeforces/ratings/schools';

import { flagByCode, formatCount, formatPeople } from './picker-rows';
import { showGroupMembers } from './place-aside';
import {
  COUNT_BASIS,
  countryName,
  fact,
  headPicture,
  spellingFacts,
  spellingsByText,
  spellingText,
} from './place-head';
import { organizationPath } from './place-scope';
import { placeTile } from './place-tile';

/** What the files of the extension say about one organization. */
export interface OrganizationIdentity {
  readonly institution: Institution;
  readonly group: InstitutionGroup | null;
  readonly card: OrganizationCard;
}

function identityOf(name: string, { dataset, cards }: OrganizationFacts): OrganizationIdentity | null {
  const institution = institutionOfName(name, dataset);
  return (
    institution && {
      institution,
      group: isSchool(institution) ? null : groupOfInstitution(institution.id, dataset?.groups ?? []),
      card: organizationCard(institution.id, cards),
    }
  );
}

export interface OrganizationHead {
  readonly element: HTMLElement;
  /** Fills the card; null for an unknown name. `isPainted` leaves out what would make a drawn card higher. */
  readonly identify: (identity: OrganizationIdentity | null, isPainted: boolean) => void;
  /**
   * Says how many people of the merged organization the page covers, and links its other spellings. `groups` are the
   * ones with members on this page.
   */
  readonly complete: (entry: OrganizationEntry | null, groups: readonly OrganizationGroupEntry[]) => void;
}

/** On `<html>` until the files are read: the stylesheet draws neither the card nor what its height would move. */
const HELD_ATTRIBUTE = 'data-oc-organization-card-wait';
/** After this time without the files, the list shows under a card without its photo and its body. */
const LONGEST_HELD_MS = 1500;

/** The head of the page of `chosen`, drawn when its files are read. They can come later than the first rows. */
export function organizationTop(chosen: LocationOption, name: Node, signal: AbortSignal): OrganizationHead {
  const top = organizationHead(chosen, name, signal);
  const facts = loadedOrganizationFacts();
  if (facts) {
    top.identify(identityOf(chosen.name, facts), false);
    return top;
  }
  let isPainted = false;
  const root = document.documentElement;
  root.setAttribute(HELD_ATTRIBUTE, '');
  const show = (): void => {
    clearTimeout(longest);
    root.removeAttribute(HELD_ATTRIBUTE);
  };
  const longest = setTimeout(() => {
    isPainted = true;
    show();
  }, LONGEST_HELD_MS);
  signal.addEventListener('abort', show);
  void loadOrganizationFacts().then((read) => {
    if (signal.aborted) return;
    top.identify(identityOf(chosen.name, read), isPainted);
    show();
  });
  return top;
}

const years = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** "Champion 1978 and 2021", then "3 gold, 1 silver since 2018". A title since 2018 is one of the gold medals. */
export function worldFinals({ champion, medals }: Pick<OrganizationCard, 'champion' | 'medals'>): CardItem[] {
  const won = medals.flatMap((count, at) =>
    count > 0 ? [`${String(count)} ${['gold', 'silver', 'bronze'][at]}`] : [],
  );
  const since = won.length > 0 ? `${won.join(', ')} since 2018` : null;
  if (champion.length > 0) {
    const title = `Champion ${years.format(champion.map(String))}`;
    return [since ? [title, since] : [title]];
  }
  return since ? [[since]] : [];
}

function row(label: string, items: readonly CardItem[] | undefined): HTMLElement | null {
  if (!items || items.length === 0) return null;
  return el('div', { class: 'oc-org-card__row' }, [
    el('dt', {}, label),
    el(
      'dd',
      {},
      items.map(([name, known]) =>
        el('span', { class: 'oc-org-card__item' }, [el('b', {}, name), known === undefined ? null : ` ${known}`]),
      ),
    ),
  ]);
}

/** The line and the rows of a card; null when nothing is known, so no empty label stands there. */
function cardBody(card: OrganizationCard): HTMLElement | null {
  const rows = [
    row('ICPC World Finals', worldFinals(card)),
    row('Founded by', card.foundedBy),
    row('Studied here', card.studiedHere),
    row('Made here', card.madeHere),
  ].filter((drawn) => drawn !== null);
  if (card.line === undefined && rows.length === 0) return null;
  return el('div', { class: 'oc-org-card__body' }, [
    card.line === undefined ? null : el('p', { class: 'oc-org-card__line' }, card.line),
    rows.length > 0 ? el('dl', {}, rows) : null,
  ]);
}

/**
 * The photo of the city that the card names. Never the one of the country: a reader takes a photo for the place named
 * beside it, and Monument Valley is not in Mountain View.
 */
export function organizationPicture({ city, displayCity, country }: Institution): PlacePictureChoice | null {
  const countryOfCity = country === null ? null : countryName(country);
  const named = displayCity ?? city;
  return countryOfCity === null || named === null ? null : placePicture(countryOfCity, named);
}

/** Opens the box beside the list with the other members. */
function groupButton(group: InstitutionGroup): HTMLElement {
  const label = `${group.name}: show the other members`;
  return el(
    'button',
    {
      type: 'button',
      class: 'oc-org-card__group',
      title: label,
      'aria-label': label,
      'data-oc-works-alone': 'organization-group',
      onclick: showGroupMembers,
    },
    groupLabel(group),
  );
}
const groupLabel = ({ shortName }: InstitutionGroup): string => `${shortName} group`;

/**
 * The head of an organization page: a card with the photo of its place behind the name. Its files are read before the
 * list is parsed, so it has its height at the first paint, and `organizationTop` holds that paint for a late file. When
 * they come even later, only the logo and the facts of its first part are filled, which has room for them, and the list
 * under it never moves.
 */
export function organizationHead(chosen: LocationOption, name: Node, signal: AbortSignal): OrganizationHead {
  const mark = el('span', { class: 'oc-place-head__mark' }, placeTile(null));
  const count = fact(formatPeople(chosen.count), COUNT_BASIS);
  const about = el('div', { class: 'oc-org-card__facts' });
  const people = el('div', { class: 'oc-org-card__facts oc-org-card__facts--people' }, count);
  const top = el('div', { class: 'oc-org-card__top' }, [
    el('div', { class: 'oc-place-head__main' }, [
      mark,
      el('div', { class: 'oc-place-head__text' }, [
        name,
        el('div', { class: 'oc-place-head__facts' }, [about, people]),
      ]),
    ]),
  ]);
  const element = el(
    'header',
    { class: 'oc oc-place-head oc-org-card', 'data-oc-ratings-organization-head': '', 'data-oc-waiting': '' },
    top,
  );
  let group: InstitutionGroup | null = null;
  let groupControl: HTMLElement | null = null;
  return {
    element,
    identify: (identity, isPainted) => {
      if (!isPainted || !identity) element.removeAttribute('data-oc-waiting');
      if (!identity) return;
      const { institution, card } = identity;
      const school = isSchool(institution);
      mark.replaceChildren(placeTile(institution.logo));
      const country = institution.country ? countryName(institution.country) : null;
      const place = [institution.displayCity ?? institution.city, country].filter((part) => part !== null).join(', ');
      const what = [
        card.type === null ? null : cardFact(card.type),
        card.since === null ? null : cardFact(`Since ${String(card.since)}`),
        place ? fact([flagByCode(institution.country, 'small'), place]) : null,
      ];
      about.append(...what.filter((part) => part !== null));
      // The people of a school are minors: its card has no picture, no people and no number of them.
      if (school) count.remove();
      ({ group } = identity);
      if (group) about.append((groupControl = groupButton(group)));
      // On a phone the photo stands over the text, so a late one would move the list.
      const picture = school || isPainted ? null : organizationPicture(institution);
      if (picture) {
        const photo = headPicture(picture, false);
        top.classList.add(picture.isSide ? 'oc-place-head--side' : 'oc-place-head--wide');
        if (picture.isSide) top.append(photo);
        else top.prepend(photo);
      }
      const body = isPainted ? null : cardBody(card);
      if (body) {
        element.append(body);
        element.setAttribute('data-oc-full', '');
      }
    },
    complete: (entry, groups) => {
      // Too few people of the other members are on Codeforces, so no box lists them and nothing opens.
      if (group && !groups.some((listed) => listed.group === group))
        groupControl?.replaceWith(el('span', { class: 'oc-place-head__fact', title: group.name }, groupLabel(group)));
      const spellings = spellingFacts(entry, chosen.value);
      // A school has no count, and each spelling has one.
      if (!spellings || !count.isConnected) return;
      count.title = `This page lists the people who wrote "${chosen.name}". Codeforces filters by one exact name.`;
      element.setAttribute('data-oc-merged', '');
      people.append(spellingChips(spellings.others, spellings.people, element, signal));
    },
  };
}

/** A fact that only the card shows; the plain head of the switch leaves it out. */
const cardFact = (text: string): HTMLElement => el('span', { class: 'oc-place-head__fact oc-org-card__fact' }, text);

const CHIP_GAP = 4;

/** Links to the pages of the other spellings: as many as fit in the line, then a button that shows the rest. */
function spellingChips(
  others: readonly LocationOption[],
  people: number,
  head: HTMLElement,
  signal: AbortSignal,
): HTMLElement {
  const withOthers = `${formatCount(people)} with other names`;
  const label = el('span', { class: 'oc-loc-spellings-label' }, withOthers);
  const link = (other: LocationOption, isChip: boolean, name: string | null): HTMLElement =>
    el('a', { class: isChip ? 'oc-chip' : null, href: organizationPath(other.value), title: other.name }, [
      name === null ? null : el('span', { class: 'oc-loc-spelling' }, name),
      el('span', { class: 'oc-loc-spelling-count' }, formatCount(other.count)),
    ]);
  const chips = spellingsByText(others).map((same) => {
    const [most] = same;
    const only = same.length === 1;
    const links = same.map((other) => link(other, only, other === most ? spellingText(other.name) : null));
    return only && links[0] ? links[0] : el('span', { class: 'oc-chip oc-loc-spelling-twins' }, links);
  });
  const more = el('button', {
    type: 'button',
    class: 'oc-button oc-button--sm oc-button--ghost',
    'aria-expanded': 'false',
  });
  const line = el('div', { class: 'oc-loc-spellings' }, [label, ...chips, more]);

  const showAll = (): void => {
    for (const part of [label, ...chips]) part.hidden = false;
    more.textContent = 'Show fewer';
  };
  const fit = (): void => {
    if (head.hasAttribute('data-oc-open')) return;
    for (const part of [label, ...chips, more]) part.hidden = false;
    more.textContent = `+${chips.length}`;
    const room = line.clientWidth;
    const widths = chips.map((chip) => chip.offsetWidth + CHIP_GAP);
    const all = label.offsetWidth + widths.reduce((sum, width) => sum + width, 0);
    if (all <= room) {
      more.hidden = true;
      return;
    }
    let used = label.offsetWidth + CHIP_GAP + more.offsetWidth;
    let shown = 0;
    // A long spelling gives way to the next one that fits, so at least one stays in view.
    chips.forEach((chip, at) => {
      const width = widths[at] ?? 0;
      chip.hidden = used + width > room;
      if (chip.hidden) return;
      used += width;
      shown++;
    });
    label.hidden = shown === 0;
    more.textContent = shown === 0 ? withOthers : `+${chips.length - shown}`;
  };
  more.setAttribute('data-oc-works-alone', 'organization-names');
  more.title = 'Every name Codeforces lists this organization under';
  more.addEventListener(
    'click',
    () => {
      const open = head.toggleAttribute('data-oc-open');
      more.setAttribute('aria-expanded', String(open));
      if (open) showAll();
      else fit();
    },
    { signal },
  );
  const observer = new ResizeObserver(fit);
  observer.observe(head);
  signal.addEventListener('abort', () => {
    observer.disconnect();
  });
  return line;
}
