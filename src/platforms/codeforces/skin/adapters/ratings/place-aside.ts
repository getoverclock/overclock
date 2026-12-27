import { type Children, el } from '@/core/dom/create-element';
import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import { onPageEvent } from '@/platforms/codeforces/page-events';
import { rankAt } from '@/platforms/codeforces/rating-graph/model';
import { countryCode } from '@/platforms/codeforces/ratings/countries';
import type { Institution } from '@/platforms/codeforces/ratings/institution-data';
import { groupOfInstitution } from '@/platforms/codeforces/ratings/organization-cards';
import type { OrganizationEntry, OrganizationGroupEntry } from '@/platforms/codeforces/ratings/organizations';
import { isSchool } from '@/platforms/codeforces/ratings/schools';
import { currentHandle } from '@/platforms/codeforces/session';
import type { SkinAdapter } from '@/platforms/codeforces/skin/adapters/adapter';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import { citiesOf, type CityPeople } from './cities';
import { findMyRow, listPagePath, MAX_READS, MAX_SEARCH_PAGES, type SearchEnd } from './find-my-row';
import { nearby, type NearbyOrigin, type OrganizationRow, organizationRow, originOf, originOfCity } from './nearby';
import { clearPageSearch } from './page-search';
import { formatCount } from './picker-rows';
import { friendsOnPage, type ListFacts, type PlaceBoxName, placeBoxOrder, yourPlace } from './place-boxes';
import { countryName, ordinal } from './place-head';
import {
  cityListPath,
  cityMapHost,
  countryBandHost,
  goToBandRow,
  hasCountryBand,
  showInCountryBand,
  tellPlaceMapFacts,
} from './place-map-hosts';
import { isOwnPlace, savedOwnPlaces, savedPlace, savePlace } from './place-memory';
import { organizationPath, type PlaceScope, placeScope } from './place-scope';
import { placeTile } from './place-tile';
import { BAND_CLASS, listPage, listPeople, type ListPerson, rankBands, rankColorKey, rankTotals } from './rank-bands';

const CHEVRON = ['m6 9 6 6 6-6'];
const FRIEND_ROWS = 8;
const ORGANIZATION_ROWS = 5;
const CITY_ROWS = 8;

/** The rows a box shows closed, and how many it has in all. This is what the next visit draws first. */
interface OrganizationBox {
  readonly title: string;
  readonly rows: readonly OrganizationRow[];
  readonly total: number;
}
interface CitiesBox {
  readonly cities: readonly CityPeople[];
  readonly total: number;
}

interface SavedBoxes {
  readonly map?: NearbyOrigin;
  readonly nearby?: OrganizationBox;
  readonly family?: OrganizationBox;
  readonly cities?: CitiesBox;
}

interface PlaceAside {
  readonly root: HTMLElement;
  readonly scope: PlaceScope;
  readonly order: readonly PlaceBoxName[];
  readonly frame: HTMLElement;
  readonly stop: AbortController;
  /** Set once the page has its first boxes: a box that comes later goes under them, so no drawn box moves. */
  settled: boolean;
}

let aside: PlaceAside | null = null;
/** The boxes whose "Show all" is open. */
const openBoxes = new Set<PlaceBoxName>();

function goTo(target: HTMLElement): void {
  if (aside) clearPageSearch(aside.frame);
  target.tabIndex = -1;
  target.scrollIntoView({ block: target.classList.contains(BAND_CLASS) ? 'start' : 'center' });
  target.focus({ preventScroll: true });
}

/** A handle in the colour of its rank, as text: its row in the list has the link. */
export function rankedHandle({ handle, rating }: Pick<ListPerson, 'handle' | 'rating'>): HTMLElement {
  const rank = rankAt(rating);
  const [first = '', ...rest] = handle;
  return el(
    'span',
    { class: 'oc-place-handle', 'data-oc-rank-band': rankColorKey(rank) },
    rank.id === 'legendary-grandmaster'
      ? [el('span', { class: 'oc-place-handle__first' }, first), rest.join('')]
      : handle,
  );
}

/** `lastPlace` is the largest number in the first column of the box. */
function box(name: PlaceBoxName, title: string, note: string | null, body: Children, lastPlace = 0): HTMLElement {
  const style = { '--oc-place-chars': String(formatCount(lastPlace).length) };
  return el('section', { class: 'oc-place-box', 'data-oc-place-box': name, style }, [
    el('div', { class: 'oc-place-box__head' }, [el('h3', {}, title), note === null ? null : el('span', {}, note)]),
    el('div', { class: 'oc-place-box__body' }, body),
  ]);
}

