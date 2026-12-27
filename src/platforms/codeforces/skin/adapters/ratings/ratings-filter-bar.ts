import { el } from '@/core/dom/create-element';
import {
  type LocationOption,
  parseLocationOption,
  readLocationOptions,
} from '@/platforms/codeforces/ratings/location-options';
import { currentHandle } from '@/platforms/codeforces/session';
import type { SkinAdapter } from '@/platforms/codeforces/skin/adapters/adapter';
import { count } from '@/telemetry/count';

import { tellListedOrganizations } from './listed-organizations';
import { locationPicker, type Picker, type PickerRow } from './location-picker';
import { type NativeOptions, nativeOptions, submitNative } from './native-options';
import { organizationTop } from './organization-head';
import { organizationPicker } from './organization-picker';
import { pageSearch } from './page-search';
import { anyRow, countryFlag, placeRow } from './picker-rows';
import { fillPlaceAside, tellListFacts } from './place-aside';
import { cityHead, countryHead, largestSpellingNotice, spellingFacts } from './place-head';
import { rememberCities, saveCountries, savedCountries, savedOwnPlaces, savedPlace, savePlace } from './place-memory';
import { type PlaceScope, placeScope } from './place-scope';
import { nameOpenOrganization, refreshOwnPlaces } from './place-tabs';

export { tileLetters as monogramLetters } from '@/platforms/codeforces/ui/organization-tile';

interface RatingsState {
  readonly parts: readonly HTMLElement[];
  readonly native: NativeOptions;
  readonly stop: AbortController;
}

const states = new WeakMap<Element, RatingsState>();

