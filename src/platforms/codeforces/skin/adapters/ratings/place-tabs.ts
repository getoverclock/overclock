import { el } from '@/core/dom/create-element';
import { peekUserInfo } from '@/platforms/codeforces/api/queries';
import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import { loadInstitutions } from '@/platforms/codeforces/ratings/institution-data';
import { type LocationOption, parseLocationOption } from '@/platforms/codeforces/ratings/location-options';
import { normalizeOrganizationName } from '@/platforms/codeforces/ratings/organization-names';
import { institutionOfName, namesNoOrganization } from '@/platforms/codeforces/ratings/organizations';
import { currentHandle } from '@/platforms/codeforces/session';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import { countryFlag, formatCount } from './picker-rows';
import { isOwnPlace, type OwnPlaces, savedOwnPlaces, saveOwnPlaces } from './place-memory';
import { cityPath, countryPath, organizationPath, type PlaceScope, placeScope } from './place-scope';
import { placeTile } from './place-tile';

/** The mark of a city: in its tab, and after its name where no photo of it ships. */
export const PIN_ICON = [
  'M12 21c4.5-4.6 7-8.1 7-11a7 7 0 1 0-14 0c0 2.900 2.500 6.400 7 11z',
  'M12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
];

/** One tab of the ratings: the world, the friends, or a place. */
export interface PlaceTab {
  readonly kind: PlaceScope['kind'];
  readonly href: string;
  readonly label: string;
  /** The whole name when the label is a short form. */
  readonly fullName: string;
  readonly current: boolean;
  /** The first of the places, after a divider. */
  readonly startsPlaces: boolean;
  readonly people: number | null;
  readonly logo: string | null;
}

interface TabFacts {
  readonly scope: PlaceScope;
  readonly signedIn: boolean;
  /** How many friends the user has; null while the list is not known. */
  readonly friends: number | null;
  readonly own: OwnPlaces | null;
  /** The open organization, whose address has only its id. */
  readonly organization?: { readonly name: string; readonly shortName: string | null; readonly logo: string | null };
}

/** The tabs in their order: world, friends, the user's own places, and an open place that is not one of them. */
export function placeTabs({ scope, signedIn, friends, own, organization }: TabFacts): PlaceTab[] {
  const tabs: PlaceTab[] = [];
  const add = (kind: PlaceTab['kind'], href: string, label: string, more: Partial<PlaceTab> = {}): void => {
    const startsPlaces = kind !== 'world' && kind !== 'friends' && !tabs.some((tab) => tab.startsPlaces);
    tabs.push({ kind, href, label, fullName: label, current: false, startsPlaces, people: null, logo: null, ...more });
  };
  add('world', '/ratings', 'World', { current: scope.kind === 'world' });
  if (signedIn)
    add('friends', '/ratings/friends/true', 'Friends', { current: scope.kind === 'friends', people: friends });
  const isOpen = (place: PlaceScope): boolean =>
    place.kind === scope.kind && Object.entries(place).every(([key, value]) => scope[key as 'kind'] === value);
  if (own?.organization) {
    const { id, name, shortName, logo } = own.organization;
    const current = isOpen({ kind: 'organization', id });
    add('organization', organizationPath(id), shortName ?? name, { fullName: name, current, logo });
  }
  if (own?.country && own.city) {
    const current = isOpen({ kind: 'city', country: own.country, city: own.city });
    add('city', cityPath(own.country, own.city), own.city, { current });
  }
  if (own?.country)
    add('country', countryPath(own.country), own.country, {
      current: isOpen({ kind: 'country', country: own.country }),
    });
  if (scope.kind === 'world' || scope.kind === 'friends' || isOwnPlace(scope, own)) return tabs;
  const open = { current: true };
  if (scope.kind === 'country') add('country', countryPath(scope.country), scope.country, open);
  if (scope.kind === 'city') add('city', cityPath(scope.country, scope.city), scope.city, open);
  if (scope.kind === 'organization' && organization) {
    const label = organization.shortName ?? organization.name;
    // Another spelling of the own organization would have the same short name twice.
    const repeats = tabs.some((tab) => tab.label === label);
    const { name, logo } = organization;
    add('organization', organizationPath(scope.id), repeats ? name : label, { ...open, fullName: name, logo });
  }
  return tabs;
}