/** Puts a box in its place in the order, or under every box when the page is already in view. */
function place(name: PlaceBoxName, drawn: HTMLElement | null): void {
  if (!aside) return;
  const { root, order, settled } = aside;
  const old = root.querySelector(`:scope > [data-oc-place-box='${name}']`);
  if (old && drawn) old.replaceWith(drawn);
  else if (!drawn) old?.remove();
  else if (settled) root.append(drawn);
  else {
    const after = order.slice(order.indexOf(name) + 1);
    root.insertBefore(
      drawn,
      after.map((next) => root.querySelector(`:scope > [data-oc-place-box='${next}']`)).find(Boolean) ?? null,
    );
  }
}

/** "Show all 59", which opens the rest of a box in place. */
function showAllButton(name: PlaceBoxName, total: number, redraw: () => void): HTMLElement {
  const open = openBoxes.has(name);
  const button = el(
    'button',
    {
      type: 'button',
      class: 'oc-place-box__more',
      'data-oc-works-alone': 'more-of-place',
      'aria-expanded': String(open),
    },
    [open ? 'Show fewer' : `Show all ${formatCount(total)}`, lineIcon(CHEVRON, 14)],
  );
  button.addEventListener('click', () => {
    if (!openBoxes.delete(name)) openBoxes.add(name);
    redraw();
    document.querySelector<HTMLElement>(`[data-oc-place-box='${name}'] .oc-place-box__more`)?.focus({
      preventScroll: name === 'cities' || openBoxes.has(name),
    });
  });
  return button;
}

function organizationLink({ id, name, logo, people, note }: OrganizationRow): HTMLElement {
  return el(
    'a',
    { class: 'oc-place-row', href: organizationPath(id), 'data-oc-two-lines': note === undefined ? null : true },
    [
      placeTile(logo),
      el('span', { class: 'oc-place-row__name', title: name }, [
        el('b', {}, name),
        note === undefined ? null : el('small', {}, note),
      ]),
      el('span', { class: 'oc-place-row__count' }, formatCount(people)),
    ],
  );
}

function personButton(person: ListPerson): HTMLElement {
  return el(
    'button',
    {
      type: 'button',
      class: 'oc-place-row',
      title: `Go to the row of ${person.handle}`,
      'data-oc-works-alone': 'go-to-person',
      onclick: () => {
        goTo(person.row);
      },
    },
    [
      el('span', { class: 'oc-place-row__place' }, person.place === null ? '' : formatCount(person.place)),
      el('span', { class: 'oc-place-row__name' }, rankedHandle(person)),
      el('span', { class: 'oc-place-row__count' }, String(person.rating)),
    ],
  );
}

function drawFriends(people: readonly ListPerson[]): void {
  if (!aside) return;
  const friends = friendsOnPage(people, (handle) => friendStore.isFriend(handle), currentHandle());
  if (friends.length === 0) {
    place('friends', null);
    return;
  }
  const shown = openBoxes.has('friends') ? friends : friends.slice(0, FRIEND_ROWS);
  place(
    'friends',
    box(
      'friends',
      aside.scope.kind === 'world' ? 'Friends on this page' : 'Friends here',
      formatCount(friends.length),
      [
        ...shown.map(personButton),
        friends.length > FRIEND_ROWS
          ? showAllButton('friends', friends.length, () => {
              drawFriends(people);
            })
          : null,
      ],
      Math.max(0, ...shown.map((person) => person.place ?? 0)),
    ),
  );
}

function drawRanks(people: readonly ListPerson[], pages: number): void {
  if (!aside) return;
  const { frame } = aside;
  const parts = rankBands(people);
  const bands = rankTotals(parts);
  if (bands.length === 0) return;
  const colors = new Set(bands.map(({ rank }) => rankColorKey(rank)));
  const bar = el(
    'div',
    { class: 'oc-place-ranks', 'aria-hidden': 'true' },
    bands.map((band) =>
      el('i', { 'data-oc-rank-band': rankColorKey(band.rank), style: { '--oc-share': String(band.people) } }),
    ),
  );
  place(
    'ranks',
    box('ranks', pages > 1 ? 'On this page' : 'Ranks', null, [
      colors.size > 1 ? bar : null,
      ...bands.map((band) =>
        el(
          'button',
          {
            type: 'button',
            class: 'oc-place-row oc-place-row--rank',
            'data-oc-rank-band': rankColorKey(band.rank),
            'data-oc-works-alone': 'go-to-rank',
            onclick: () => {
              const at = parts.findIndex(({ rank }) => rank === band.rank);
              const title = frame.querySelectorAll<HTMLElement>(`.${BAND_CLASS}`)[at];
              if (title) goTo(title);
            },
          },
          [
            el('span', { class: 'oc-place-row__dot' }),
            el('span', { class: 'oc-place-row__name' }, band.rank.title),
            el('span', { class: 'oc-place-row__count' }, formatCount(band.people)),
          ],
        ),
      ),
    ]),
  );
}