function sortedByUsers(options: readonly LocationOption[]): LocationOption[] {
  return [...options].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function placeQuery(options: readonly LocationOption[], query: string): LocationOption[] {
  const text = query.trim().toLowerCase();
  if (!text) return [...options];
  const starts = options.filter((option) => option.name.toLowerCase().startsWith(text));
  const inside = options.filter(
    (option) => !option.name.toLowerCase().startsWith(text) && option.name.toLowerCase().includes(text),
  );
  return [...starts, ...inside];
}

function countryPicker(select: HTMLSelectElement, options: readonly LocationOption[], asTitle: boolean): Picker {
  const max = options[0]?.count ?? 0;
  return locationPicker({
    id: 'oc-loc-country',
    name: 'Country',
    searchLabel: 'Search countries',
    emptyText: 'No country matches',
    asTitle,
    renderValue: (slot) => {
      const chosen = options.find((option) => option.value === select.value);
      if (!chosen) {
        slot.textContent = 'Any';
        return false;
      }
      if (!asTitle) slot.append(countryFlag(chosen.value, 'small') ?? '');
      slot.append(el('span', { class: 'oc-loc-value-name' }, chosen.name));
      return true;
    },
    rows: (query) => {
      const chosen = select.value;
      const placeRows = (places: readonly LocationOption[]): PickerRow[] =>
        places.map((option) => placeRow(option, max, chosen === option.value, 'flag'));
      if (query.trim()) return placeRows(placeQuery(options, query));
      const ownCountry = savedOwnPlaces(currentHandle())?.country;
      const own = options.find((option) => option.value === ownCountry);
      return [
        anyRow('Any country', chosen === ''),
        ...(own ? [placeRow(own, max, chosen === own.value, 'flag', 'Your country')] : []),
        ...placeRows(options.filter((option) => option !== own)),
      ];
    },
    choose: (value) => {
      count('ratings.filter_place');
      submitNative(select, value);
    },
  });
}

function cityPicker(select: HTMLSelectElement, options: readonly LocationOption[]): Picker {
  const max = options[0]?.count ?? 0;
  return locationPicker({
    id: 'oc-loc-city',
    name: 'City',
    searchLabel: 'Search cities',
    emptyText: 'No city matches',
    renderValue: (slot) => {
      const chosen = options.find((option) => option.value === select.value);
      slot.textContent = chosen?.name ?? 'Any';
      return chosen !== undefined;
    },
    rows: (query) => {
      const chosen = select.value;
      return [
        ...(query.trim() ? [] : [anyRow('Any city', chosen === '')]),
        ...placeQuery(options, query).map((option) => placeRow(option, max, chosen === option.value, null)),
      ];
    },
    choose: (value) => {
      count('ratings.filter_place');
      submitNative(select, value);
    },
  });
}

/** The table's caption ("Rating: users participated in recent 6 months") as a short label of who the table lists. */
export function scopeLabel(caption: string): string {
  const text = caption
    .replace(/\s+/gu, ' ')
    .replace(/^\s*Rating:?\s*/iu, '')
    .trim();
  const months = /recent (\d+) months?/iu.exec(text);
  if (months) return `Active in the last ${months[1]} months`;
  if (!text) return 'Everyone, active or not';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function bar(left: (Node | null)[], search: HTMLElement): HTMLElement {
  return el(
    'div',
    {
      class: 'oc oc-filter-bar oc-loc-bar-row',
      role: 'search',
      'aria-label': 'Filter the rating table',
      'data-oc-filter-bar': '',
      'data-oc-ratings-filter-bar': '',
    },
    [...left, el('div', { class: 'oc-filter-bar__tools', 'data-oc-filter-bar-tools': '' }, search)],
  );
}

const chosenOf = (select: HTMLSelectElement): LocationOption | null => {
  const option = select.value ? select.selectedOptions[0] : undefined;
  return option ? parseLocationOption(option.value, option.text) : null;
};

/** The countries of the page, or on a page that names only the chosen one the list an earlier page had. */
function countriesOf(select: HTMLSelectElement): LocationOption[] {
  const listed = sortedByUsers(readLocationOptions(select));
  if (listed.length > 1) {
    saveCountries(listed);
    return listed;
  }
  const saved = savedCountries().filter(({ value }) => value !== listed[0]?.value);
  return sortedByUsers([...listed, ...saved]);
}

/**
 * Replaces the ratings page's Country, City and Organization selects. The world list gets one filter bar above the
 * table; the list of a chosen place gets a head, whose name opens the list of places. The native form stays where
 * Codeforces put it (the kit hides it): each control sets the native select and fires `change`, so Codeforces' own
 * handler opens the filtered page.
 */
export const ratingsFilterBar: SkinAdapter = {
  name: 'ratings-filter-bar',
  selector: 'form#locationSelect',
  reason:
    'The location filter needs searchable pickers over 20,000 options and a bar above the table, which only a script can build.',
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => url.pathname.startsWith('/ratings'),
  adapt(form) {
    if (states.has(form)) return;
    const table = document.querySelector<HTMLElement>('#pageContent .datatable.ratingsDatatable');
    const country = form.querySelector<HTMLSelectElement>('select[name=countryName]');
    const city = form.querySelector<HTMLSelectElement>('select[name=cityName]');
    const organization = form.querySelector<HTMLSelectElement>('select[name=organizationId]');
    if (!table || !country || !city || !organization) return;
    const stop = new AbortController();
    const native = nativeOptions();
    const [chosenCountry, chosenCity, chosenOrganization] = [country, city, organization].map(chosenOf);
    const scope: PlaceScope = placeScope(location.pathname) ?? { kind: 'world', anyTime: false };
    const isWorld = !chosenCountry && !chosenOrganization;
    const label = scopeLabel(table.querySelector(':scope > div:not([class])')?.textContent ?? '');
    const activeOnly = label.startsWith('Active');
    tellListFacts({ activeOnly });

    const countries = countriesOf(country);
    const countryControl = countryPicker(country, countries, chosenCountry !== null);
    const left = el('span', { class: 'oc-loc-scope' }, label);
    const showLargest = (largest: LocationOption | null | undefined): void => {
      if (largest) left.replaceChildren(largestSpellingNotice(largest));
    };
    const organizationControl = organizationPicker({
      select: organization,
      native,
      asTitle: chosenOrganization !== null,
      countsAtOnce: !isWorld,
      ownOrganization: () => savedOwnPlaces(currentHandle())?.organization?.written ?? null,
      onIdentified: (institution) => {
        if (chosenOrganization)
          nameOpenOrganization({
            name: institution?.name ?? chosenOrganization.name,
            shortName: institution?.shortName ?? null,
            logo: institution?.logo ?? null,
          });
      },
      onCounted: (counted, options) => {
        fillPlaceAside(counted);
        tellListedOrganizations({ entries: counted.entries, options });
        if (chosenOrganization) {
          const isChosen = ({ value }: LocationOption): boolean => value === chosenOrganization.value;
          // A member of a group may have too few people for the list of all organizations.
          const known = [...counted.entries, ...counted.groups.flatMap(({ members }) => members)];
          const entry = known.find(({ variants }) => variants.some(isChosen)) ?? null;
          organizationCard?.complete(entry, counted.groups);
          const largest = spellingFacts(entry, chosenOrganization.value)?.largest ?? null;
          showLargest(largest);
          savePlace(scope, { largest });
        }
        void refreshOwnPlaces(options).then((own) => {
          if (own) organizationControl.refresh();
        });
      },
      signal: stop.signal,
    });
    const organizationCard = chosenOrganization
      ? organizationTop(chosenOrganization, organizationControl.control, stop.signal)
      : null;
    if (chosenOrganization) {
      nameOpenOrganization({ name: chosenOrganization.name, shortName: null, logo: null });
      showLargest(savedPlace(scope).largest);
    }
    void refreshOwnPlaces(null).then((own) => {
      if (own) countryControl.refresh();
    });

    let head = organizationCard?.element ?? null;
    if (!head && scope.kind === 'city') {
      rememberCities([scope]);
      head = cityHead({ name: chosenCity?.name ?? scope.city, count: chosenCity?.count ?? null }, scope.country);
    }
    if (!head && chosenCountry) head = countryHead(chosenCountry, countries, countryControl.control);

    const cities = sortedByUsers(readLocationOptions(city));
    // Codeforces lists no city on the page of a country, and on the page of a city only that one.
    const cityControl =
      chosenCountry && cities.some((option) => option !== chosenCity && option.value !== chosenCity?.value)
        ? cityPicker(city, cities)
        : null;
    const tools = bar(
      isWorld ? [countryControl.control, organizationControl.control] : [cityControl?.control ?? null, left],
      pageSearch(table, stop.signal),
    );
    native.trim(country);
    native.trim(city);
    const parts = [head, tools].filter((part) => part !== null);
    table.before(...parts);
    states.set(form, { parts, native, stop });
  },
  revert(form) {
    const state = states.get(form);
    if (!state) return;
    state.stop.abort();
    state.native.restore();
    for (const part of state.parts) part.remove();
    states.delete(form);
  },
};

/**
 * Builds the bar when the table enters the page: the form and the caption stand before it, so both are complete, and
 * the first row is painted where it stays.
 */
export const ratingsFilterBarWithTable: SkinAdapter = {
  name: 'ratings-filter-bar-with-table',
  selector: '#pageContent > .datatable.ratingsDatatable table',
  reason: ratingsFilterBar.reason,
  looks: 'skinned',
  matches: (url) => url.pathname.startsWith('/ratings'),
  adapt() {
    const form = document.querySelector<HTMLElement>(ratingsFilterBar.selector);
    if (form) ratingsFilterBar.adapt(form);
  },
};

const friendsBars = new WeakMap<Element, { readonly bar: HTMLElement; readonly stop: AbortController }>();

/** The friends rating has no location form: its bar has the search of the page and says what the second place is. */
export const ratingsFriendsBar: SkinAdapter = {
  name: 'ratings-friends-bar',
  selector: '#pageContent > .datatable.ratingsDatatable',
  reason: 'The search of the page needs a bar above the table, which only a script can add.',
  looks: 'skinned',
  matches: (url) => url.pathname.startsWith('/ratings/friends'),
  adapt(frame) {
    if (friendsBars.has(frame)) return;
    const stop = new AbortController();
    const tools = bar(
      [el('span', { class: 'oc-loc-scope' }, 'In brackets: the place among everyone on Codeforces')],
      pageSearch(frame, stop.signal),
    );
    frame.before(tools);
    friendsBars.set(frame, { bar: tools, stop });
    void refreshOwnPlaces(null);
  },
  revert(frame) {
    const state = friendsBars.get(frame);
    state?.stop.abort();
    state?.bar.remove();
    friendsBars.delete(frame);
  },
};
