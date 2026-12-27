import type { Institution } from '@/platforms/codeforces/ratings/institution-data';
import type { LocationOption } from '@/platforms/codeforces/ratings/location-options';
import type { OrganizationEntry } from '@/platforms/codeforces/ratings/organizations';

import { citiesOf, listedCityName } from './cities';
import { distanceKm, nearby, type NearbyOrigin, originOfCity, roughKm } from './nearby';
import { friendsOnPage, placeBoxOrder, yourPlace } from './place-boxes';
import {
  countryRank,
  largestSpellingNotice,
  ordinal,
  spellingFacts,
  spellingsByText,
  spellingText,
} from './place-head';
import { isOwnPlace, knownCities, type OwnPlaces, rememberCities, savedPlace, savePlace } from './place-memory';
import { cityPath, placeScope } from './place-scope';
import { placeTabs } from './place-tabs';
import type { ListPerson } from './rank-bands';

const institution = (
  id: string,
  city: string,
  lat: number | null,
  lng: number | null,
  more: Partial<Institution> = {},
) =>
  ({
    id,
    name: id,
    shortName: id,
    family: null,
    country: 'IN',
    city,
    displayCity: null,
    lat,
    lng,
    domain: null,
    logo: null,
    keys: [],
    aliases: [],
    ...more,
  }) satisfies Institution;

const spelling = (value: string, name: string, count: number): LocationOption => ({ value, name, count });

const entry = (place: Institution, ...counts: number[]): OrganizationEntry => ({
  id: place.id,
  name: place.name,
  fullName: null,
  institution: place,
  count: counts.reduce((sum, count) => sum + count, 0),
  variants: counts.map((count, at) => spelling(`${place.id}-${String(at)}`, `${place.id} ${String(at)}`, count)),
  terms: [],
  names: [],
  cities: [],
});

const person = (handle: string, place: number | null, rating: number): ListPerson => ({
  row: document.createElement('tr'),
  link: null,
  handle,
  place,
  rating,
});

const OWN: OwnPlaces = {
  handle: 'me',
  organization: { id: '7', written: 'NIT Agartala', name: 'National Institute', shortName: 'NIT Agartala', logo: null },
  country: 'India',
  city: 'Agartala',
};

describe('placeScope', () => {
  it.each([
    ['/ratings', { kind: 'world', anyTime: false }],
    ['/ratings/page/3', { kind: 'world', anyTime: false }],
    ['/ratings/all/true', { kind: 'world', anyTime: true }],
    ['/ratings/friends/true', { kind: 'friends' }],
    ['/ratings/country/India/page/2', { kind: 'country', country: 'India' }],
    ['/ratings/country/India/city/New%20Delhi', { kind: 'city', country: 'India', city: 'New Delhi' }],
    ['/ratings/organization/297/page/2', { kind: 'organization', id: '297' }],
    ['/problemset', null],
  ])('reads %s', (path, scope) => {
    expect(placeScope(path)).toEqual(scope);
  });

  it('writes an address it reads back', () => {
    expect(placeScope(cityPath("Cote d'Ivoire", 'São / Paulo'))).toMatchObject({
      kind: 'city',
      country: "Cote d'Ivoire",
    });
  });
});