function drawYou(people: readonly ListPerson[], list: ListFacts): void {
  if (!aside) return;
  const found = yourPlace(people, currentHandle(), list);
  if (aside.scope.kind === 'friends' && found.state !== 'here') return;
  if (found.state === 'elsewhere') {
    drawElsewhere(people, list);
    return;
  }
  const big =
    found.state === 'here'
      ? [
          el('span', { class: 'oc-place-you__place' }, ordinal(found.person.place)),
          found.of === null
            ? null
            : el(
                'span',
                { class: 'oc-place-you__of' },
                `of ${formatCount(found.of)}${found.ofActive ? ' active' : ''}`,
              ),
        ]
      : [el('span', { class: 'oc-place-you__of' }, found.state === 'unranked' ? 'Not ranked' : 'Not in this list')];
  const line =
    found.state === 'missing'
      ? found.why
      : found.state === 'unranked'
        ? 'No rated contest in 6 months'
        : found.next
          ? [
              `${formatCount(found.next.points)} ${found.next.points === 1 ? 'point' : 'points'} to `,
              rankedHandle(found.next.person),
              `, ${ordinal(found.next.person.place)}`,
            ]
          : found.person.place === 1
            ? 'Nobody here has a higher rating'
            : null;
  const action =
    found.state !== 'missing'
      ? el(
          'button',
          {
            type: 'button',
            class: 'oc-button',
            'data-oc-works-alone': 'go-to-my-row',
            onclick: () => {
              goTo(found.person.row);
            },
          },
          'Go to my row',
        )
      : null;
  placeYou(big, line, action);
}

function placeYou(big: Children, line: Children, action: HTMLElement | null): void {
  place(
    'you',
    el('section', { class: 'oc-place-you', 'data-oc-place-box': 'you' }, [
      el('div', { class: 'oc-place-you__top' }, [
        el('div', {}, [el('h3', {}, 'Your place'), el('p', { class: 'oc-place-you__line' }, big)]),
        action,
      ]),
      line === null ? null : el('p', { class: 'oc-place-you__next', role: 'status' }, line),
    ]),
  );
}

const OWN_ROW_HASH = '#oc-my-row';
const today = (): string => new Date().toDateString();

/**
 * The box of a user whose row is on another page. Which page takes requests, so it is a button. A list too long for a
 * search has no box.
 */
function drawElsewhere(people: readonly ListPerson[], list: ListFacts, said: string | null = null): void {
  if (!aside) return;
  const { scope, stop } = aside;
  const handle = currentHandle();
  const { mine } = savedPlace(scope);
  if (mine?.handle === handle.toLowerCase() && mine.day === today() && mine.page !== list.page) {
    const href = listPagePath(location.pathname, mine.page) + OWN_ROW_HASH;
    placeYou(
      mine.place === null
        ? el('span', { class: 'oc-place-you__of' }, 'Not ranked')
        : el('span', { class: 'oc-place-you__place' }, ordinal(mine.place)),
      `On page ${formatCount(mine.page)} of ${formatCount(list.pages)}`,
      el('a', { class: 'oc-button', href }, 'Go to my row'),
    );
    return;
  }
  if (list.pages > MAX_SEARCH_PAGES) return;
  const where = `This is page ${formatCount(list.page)} of ${formatCount(list.pages)}`;
  const other = el('span', { class: 'oc-place-you__of' }, 'On another page');
  const search = async (): Promise<void> => {
    const cancel = new AbortController();
    const signal = AbortSignal.any([cancel.signal, stop.signal]);
    const looking = (count: number): void => {
      const line = `Reading page ${String(count)} of at most ${String(MAX_READS)}, 3 seconds apart`;
      const button = el('button', { type: 'button', class: 'oc-button' }, 'Cancel');
      button.addEventListener('click', () => {
        cancel.abort();
        drawElsewhere(people, list);
        focusAction();
      });
      placeYou(el('span', { class: 'oc-place-you__of' }, 'Looking for you'), line, button);
      focusAction();
    };
    looking(1);
    const end = await findMyRow(handle, { ...list, people }, signal, looking).catch(() => null);
    if (signal.aborted || !aside) return;
    if (end?.state === 'found') {
      const { place: at, page } = end;
      savePlace(scope, { mine: { handle: handle.toLowerCase(), place: at, page, day: today() } });
    }
    drawElsewhere(people, list, searchEndWords(end));
    focusAction();
  };
  placeYou(
    other,
    said ?? where,
    el('button', { type: 'button', class: 'oc-button', onclick: () => void search() }, 'Find my row'),
  );
}