function tabMark({ kind, label, logo }: PlaceTab): Node | null {
  if (kind === 'organization') return placeTile(logo);
  if (kind === 'city') return lineIcon(PIN_ICON, 16);
  return kind === 'country' ? countryFlag(label, 'small') : null;
}

function tabElement(tab: PlaceTab): HTMLElement {
  const { label, fullName, people } = tab;
  return el(
    'a',
    {
      class: 'oc-tab oc-place-tab',
      href: tab.href,
      'data-oc-place': tab.kind,
      'aria-current': tab.current ? 'page' : null,
      'aria-label': fullName === label ? null : fullName,
      title: fullName === label && label.length < 20 ? null : fullName,
    },
    [
      tabMark(tab),
      el('span', { class: 'oc-place-tab__name', 'data-label': label }, el('span', {}, label)),
      people === null ? null : el('small', {}, formatCount(people)),
    ],
  );
}

let nav: HTMLElement | null = null;
let openOrganization: TabFacts['organization'];

/** Draws the tabs again when they differ from the ones in the page. */
function drawTabs(): void {
  const scope = placeScope(location.pathname);
  if (!nav || !scope) return;
  const handle = currentHandle();
  const tabs = placeTabs({
    scope,
    signedIn: handle !== '',
    friends: friendStore.known ? friendStore.handles.length : null,
    own: savedOwnPlaces(handle),
    ...(openOrganization && { organization: openOrganization }),
  });
  const next = tabs.flatMap((tab) => [
    tab.startsPlaces ? el('span', { class: 'oc-place-tabs__line' }) : null,
    tabElement(tab),
  ]);
  const drawn = el('div', {}, next);
  if (drawn.innerHTML !== nav.innerHTML) nav.replaceChildren(...drawn.childNodes);
}

/** The tabs of the ratings for the head row, in place of Codeforces' three; null on another page. */
export function mountPlaceTabs(): HTMLElement | null {
  if (!placeScope(location.pathname)) return null;
  nav = el('nav', { class: 'oc-tabs oc-place-tabs', 'aria-label': 'Rating' });
  drawTabs();
  friendStore.subscribe(drawTabs);
  return nav;
}

/** Names the open organization for its tab. */
export function nameOpenOrganization(organization: NonNullable<TabFacts['organization']>): void {
  openOrganization = organization;
  drawTabs();
}

/**
 * Brings the user's own places up to date with the profile that is already in the cache; no request. `options` are the
 * organizations of the page, which give the id of the own one; null on a page that has no list of them.
 */
export async function refreshOwnPlaces(options: readonly LocationOption[] | null): Promise<OwnPlaces | null> {
  const handle = currentHandle();
  const before = savedOwnPlaces(handle);
  const user = handle ? (await peekUserInfo(handle))?.value : null;
  if (!user) return before;
  const name = parseLocationOption('0', `${user.organization ?? ''}, 0`)?.name ?? null;
  let organization = before?.organization ?? null;
  if (organization?.written !== name) organization = null;
  if (name && !organization && options) {
    const dataset = await loadInstitutions();
    const key = normalizeOrganizationName(name);
    const same = namesNoOrganization(name, dataset)
      ? []
      : options.filter((place) => normalizeOrganizationName(place.name) === key);
    // Two options may differ in spaces only, which no profile shows: the one with more people is the likely one.
    const isWritten = (place: LocationOption): number => Number(place.name === name);
    const [option] = same.sort((a, b) => isWritten(b) - isWritten(a) || b.count - a.count);
    const institution = institutionOfName(name, dataset);
    if (option)
      organization = {
        id: option.value,
        written: name,
        name: institution?.name ?? name,
        shortName: institution?.shortName ?? null,
        logo: institution?.logo ?? null,
      };
  }
  const own: OwnPlaces = {
    handle: handle.toLowerCase(),
    organization,
    country: user.country ?? null,
    city: user.city ?? null,
  };
  if (JSON.stringify(own) !== JSON.stringify(before)) saveOwnPlaces(own);
  drawTabs();
  return own;
}