describe('placeTabs', () => {
  const labels = (facts: Partial<Parameters<typeof placeTabs>[0]>) =>
    placeTabs({ scope: { kind: 'world', anyTime: false }, signedIn: true, friends: 23, own: OWN, ...facts }).map(
      ({ label, current }) => (current ? `[${label}]` : label),
    );

  it('has the world, the friends and the own places in this order', () => {
    expect(labels({})).toEqual(['[World]', 'Friends', 'NIT Agartala', 'Agartala', 'India']);
  });

  it('has fewer tabs when places are missing', () => {
    expect(labels({ own: { ...OWN, organization: null } })).toEqual(['[World]', 'Friends', 'Agartala', 'India']);
    expect(labels({ own: { ...OWN, city: null } })).toEqual(['[World]', 'Friends', 'NIT Agartala', 'India']);
    expect(labels({ own: null })).toEqual(['[World]', 'Friends']);
    expect(labels({ own: null, signedIn: false })).toEqual(['[World]']);
  });

  it('marks an own place, and adds one last tab for the place of somebody else', () => {
    expect(labels({ scope: { kind: 'city', country: 'India', city: 'Agartala' } }).at(-2)).toBe('[Agartala]');
    expect(labels({ scope: { kind: 'country', country: 'Japan' } })).toEqual([
      'World',
      'Friends',
      'NIT Agartala',
      'Agartala',
      'India',
      '[Japan]',
    ]);
  });

  it('uses the short name of a long organization and keeps the whole one as its name', () => {
    const organization = { name: 'Indian Institute of Technology (BHU) Varanasi', shortName: 'IIT BHU', logo: null };
    const last = placeTabs({
      scope: { kind: 'organization', id: '9' },
      signedIn: true,
      friends: null,
      own: OWN,
      organization,
    }).at(-1);
    expect(last).toMatchObject({ label: 'IIT BHU', fullName: organization.name, current: true, people: null });
  });

  it('starts the places once, with a divider before the first', () => {
    const tabs = placeTabs({ scope: { kind: 'country', country: 'Japan' }, signedIn: true, friends: 1, own: OWN });
    expect(tabs.map((tab) => tab.startsPlaces)).toEqual([false, false, true, false, false, false]);
  });
});

describe('the boxes of the sidebar', () => {
  const list = { page: 1, pages: 1, activeOnly: false };
  const people = [person('ada', 1, 2100), person('bo', 2, 1900), person('Me', 3, 1900), person('cy', 4, 1500)];

  it('says nothing about the user on the place of somebody else, and puts friends first', () => {
    for (const kind of ['country', 'city', 'organization'] as const) {
      expect(placeBoxOrder(kind, false)[0]).toBe('friends');
      expect(placeBoxOrder(kind, false)).not.toContain('you');
      expect(placeBoxOrder(kind, true)[0]).toBe('you');
    }
  });

  it('gives an organization the boxes that come late last, so a first and a second visit have one order', () => {
    expect(placeBoxOrder('organization', false)).toEqual(['friends', 'ranks', 'map', 'nearby', 'family']);
    expect(placeBoxOrder('organization', true)).toEqual(['you', 'friends', 'ranks', 'map', 'nearby', 'family']);
  });

  it('names the nearest person over the user with a higher rating', () => {
    expect(yourPlace(people, 'me', list)).toMatchObject({
      state: 'here',
      of: 4,
      next: { person: { handle: 'ada' }, points: 200 },
    });
    expect(yourPlace(people, 'ada', list)).toMatchObject({ state: 'here', next: null });
  });

  it('says how many people have a place only when the page holds the last of them', () => {
    const inactive = person('di', null, 2300);
    expect(yourPlace(people, 'me', { ...list, pages: 3 })).toMatchObject({ of: null });
    expect(yourPlace(people, 'me', { ...list, page: 3, pages: 3 })).toMatchObject({ of: 4, ofActive: false });
    expect(yourPlace([...people, inactive], 'me', { ...list, pages: 3 })).toMatchObject({ of: 4, ofActive: true });
  });

  it('gives a person without a place no number and no next person', () => {
    const inactive = [person('di', null, 2300), person('me', null, 1700)];
    expect(yourPlace([...people.slice(0, 2), ...inactive], 'me', list)).toEqual({
      state: 'unranked',
      person: inactive[1],
    });
    expect(yourPlace(inactive, 'di', { ...list, page: 2, pages: 2 })).toMatchObject({ state: 'unranked' });
  });

  it('knows a user on another page from a user who is not in the list', () => {
    expect(yourPlace(people, 'nobody', { ...list, pages: 2 })).toEqual({ state: 'elsewhere' });
    expect(yourPlace(people, 'nobody', list)).toMatchObject({ state: 'missing' });
  });

  it('lists the friends of the page in its order, without the user', () => {
    const friends = friendsOnPage(people, (handle) => handle !== 'bo', 'ME');
    expect(friends.map(({ handle }) => handle)).toEqual(['ada', 'cy']);
  });
});