/** The box is drawn anew at each step, and the focus stays on its button. */
function focusAction(): void {
  aside?.root.querySelector<HTMLElement>('.oc-place-you .oc-button')?.focus({ preventScroll: true });
}

function searchEndWords(end: SearchEnd | null): string | null {
  if (!end) return 'Codeforces did not answer. Try again later.';
  if (end.state === 'busy') return 'Overclock reads other pages now. Try again in a minute.';
  if (end.state !== 'missing') return null;
  return end.isWhole ? 'You are not in this list' : `Not found on the ${String(MAX_READS)} pages it read`;
}

const latestOrganizations: { nearby?: OrganizationBox; family?: OrganizationBox } = {};
let latestCities: CitiesBox | null = null;
const openCities = new Set<string>();

function drawOrganizations(name: 'nearby' | 'family', drawn: OrganizationBox): void {
  const { title, rows, total } = drawn;
  place(
    name,
    box(name, title, 'People', [
      ...(openBoxes.has(name) ? rows : rows.slice(0, ORGANIZATION_ROWS)).map(organizationLink),
      total > ORGANIZATION_ROWS
        ? showAllButton(name, total, () => {
            drawOrganizations(name, latestOrganizations[name] ?? drawn);
          })
        : null,
    ]),
  );
}

/** Draws all rows of a list of organizations and stores the first ones, which the next visit draws at once. */
function fillOrganizations(
  scope: PlaceScope,
  name: 'nearby' | 'family',
  title: string,
  rows: readonly OrganizationRow[],
): void {
  if (rows.length === 0) return;
  const filled = { title, rows, total: rows.length };
  latestOrganizations[name] = filled;
  drawOrganizations(name, filled);
  savePlace(scope, { boxes: { [name]: { ...filled, rows: rows.slice(0, ORGANIZATION_ROWS) } } });
}

/** `most` is the people of the largest city, for the bar of a row in the band. */
function cityRows(country: string, city: CityPeople, at: number, most: number): HTMLElement[] {
  const open = openCities.has(city.name);
  const id = `oc-place-city-${String(at)}`;
  const row = el(
    'button',
    {
      type: 'button',
      class: 'oc-place-row',
      'aria-expanded': String(open),
      'aria-controls': id,
      'data-oc-city': city.name,
      'data-oc-works-alone': 'city-of-place',
      onclick: () => {
        if (!openCities.delete(city.name)) openCities.add(city.name);
        if (latestCities) drawCities(country, latestCities);
        document.querySelector<HTMLElement>(`[aria-controls='${id}']`)?.focus({ preventScroll: true });
      },
    },
    [
      el('span', { class: 'oc-place-row__place' }, formatCount(at + 1)),
      el('span', { class: 'oc-place-row__name' }, el('b', {}, city.name)),
      !hasCountryBand(country)
        ? null
        : el('span', {
            class: 'oc-place-row__share',
            style: { '--oc-part': `${((100 * city.people) / Math.max(1, most)).toFixed(1)}%` },
          }),
      el('span', { class: 'oc-place-row__count' }, formatCount(city.people)),
    ],
  );
  if (!open) return [row];
  const everyone = cityListPath(country, city.name);
  return [
    row,
    el('div', { class: 'oc-place-city', id }, [
      everyone === null
        ? null
        : el('a', { class: 'oc-place-row oc-place-row--all', href: everyone }, `Everyone in ${city.name}`),
      ...city.organizations.map(organizationLink),
    ]),
  ];
}

