import { el } from '@/core/dom/create-element';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { drawPicture } from '@/platforms/codeforces/pictures/draw-picture';
import { pagePictureOffer } from '@/platforms/codeforces/pictures/pack-control';
import { COUNTRY_CODES } from '@/platforms/codeforces/ratings/countries';
import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';
import type { LocationOption } from '@/platforms/codeforces/ratings/location-options';
import type { OrganizationEntry } from '@/platforms/codeforces/ratings/organizations';
import { placePicture, type PlacePictureChoice, placePictureFile } from '@/platforms/codeforces/ratings/place-pictures';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import { countryFlag, formatCount, formatPeople } from './picker-rows';
import { countryPath, organizationPath } from './place-scope';
import { PIN_ICON } from './place-tabs';

export function ordinal(rank: number): string {
  const tens = rank % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][rank % 10] ?? 'th');
  return `${formatCount(rank)}${suffix}`;
}

/** A count covers everyone; a list of active people is shorter, so the count says it on a pointer. */
export const COUNT_BASIS = 'Everyone on Codeforces, active or not';

export const fact = (content: Node | string | (Node | string | null)[], title: string | null = null): HTMLElement =>
  el('span', { class: 'oc-place-head__fact', title }, content);

function head(
  kind: string,
  mark: Node | null,
  name: Node,
  facts: HTMLElement,
  picture: PlacePictureChoice | null = null,
): HTMLElement {
  const parts = [mark, el('div', { class: 'oc-place-head__text' }, [name, facts])];
  const attributes = { [`data-oc-ratings-${kind}-head`]: '' };
  if (!picture) return el('header', { class: 'oc oc-place-head', ...attributes }, parts);
  const main = el('div', { class: 'oc-place-head__main' }, parts);
  const photo = headPicture(picture);
  // The text stands on a wide photo, so it comes after it: a z-index would put the list of countries under the map.
  return picture.isSide
    ? el('header', { class: 'oc oc-place-head oc-place-head--side', ...attributes }, [main, photo])
    : el('header', { class: 'oc oc-place-head oc-place-head--wide', ...attributes }, [photo, main]);
}

/**
 * The photo of a head, which opens its credit. The kit draws it as a background where it has room. Chrome never loads
 * the background of an element that is not drawn, but loads every `img` of the extension at once, also a hidden lazy
 * one.
 */
export function headPicture({ key, landmark }: PlacePictureChoice, offers = true): HTMLElement {
  const image = el('span', { class: 'oc-place-picture__photo' });
  const button = el(
    'button',
    {
      type: 'button',
      class: 'oc-place-picture',
      disabled: true,
      onclick: () => {
        emitPageEvent('oc-open-picture-credits', key);
      },
    },
    image,
  );
  drawPicture(image, 'places', placePictureFile(key), (address) => {
    // A policy of the page may forbid a stored picture as a background, never as an image of the extension.
    if (import.meta.env.OC_PICTURES_APART && address.startsWith('data:'))
      image.append(el('img', { class: 'oc-place-picture__stored', src: address, alt: '', decoding: 'sync' }));
    else image.style.setProperty('--oc-place-photo', `url("${address}")`);
    button.disabled = false;
    button.title = landmark;
    button.setAttribute('aria-label', `Credit of the photo: ${landmark}`);
  });
  const picture = el('div', { class: 'oc-place-head__picture' }, button);
  if (import.meta.env.OC_PICTURES_APART && image.hasAttribute('data-oc-picture')) {
    // The colours of the flag stand there until the photo does.
    image.style.setProperty('--oc-place-flag', `url("${extensionUrl(`/flags/${key.slice(0, 2).toUpperCase()}.svg`)}")`);
    if (offers) picture.append(pagePictureOffer(landmark));
  }
  return picture;
}

/** After the name of a city without a photo. */
const placeMark = (): HTMLElement =>
  el('span', { class: 'oc-place-head__pin', 'aria-hidden': 'true' }, lineIcon(PIN_ICON));

const factsLine = (facts: (HTMLElement | null)[]): HTMLElement => el('div', { class: 'oc-place-head__facts' }, facts);