describe('the other spellings of an organization', () => {
  it('shows a spelling without the quotes and spaces around it', () => {
    expect([`" IIT Guwahati "`, "' IIT Guwahati '", '\u201cIIT Guwahati\u201d'].map(spellingText)).toEqual([
      'IIT Guwahati',
      'IIT Guwahati',
      'IIT Guwahati',
    ]);
    expect(spellingText("Universita'")).toBe("Universita'");
    expect(spellingText('"')).toBe('"');
  });

  it('puts spellings that read the same together, the larger one first', () => {
    const same = [spelling('1', 'IIT "G"', 9), spelling('2', '"IITG"', 3), spelling('3', 'IITG', 7)];
    expect(spellingsByText(same).map((group) => group.map(({ value }) => value))).toEqual([['1'], ['3', '2']]);
  });

  const merged = entry(institution('IIT BHU', 'Varanasi', 25, 83), 148, 60, 23);

  it('has no notice on the page of the largest spelling, and lists the others', () => {
    const facts = spellingFacts(merged, 'IIT BHU-0');
    expect(facts).toMatchObject({ people: 231, largest: null });
    expect(facts?.others.map(({ count }) => count)).toEqual([60, 23]);
  });

  it('names the largest spelling on the page of a smaller one, with a link to it', () => {
    const largest = spellingFacts(merged, 'IIT BHU-2')?.largest;
    expect(largest?.count).toBe(148);
    const notice = largest && largestSpellingNotice(largest);
    expect(notice?.textContent).toBe(
      'Most people of this organization are listed as IIT BHU 0 (148 people)Open that list',
    );
    expect(notice?.querySelector('a')?.getAttribute('href')).toBe('/ratings/organization/IIT BHU-0');
  });

  it('says nothing for an organization with one spelling, or one the page does not count', () => {
    expect(spellingFacts(entry(institution('A', 'B', 1, 1), 50), 'A-0')).toBeNull();
    expect(spellingFacts(null, 'A-0')).toBeNull();
  });
});

describe('the head', () => {
  it('writes places in words', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 112, 1002].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '112th',
      '1,002nd',
    ]);
  });

  it('gives the place of a country only from a list that names it', () => {
    const countries = [spelling('India', 'India', 90), spelling('China', 'China', 30)];
    expect(countryRank(countries, 'China')).toBe('2nd of 2 countries');
    expect(countryRank([], 'China')).toBeNull();
  });
});