function drawCities(country: string, { cities, total }: CitiesBox): void {
  const shown = openBoxes.has('cities') ? cities : cities.slice(0, CITY_ROWS);
  const rows = [
    ...shown.flatMap((city, at) => cityRows(country, city, at, cities[0]?.people ?? 0)),
    total > CITY_ROWS
      ? showAllButton('cities', total, () => {
          drawCities(country, latestCities ?? { cities, total });
        })
      : null,
  ];
  const drawn = box('cities', 'Cities', 'In organizations', rows, shown.length);
  const note = drawn.querySelector<HTMLElement>('.oc-place-box__head > span');
  if (note)
    note.title =
      'People who list an organization in this city. Organizations with fewer than 10 people are not counted.';
  if (!showInCountryBand(country, drawn, openCities)) place('cities', drawn);
}

/** The card with the city, drawn once: the saved one stays when the page finds the same city. */
function drawCityMap(origin: NearbyOrigin): void {
  if (!aside) return;
  const { root, scope, stop } = aside;
  const country = countryName(origin.country);
  const city = `${origin.country}/${origin.city}`;
  if (!country || root.querySelector<HTMLElement>(`:scope > [data-oc-place-box='map']`)?.dataset.ocMapOf === city)
    return;
  const isOwn = isOwnPlace(scope, savedOwnPlaces(currentHandle()));
  const host = cityMapHost(origin, country, isOwn, stop.signal);
  host?.setAttribute('data-oc-place-box', 'map');
  host?.setAttribute('data-oc-map-of', city);
  place('map', host);
}

/**
 * The map of the country with its cities. It stands beside the people and not over them, so that a picture of the page
 * shows the place and its best people together.
 */
function drawCountryMap(country: string): void {
  if (!aside) return;
  const host = countryBandHost(country, aside.stop.signal);
  host?.setAttribute('data-oc-place-box', 'map');
  place('map', host);
}

/** The organizations of the page with their counts, when the picker has read them. */
export interface CountedOrganizations {
  readonly entries: readonly OrganizationEntry[];
  readonly groups: readonly OrganizationGroupEntry[];
  /** The institution of the chosen organization, null when the data does not know it or none is chosen. */
  readonly chosen: Institution | null;
}

/** Counts that came before the sidebar: a person who opens the picker while the page still loads is that early. */
let earlyCounts: CountedOrganizations | null = null;

/** Fills the boxes that need the organizations of the page, and stores what the next visit draws first. */
export function fillPlaceAside(counted: CountedOrganizations): void {
  if (!aside) {
    earlyCounts = counted;
    return;
  }
  const { entries, groups, chosen } = counted;
  const { scope } = aside;
  if (scope.kind === 'country') {
    const code = countryCode(scope.country);
    if (!code) return;
    const cities = citiesOf(entries, code);
    if (cities.length > 0) {
      latestCities = { cities, total: cities.length };
      drawCities(scope.country, latestCities);
      const first = cities.slice(0, CITY_ROWS).map((city) => ({ ...city, organizations: [] }));
      savePlace(scope, { boxes: { cities: { cities: first, total: cities.length } satisfies CitiesBox } });
    }
    tellPlaceMapFacts({ country: scope.country, code, origin: null, cities });
    return;
  }
  if (scope.kind !== 'city' && scope.kind !== 'organization') return;
  const origin =
    scope.kind === 'city'
      ? originOfCity(entries, countryCode(scope.country) ?? '', scope.city)
      : chosen && originOf(chosen);
  if (origin && !(chosen && isSchool(chosen))) {
    drawCityMap(origin);
    savePlace(scope, { boxes: { map: origin } });
    fillOrganizations(scope, 'nearby', 'Nearby', nearby(entries, origin, chosen));
    const country = countryName(origin.country);
    if (country)
      tellPlaceMapFacts({ country, code: origin.country, origin, cities: citiesOf(entries, origin.country) });
  }
  const own =
    chosen &&
    groupOfInstitution(
      chosen.id,
      groups.map(({ group }) => group),
    );
  const family = groups.find(({ group }) => group === own);
  const rows = family?.members
    .filter(({ institution }) => institution && institution !== chosen)
    .map((member) => organizationRow(member));
  if (family && rows) fillOrganizations(scope, 'family', family.group.name, rows);
  if (isGroupAsked) showGroupMembers();
}

/** Set by a press on the group in the head before the box of its members is there. */
let isGroupAsked = false;