/** The place of a country among all of them, "1st of 252 countries"; null when the list or the country is not known. */
export function countryRank(countries: readonly LocationOption[], country: string): string | null {
  const people = countries.find(({ value }) => value === country)?.count;
  if (people === undefined || countries.length < 2) return null;
  const rank = countries.filter(({ count }) => count > people).length + 1;
  return `${ordinal(rank)} of ${formatCount(countries.length)} countries`;
}

/** The head of a country. `name` is the control that opens the list of countries, drawn as the title. */
export function countryHead(country: LocationOption, countries: readonly LocationOption[], name: Node): HTMLElement {
  const rank = countryRank(countries, country.value);
  return head(
    'country',
    countryFlag(country.value, 'head'),
    name,
    factsLine([fact(formatPeople(country.count), COUNT_BASIS), rank ? fact(rank) : null]),
    placePicture(country.value, null),
  );
}

/** The head of a city, with the flag of its country and the way back to it. */
export function cityHead(city: { readonly name: string; readonly count: number | null }, country: string): HTMLElement {
  const picture = placePicture(country, city.name);
  return head(
    'city',
    countryFlag(country, 'head'),
    el('h2', {}, el('span', { class: 'oc-place-head__title' }, [city.name, picture ? null : placeMark()])),
    factsLine([
      fact(el('a', { href: countryPath(country) }, country)),
      city.count === null ? null : fact(formatPeople(city.count), COUNT_BASIS),
    ]),
    picture,
  );
}

const QUOTES = '"\u201c\u201d\u201e\u00ab\u00bb';
const OPENING_QUOTES = new RegExp(`^[\\s${QUOTES}'\u2018\u2019\`]+`, 'u');
const CLOSING_QUOTES = new RegExp(`[\\s${QUOTES}]+$`, 'u');
const CLOSING_APOSTROPHES = new RegExp(`[\\s${QUOTES}'\u2018\u2019\`]+$`, 'u');

/** A spelling without the quote marks and spaces around it. A name may end in an apostrophe, as "Universita'" does. */
export function spellingText(name: string): string {
  const start = name.replace(OPENING_QUOTES, '');
  return start.replace(start === name.trimStart() ? CLOSING_QUOTES : CLOSING_APOSTROPHES, '') || name;
}

/** Spellings that read the same, together, the one with most people first. */
export function spellingsByText(spellings: readonly LocationOption[]): LocationOption[][] {
  const groups = Map.groupBy(spellings, ({ name }) => spellingText(name));
  return [...groups.values()].map((same) => same.toSorted((a, b) => b.count - a.count));
}

interface SpellingFacts {
  /** The people of the organization over all its spellings. */
  readonly people: number;
  readonly others: readonly LocationOption[];
  /** The spelling most people use, when it is not the open one. */
  readonly largest: LocationOption | null;
}

/** What the page of one spelling says about the other spellings of its organization. */
export function spellingFacts(entry: OrganizationEntry | null, value: string): SpellingFacts | null {
  const open = entry?.variants.find((variant) => variant.value === value);
  if (!entry || !open || entry.variants.length < 2) return null;
  const [first] = entry.variants;
  return {
    people: entry.count,
    others: entry.variants.filter((variant) => variant !== open),
    largest: first && first.count > open.count ? first : null,
  };
}

/** Over the list of a rare spelling: where most people of the organization are. */
export function largestSpellingNotice(largest: LocationOption): HTMLElement {
  const text = `Most people of this organization are listed as ${spellingText(largest.name)} (${formatPeople(largest.count)})`;
  return el('p', { class: 'oc-place-notice', 'data-oc-largest-spelling': '' }, [
    el('span', { class: 'oc-place-notice__text', title: text }, text),
    el('a', { class: 'oc-place-notice__link', href: organizationPath(largest.value) }, 'Open that list'),
  ]);
}

/** The name of a country by its code, as Codeforces writes it. */
export function countryName(code: string): string | null {
  return Object.entries(COUNTRY_CODES).find(([, known]) => known === code)?.[0] ?? null;
}