describe('nearby', () => {
  const pune: NearbyOrigin = { country: 'IN', city: 'Pune', point: { lat: 18.52, lng: 73.86 } };
  const self = institution('Self', 'Pune', 18.52, 73.86);
  const entries = [
    entry(self, 400),
    entry(institution('Small', 'Pune', 18.52, 73.86), 20),
    entry(institution('Large', 'Pune', 18.54, 73.87), 90, 10),
    entry(institution('No point', 'Pune', null, null), 30),
    entry(institution('Lonavala', 'Lonavala', 18.75, 73.4), 60),
    entry(institution('Talegaon', 'Talegaon', 18.72, 73.68), 80),
    entry(institution('Pimpri', 'Pimpri', 18.63, 73.8), 40),
    entry(institution('Mumbai', 'Mumbai', 19.08, 72.88), 900),
    entry(institution('Namesake', 'Pune', 40, -100, { country: 'US' }), 70),
  ];

  it('measures along the surface of the earth and rounds to 5 km, never to 0', () => {
    expect(distanceKm({ lat: 18.52, lng: 73.86 }, { lat: 19.08, lng: 72.88 })).toBeCloseTo(120.5, 0);
    expect([0.4, 7, 8, 21, 48.9].map(roughKm)).toEqual([5, 5, 10, 20, 50]);
  });

  it('is one list by distance and then people, and leaves far ones, namesakes and schools out', () => {
    const chinchwad = entry(institution('Chinchwad', 'Chinchwad', 18.65, 73.79), 60);
    const school = entry(institution('Pune High School', 'Pune', 18.52, 73.86), 500);
    expect(
      nearby([...entries, chinchwad, school], pune, self).map(({ name, people, note }) => [name, people, note]),
    ).toEqual([
      ['Large', 100, 'Pune'],
      ['No point', 30, 'Pune'],
      ['Small', 20, 'Pune'],
      ['Chinchwad', 60, 'Chinchwad, about 15 km'],
      ['Pimpri', 40, 'Pimpri, about 15 km'],
      ['Talegaon', 80, 'Talegaon, about 30 km'],
    ]);
  });

  it('finds the point of a city from an organization there, never by its name alone', () => {
    expect(originOfCity(entries, 'IN', 'Pune')?.point.lat).toBe(18.52);
    expect(originOfCity(entries, 'US', 'Pune')?.point.lat).toBe(40);
    expect(originOfCity(entries, 'IN', 'Nowhere')).toBeNull();
  });

  it('adds the people of the organizations of each city, all spellings included', () => {
    const cities = citiesOf([...entries, entry(institution('Empty', 'Goa', 15, 73), 0)], 'IN');
    expect(cities.map(({ name, people }) => [name, people])).toEqual([
      ['Mumbai', 900],
      ['Pune', 550],
      ['Talegaon', 80],
      ['Lonavala', 60],
      ['Pimpri', 40],
    ]);
    expect(cities[1]?.organizations[0]).toMatchObject({ name: 'Self', people: 400 });
  });

  it('knows the list of a city only by a name Codeforces wrote', () => {
    expect(listedCityName('Pilāni', ['Pune', 'Pilani'])).toBe('Pilani');
    expect(listedCityName('Bangalore', ['Bengaluru'])).toBeNull();
  });
});

describe('what the page remembers', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('tells own places from other ones, another spelling of the own organization included', () => {
    expect(isOwnPlace({ kind: 'organization', id: '7' }, OWN)).toBe(true);
    expect(isOwnPlace({ kind: 'organization', id: '8' }, OWN)).toBe(false);
    expect(isOwnPlace({ kind: 'city', country: 'Bangladesh', city: 'Agartala' }, OWN)).toBe(false);
    expect(isOwnPlace({ kind: 'world', anyTime: false }, OWN)).toBe(false);
    expect(isOwnPlace({ kind: 'country', country: 'India' }, null)).toBe(false);
  });

  it('keeps each city once under its country', () => {
    rememberCities([
      { country: 'India', city: 'Pune' },
      { country: 'India', city: 'Pune' },
      { country: 'Russia', city: 'Moscow' },
    ]);
    expect(knownCities('India')).toEqual(['Pune']);
    expect(knownCities('France')).toEqual([]);
  });

  it('adds to the record of a place and keeps the 20 visited last', () => {
    for (let id = 0; id < 25; id++) savePlace({ kind: 'organization', id: String(id) }, { boxes: { nearby: id } });
    savePlace({ kind: 'organization', id: '24' }, { largest: null });
    expect(savedPlace({ kind: 'organization', id: '24' })).toEqual({ boxes: { nearby: 24 }, largest: null });
    expect(savedPlace({ kind: 'organization', id: '4' })).toEqual({});
    expect(savedPlace({ kind: 'organization', id: '5' })).toEqual({ boxes: { nearby: 5 } });
  });

  it('works without storage that can be read', () => {
    localStorage.setItem('oc-ratings-places', '{');
    expect(savedPlace({ kind: 'friends' })).toEqual({});
  });
});