/** Opens the box with the other members of the group of an organization, all of them, and brings it into view. */
export function showGroupMembers(): void {
  const { family } = latestOrganizations;
  isGroupAsked = !family;
  if (!family) return;
  openBoxes.add('family');
  drawOrganizations('family', family);
  const drawn = aside?.root.querySelector<HTMLElement>("[data-oc-place-box='family']");
  drawn?.scrollIntoView({ block: 'nearest' });
  drawn?.querySelector<HTMLElement>('.oc-place-row')?.focus({ preventScroll: true });
}

/** The facts of the list that only the filter form of the page has. */
let listFacts: Pick<ListFacts, 'activeOnly'> = { activeOnly: false };
export function tellListFacts(facts: typeof listFacts): void {
  listFacts = facts;
}

/**
 * The sidebar of the ratings: the user's place, friends, ranks and the places around, all from the rows of the page and
 * its own list of organizations.
 */
export const ratingsPlaceAside: SkinAdapter = {
  name: 'ratings-place-aside',
  selector: '#pageContent .datatable.ratingsDatatable',
  reason: 'The boxes count the rows of the page and link to them, which a stylesheet cannot do.',
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => url.pathname.startsWith('/ratings'),
  adapt(frame) {
    const sidebar = document.querySelector('#sidebar');
    const table = frame.querySelector('table');
    const scope = placeScope(location.pathname);
    if (!sidebar || !table || !scope || aside) return;
    const people = listPeople(table);
    const list: ListFacts = { ...listPage(document), ...listFacts };
    const isOwn = isOwnPlace(scope, savedOwnPlaces(currentHandle()));
    const root = el('div', { class: 'oc oc-places' });
    const stop = new AbortController();
    aside = { root, scope, order: placeBoxOrder(scope.kind, isOwn), frame, stop, settled: false };
    if (aside.order.includes('you')) drawYou(people, list);
    if (aside.order.includes('friends')) drawFriends(people);
    drawRanks(people, list.pages);
    const { map, nearby: near, family, cities } = (savedPlace(scope).boxes ?? {}) as SavedBoxes;
    if (map) drawCityMap(map);
    if (scope.kind === 'country') drawCountryMap(scope.country);
    // A list stored before both had one shape has no rows.
    if (near?.rows) drawOrganizations('nearby', near);
    if (family) drawOrganizations('family', family);
    if (cities && scope.kind === 'country') drawCities(scope.country, (latestCities = cities));
    if (earlyCounts) fillPlaceAside(earlyCounts);
    earlyCounts = null;
    sidebar.prepend(root);
    aside.settled = true;
    if (location.hash === OWN_ROW_HASH) {
      const own = people.find((person) => person.handle.toLowerCase() === currentHandle().toLowerCase());
      if (own) {
        // The rows get their last height when every style is there, so the row is kept in view until the person acts.
        const follow = new ResizeObserver(() => {
          goTo(own.row);
        });
        follow.observe(frame);
        const end = (): void => {
          follow.disconnect();
        };
        stop.signal.addEventListener('abort', end);
        for (const act of ['wheel', 'pointerdown', 'keydown', 'touchmove'])
          window.addEventListener(act, end, { once: true, passive: true, capture: true, signal: stop.signal });
      }
    }
    stop.signal.addEventListener(
      'abort',
      friendStore.subscribe(() => {
        if (aside?.order.includes('friends')) drawFriends(people);
      }),
    );
    stop.signal.addEventListener(
      'abort',
      onPageEvent('oc-ratings-open-city', (name) => {
        if (scope.kind !== 'country' || !latestCities) return;
        if (latestCities.cities.findIndex((city) => city.name === name) >= CITY_ROWS) openBoxes.add('cities');
        const isInBand = hasCountryBand(scope.country);
        // A click on the map chooses one city, as a filter does.
        if (isInBand) openCities.clear();
        openCities.add(name);
        drawCities(scope.country, latestCities);
        // Only a pointer can choose on the map, so the focus stays where it is.
        if (isInBand) {
          goToBandRow(name);
          return;
        }
        const row = [...root.querySelectorAll<HTMLElement>('[data-oc-city]')].find(
          (node) => node.dataset.ocCity === name,
        );
        row?.scrollIntoView({ block: 'nearest' });
        row?.focus({ preventScroll: true });
      }),
    );
  },
  revert() {
    aside?.stop.abort();
    aside?.root.remove();
    aside = null;
    openBoxes.clear();
    isGroupAsked = false;
    delete latestOrganizations.family;
    openCities.clear();
  },
};
