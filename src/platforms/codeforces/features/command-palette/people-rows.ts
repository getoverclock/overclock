import { browser } from 'wxt/browser';

import { timeAgo } from '@/core/format/time';
import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import { profilePath } from '@/platforms/codeforces/components/user-handle/user-handle';
import type { LiveHandle } from '@/platforms/codeforces/people/handle-lookup';
import { OrganizationIndex, PeopleIndex, pickLiveHandles } from '@/platforms/codeforces/people/people-search';
import {
  hasFreshDetails,
  loadPeople,
  type PeopleDocument,
  type PeoplePictures,
  type Person,
  type PersonCard,
  type PersonSource,
  type StoredOrganizations,
  withCard,
} from '@/platforms/codeforces/people/people-store';
import topPeople from '@/platforms/codeforces/people/top-people.json' with { type: 'json' };
import { rankOf } from '@/platforms/codeforces/ranks';
import {
  extensionUrl,
  type InstitutionDataset,
  loadInstitutions,
  loadOrganizationIds,
} from '@/platforms/codeforces/ratings/institution-data';
import type { LocationOption } from '@/platforms/codeforces/ratings/location-options';
import { normalizeOrganizationName } from '@/platforms/codeforces/ratings/organization-names';
import {
  groupMatches,
  type GroupSection,
  groupUnit,
  mergeOrganizationsInSteps,
  type OrganizationEntry,
  type OrganizationGroupEntry,
  organizationGroups,
  sectionOfGroup,
} from '@/platforms/codeforces/ratings/organizations';
import { type OwnOrganizationWord, ownOrganizationWord } from '@/platforms/codeforces/ratings/own-organization';
import { savedOwnPlaces } from '@/platforms/codeforces/skin/adapters/ratings/place-memory';
import { countryPath } from '@/platforms/codeforces/skin/adapters/ratings/place-scope';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

import { NAME_FIT } from './name-fit';
import type { LiveAnswer, ResultContext } from './palette-data';
import type { PaletteItem } from './palette-list';
import { cityRows, countryNameOf, countryRows, flagOfCountry } from './places';
import { scopedQuery } from './search-kinds';
import { typeIntoPalette } from './type-into-palette';

const PEOPLE_ROWS = 6;
/** Friends stay past {@link PEOPLE_ROWS}, so nobody pushes a friend out. Two letters can match half of a long friend list, so they stop too. */
const FRIEND_ROWS = 12;
/** Every key draws the rows again, so a list of people stops here and asks for more letters. */
const LIST_ROWS = 100;
const LIVE_ROWS = 5;
const ORGANIZATION_ROWS = 3;

/** The strongest reason first: a friend from the same organization reads "Friend". */
const SOURCE_LABELS: readonly (readonly [source: PersonSource, label: string | null])[] = [
  ['friend', 'Friend'],
  ['organization', null],
  ['visited', 'Visited'],
  ['top', 'Well known'],
];

/** Everyone the people cache keeps from the user's own organization. */
interface College {
  /** 0 while the weekly read found no organization. */
  readonly id: number;
  readonly name: string;
  readonly word: OwnOrganizationWord;
  /** When the list was read, in milliseconds; 0 when never. */
  readonly readAt: number;
  readonly people: PeopleIndex;
}

/** What the palette searches for people and organizations, read once per page. */
export interface PeopleSearch {
  readonly people: PeopleIndex;
  readonly byHandle: Map<string, Person>;
  /**
   * Details that arrived while their rows were open, by lower-case handle. The index takes them with the next key, so
   * no row of the open list moves.
   */
  readonly details: Map<string, PersonCard>;
  /** Friend pictures as data URLs, by lower-case handle. */
  readonly pictures: Readonly<Record<string, string>>;
  readonly organizations: OrganizationIndex;
  readonly college?: College;
}

function collegeOf(doc: PeopleDocument): College {
  return {
    id: doc.organizationId,
    name: 'Your organization',
    word: 'organization',
    readAt: doc.organizationAt,
    people: new PeopleIndex(
      Object.values(doc.people).filter((person) => person.sources.includes('organization')),
      true,
    ),
  };
}

/**
 * The saved people with the friends of the friend list, which this browser holds from the moment of a star click. The
 * people cache may lack a new friend, or still count somebody who was removed.
 */
function withFriendsOfNow(saved: PeopleDocument['people'], owner: string): Map<string, Person> {
  const people = new Map(Object.entries(saved));
  if (!friendStore.known || friendStore.ownerHandle !== owner) return people;
  for (const [key, person] of people) {
    if (!person.sources.includes('friend') || friendStore.isFriend(key)) continue;
    const sources = person.sources.filter((source) => source !== 'friend');
    if (sources.length) people.set(key, { ...person, sources });
    else people.delete(key);
  }
  for (const handle of friendStore.writtenHandles) {
    const key = handle.toLowerCase();
    const known = people.get(key);
    if (!known) people.set(key, { handle, name: '', rating: 0, sources: ['friend'], visitedAt: 0 });
    else if (!known.sources.includes('friend')) people.set(key, { ...known, sources: [...known.sources, 'friend'] });
  }
  return people;
}

let organizationIndex: { readonly at: number; readonly index: OrganizationIndex } | null = null;

/** Lets a key press or a frame go first. */
const nextTurn = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

async function mergedInTurns(steps: Generator<void, OrganizationEntry[]>): Promise<OrganizationEntry[]> {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    await nextTurn();
  }
}

/** The organizations that ship with the extension, for a browser that has not read them from Codeforces yet. */
async function packagedOrganizations(dataset: InstitutionDataset | null): Promise<LocationOption[]> {
  const ids = await loadOrganizationIds();
  const keyOf = new Map(dataset?.institutions.map(({ id, keys, name }) => [id, keys[0] ?? name]));
  return ids.flatMap(({ institution, name, value, count }) => {
    const named = institution === null ? name : keyOf.get(institution);
    return named ? [{ value, name: named, count }] : [];
  });
}

/**
 * The index over the organizations, built once per page in short turns, and again when the weekly read brought a new
 * list. Before the first read it holds the ones that ship with the extension.
 */
export async function loadOrganizations(): Promise<OrganizationIndex> {
  const key = STORAGE_KEYS.organizationIndex;
  const stored = (await browser.storage.local.get<Partial<Record<typeof key, StoredOrganizations>>>(key))[key];
  const at = stored?.organizations.length ? stored.at : -1;
  if (organizationIndex?.at === at && at !== 0) return organizationIndex.index;
  const dataset = await loadInstitutions();
  await nextTurn();
  const options = stored?.organizations.length
    ? stored.organizations.map(([value, name, count]) => ({ value, name, count }))
    : await packagedOrganizations(dataset);
  const entries = await mergedInTurns(mergeOrganizationsInSteps(options, dataset, 0));
  const index = new OrganizationIndex(entries, organizationGroups(entries, dataset));
  organizationIndex = { at, index };
  return index;
}

/** `search` with the organizations, which name the college too. */
export function withOrganizations(search: PeopleSearch, organizations: OrganizationIndex): PeopleSearch {
  const { college } = search;
  const entry = college?.id ? organizations.withId(String(college.id)) : undefined;
  return {
    ...search,
    organizations,
    ...(college && entry && { college: { ...college, name: entry.name, word: wordOfEntry(entry, organizations) } }),
  };
}

const wordOfEntry = ({ name, institution }: OrganizationEntry, { groups }: OrganizationIndex): OwnOrganizationWord =>
  ownOrganizationWord(
    name,
    institution,
    groups.map(({ group }) => group),
  );

/** What to call the organization of `handle`: from the weekly read, else from the profile that a page showed. */
export function ownWordOf(search: PeopleSearch | null, handle: string): OwnOrganizationWord {
  if (search?.college?.id) return search.college.word;
  const saved = savedOwnPlaces(handle)?.organization;
  if (!saved) return 'organization';
  const entry = search?.organizations.withId(saved.id);
  return entry && search ? wordOfEntry(entry, search.organizations) : ownOrganizationWord(saved.name, null, []);
}

/** Everything of {@link loadKnownPeople} and {@link loadOrganizations} at once. */
export async function loadPeopleSearch(owner: string): Promise<PeopleSearch> {
  const [people, organizations] = await Promise.all([loadKnownPeople(owner), loadOrganizations()]);
  return withOrganizations(people, organizations);
}

/** Reads the people cache of `owner`, and adds the friend list and the bundled well-known users. */
export async function loadKnownPeople(owner: string): Promise<PeopleSearch> {
  const [doc, stored] = await Promise.all([
    loadPeople(owner),
    browser.storage.local.get<{
      [STORAGE_KEYS.peoplePictures]?: PeoplePictures;
    }>(STORAGE_KEYS.peoplePictures),
  ]);
  const byHandle = withFriendsOfNow(doc.people, owner);
  for (const [handle, rating] of topPeople) {
    const key = String(handle).toLowerCase();
    const known = byHandle.get(key);
    // A friend without details takes the bundled rating until the first read.
    if (known && (known.name || known.rating)) continue;
    byHandle.set(key, {
      handle: String(handle),
      rating: Number(rating),
      name: '',
      sources: known?.sources ?? ['top'],
      visitedAt: known?.visitedAt ?? 0,
    });
  }
  const pictures = stored[STORAGE_KEYS.peoplePictures];
  return {
    people: new PeopleIndex(byHandle.values()),
    byHandle,
    details: new Map(),
    pictures: Object.fromEntries(
      pictures?.owner === owner ? Object.entries(pictures.pictures).map(([key, picture]) => [key, picture.data]) : [],
    ),
    organizations: new OrganizationIndex([]),
    college: collegeOf(doc),
  };
}

/** The text to ask Codeforces' handle autocomplete for: 3 or more handle characters, not a number. */
export function liveLookupText(query: string): string | null {
  const text = /^@?([A-Za-z0-9_.-]{3,24})$/.exec(query)?.[1];
  return text && !/^\d+$/.test(text) ? text : null;
}

/** Why a person is listed; somebody only a search showed before has the rank there, as Codeforces' answer had it. */
function sourceLabel(person: Person, search: PeopleSearch | null): string {
  const found = SOURCE_LABELS.find(([source]) => person.sources.includes(source));
  const label = found && (found[1] ?? `Your ${search?.college?.word ?? 'organization'}`);
  return label ?? (person.rating ? rankOf(person.rating).title : '');
}

/** The row with the details that arrived for it. The handle, the reason and the place stay. */
export function withDetails(item: PaletteItem, card: PersonCard, search: PeopleSearch | null): PaletteItem {
  return {
    ...item,
    user: { handle: item.title, rating: card.rating },
    person: {
      name: card.name,
      rating: card.rating,
      picture: search?.pictures[item.title.toLowerCase()] ?? card.avatar,
    },
    needsDetails: false,
  };
}

/** The row with what arrived for it since the index was built, if anything did. */
function withLateDetails(item: PaletteItem, search: PeopleSearch | null): PaletteItem {
  const card = search?.details.get(item.title.toLowerCase());
  return card ? withDetails(item, card, search) : item;
}

function personItem(person: Person, search: PeopleSearch | null): PaletteItem {
  const isKnown = person.rating > 0 || person.readAt !== undefined;
  return withLateDetails(
    {
      kind: 'Profile',
      title: person.handle,
      user: { handle: person.handle, ...(isKnown ? { rating: person.rating } : { rankClass: '' }) },
      person: {
        name: person.name,
        rating: person.rating,
        picture: search?.pictures[person.handle.toLowerCase()] ?? person.avatar,
      },
      sub: sourceLabel(person, search),
      href: profilePath(person.handle),
      needsDetails: !hasFreshDetails(person),
    },
    search,
  );
}

/** Puts the details that arrived for the rows before into the index, for the rows of the next key. */
export function indexLateDetails({ people, byHandle, details }: PeopleSearch): void {
  if (details.size === 0) return;
  const changed: Person[] = [];
  for (const [key, card] of details) {
    const known = byHandle.get(key);
    const person = withCard(known, card, known?.sources ?? ['lookup']);
    byHandle.set(key, person);
    changed.push(person);
  }
  people.put(changed);
  details.clear();
}

/**
 * A row of a long list. It shows only the pictures the browser already keeps: a list of a whole college would load
 * one picture per person from Codeforces.
 */
function listItem(person: Person, search: PeopleSearch, name = person.name): PaletteItem {
  return {
    ...personItem(person, search),
    person: { name, rating: person.rating, picture: search.pictures[person.handle.toLowerCase()] },
    needsDetails: false,
  };
}

/** The command that lists the people of the user's organization. */
export const collegeCommand = (word: OwnOrganizationWord) =>
  ({
    title: `People from my ${word}`,
    name: 'People from my organization',
    sub: 'Names, ratings and join years',
    stay: true,
    run: () => {
      typeIntoPalette(`my ${word}: `);
    },
    keywords: 'college university school institute company organization seniors juniors classmates colleagues batch',
  }) as const satisfies Omit<PaletteItem, 'kind'>;

/** A row for a handle only Codeforces' handle search knows. */
const strangerItem = (found: LiveHandle): PaletteItem => ({
  kind: 'Profile',
  title: found.handle,
  user: { handle: found.handle, rankClass: found.rankClass },
  person: { name: '', rating: 0 },
  sub: found.rankTitle,
  href: profilePath(found.handle),
  group: 'On Codeforces',
  needsDetails: true,
});

/** The people this browser knows that match a text, with how the best of them fits. */
export interface FoundPeople {
  readonly rows: PaletteItem[];
  /** From `NAME_FIT`; null when nobody matches. */
  readonly fit: number | null;
  /** People this browser knows from past answers of the handle search only. */
  readonly strangers: PaletteItem[];
  /** How many people match, past the rows too. */
  readonly total: number;
  /** The best match is a friend. */
  readonly startsWithFriend: boolean;
}

const isStranger = (person: Person): boolean => person.sources.every((source) => source === 'lookup');

const FIT_OF_MATCH = [NAME_FIT.exact, NAME_FIT.start, NAME_FIT.inside];

/** The people this browser knows that match `query`: the best match first, then who is nearest, then by rating. */
export function peopleItems(search: PeopleSearch | null, query: string): FoundPeople {
  const matches = search?.people.match(query, PEOPLE_ROWS, FRIEND_ROWS) ?? [];
  const near = matches.filter(({ person }) => !isStranger(person));
  const rows = near.map(({ person }) => personItem(person, search));
  const found = search?.people.found ?? 0;
  const [best] = near;
  return {
    rows,
    total: near.length > 0 ? found : 0,
    startsWithFriend: best?.person.sources.includes('friend') ?? false,
    fit: best ? (FIT_OF_MATCH[best.strength] ?? NAME_FIT.inside) : null,
    strangers: matches
      .filter(({ person }) => isStranger(person))
      .map(({ person }) => ({ ...personItem(person, search), group: 'On Codeforces' })),
  };
}

/**
 * The handles only Codeforces' handle search knows, or a line that says that its answer is on its way. They stand
 * under everything this browser knows, so an answer that comes late moves no row above it. A handle that belongs to a
 * known person is left out: that person's own row is there already.
 */
export function strangerItems(search: PeopleSearch | null, query: string, live: LiveAnswer): PaletteItem[] {
  if (live === null)
    return [{ info: true, kind: 'Profile', group: 'On Codeforces', title: 'Searching Codeforces…', loading: true }];
  if (live === 'failed') return [];
  const strangers = live.filter(({ handle }) => !search?.byHandle.has(handle.toLowerCase()));
  return pickLiveHandles(strangers, query, LIVE_ROWS).map((found) => withLateDetails(strangerItem(found), search));
}

/**
 * People who match only with a typing error, friends first; none while the text starts the handle or the name of
 * somebody known.
 */
export function nearlyPeopleItems(search: PeopleSearch | null, query: string, onlyFriends: boolean): PaletteItem[] {
  if (!search || search.people.foundByStart) return [];
  return search.people.searchNearly(query, PEOPLE_ROWS, onlyFriends).map((person) => personItem(person, search));
}

const noteRow = (kind: string, note: string): PaletteItem => ({ info: true, kind, title: '', note });

const peopleCount = (count: number): string => `${count.toLocaleString('en-US')} ${count === 1 ? 'person' : 'people'}`;

/** The line under a list that is cut at {@link LIST_ROWS}. */
function cutNote(kind: string, found: number, hint: string): PaletteItem[] {
  if (found <= LIST_ROWS) return [];
  return [noteRow(kind, `The first ${String(LIST_ROWS)} of ${peopleCount(found)}. ${hint}`)];
}

function allPeopleItems(search: PeopleSearch, text: string): PaletteItem[] {
  const kind = 'Profile';
  if (!text) {
    const known = [...search.byHandle.values()]
      .filter(({ sources }) => sources.some((source) => source !== 'top' && source !== 'lookup'))
      .sort(
        (a, b) => Number(b.sources.includes('friend')) - Number(a.sources.includes('friend')) || b.rating - a.rating,
      );
    return [
      noteRow(
        kind,
        known.length ? 'Your friends first. Type a name or a handle to find anyone.' : 'Type a name or a handle.',
      ),
      ...known.slice(0, LIST_ROWS).map((person) => listItem(person, search)),
    ];
  }
  const people = search.people.search(text, LIST_ROWS);
  const { found } = search.people;
  if (!found && text.length < 2) return [noteRow(kind, 'Type 2 or more letters of a name or a handle.')];
  return [
    noteRow(kind, found ? `${peopleCount(found)} for “${text}”` : `Nobody matches “${text}”.`),
    ...people.map((person) => listItem(person, search)),
    ...cutNote(kind, found, 'Type more of the name to narrow the list.'),
  ];
}

function collegeItems(context: ResultContext, search: PeopleSearch, text: string): PaletteItem[] {
  const { handle, data } = context;
  const { college } = search;
  const word = ownWordOf(search, handle);
  const kind = `My ${word}`;
  if (!handle || !college) return [noteRow(kind, 'Sign in to Codeforces to list the people of your organization.')];
  const total = college.people.size;
  if (!total) {
    return [
      noteRow(
        kind,
        college.readAt
          ? 'No organization found on your Codeforces profile. The list is read once a week.'
          : `The list of your ${word} is read once a week. Not read yet.`,
      ),
      // First, so a second Enter after the command opens a page and never turns on the background reads.
      { kind, title: `Find your ${word} on the Ratings page`, sub: 'Organization filter', href: '/ratings' },
      ...(data.settings.peopleSearch ? [] : peopleSearchOffer(context.turnOnPeopleSearch)),
    ];
  }
  const people = college.people.search(text, LIST_ROWS);
  const { found } = college.people;
  const count = text ? `${found.toLocaleString('en-US')} of ${peopleCount(total)}` : peopleCount(total);
  return [
    noteRow(kind, `${college.name}, ${count}, read ${timeAgo(college.readAt)}`),
    ...people.map((person) => {
      const since = person.joinYear ? `since ${String(person.joinYear)}` : '';
      return { ...listItem(person, search, [person.name, since].filter(Boolean).join(' · ')), kind, sub: '' };
    }),
    ...cutNote(kind, found, 'Type a name, a handle or a year to narrow the list.'),
  ];
}

/** The rows of a list of people only, for "my organization: 2021" and "people: gen"; null for any other text. */
export function peopleListItems(context: ResultContext, query: string): PaletteItem[] | null {
  const [, list, text = ''] =
    /^(my (?:organization|college|school|company)|college|people):\s*(.*)$/i.exec(query) ?? [];
  if (!list) return null;
  const search = context.data.people;
  if (!search) return [{ info: true, kind: 'Profile', title: 'Loading people…', loading: true }];
  return list.toLowerCase() === 'people' ? allPeopleItems(search, text) : collegeItems(context, search, text);
}

/** The offer to turn on people search in the background, with what it reads. */
export function peopleSearchOffer(turnOn: () => void): PaletteItem[] {
  return [
    {
      kind: 'People search',
      title: 'Find everyone of your organization by name',
      sub: 'Turn on',
      run: turnOn,
    },
    {
      info: true,
      kind: 'People search',
      title: '',
      note: 'Overclock then reads your profile and up to 30 rating pages of your organization once a week, and the public details of the people on them. Turn it off in Customize Overclock.',
    },
  ];
}

/** The college list under a search that found the user's own college, unless the text finds the command itself. */
function ownCollegeItems(college: College, query: string): PaletteItem[] {
  const words = query.toLowerCase().split(/\s+/);
  const command = collegeCommand(college.word);
  const commandText = `${command.title} ${command.keywords}`.toLowerCase();
  if (!college.people.size || words.every((word) => commandText.includes(word))) return [];
  return [{ ...command, kind: 'Organization', sub: peopleCount(college.people.size) }];
}

function organizationItem(entry: OrganizationEntry, { groups }: OrganizationIndex): PaletteItem {
  const { institution } = entry;
  const country = institution?.country ?? null;
  const city = institution?.displayCity ?? institution?.city ?? '';
  return {
    kind: 'Organization',
    title: entry.name,
    sub: [city, country ? countryNameOf(country) : ''].filter(Boolean).join(', '),
    organization: {
      logo: institution?.logo ?? null,
      flag: country && /^[A-Z]{2}$/.test(country) ? extensionUrl(`/flags/${country}.svg`) : null,
      people: entry.count,
      isCompany: groups.some(({ group, members }) => group.kind === 'companies' && members.includes(entry)),
    },
    href: `/ratings/organization/${entry.variants[0]?.value ?? ''}`,
  };
}

/** A row for a family or a league, which lists its members in the palette. */
function groupItem({ group, members, count }: OrganizationGroupEntry): PaletteItem {
  const institutions = members.flatMap(({ institution }) => institution ?? []);
  return {
    kind: 'Organization',
    title: group.name.includes(group.shortName) ? group.name : `${group.name} (${group.shortName})`,
    sub: `Group of ${String(institutions.length)} ${groupUnit(group)}`,
    members: {
      section: sectionOfGroup(group),
      logos: institutions.flatMap(({ logo, wordLogo }) => (logo && !wordLogo ? logo : [])),
    },
    people: count,
    stay: true,
    opens: true,
    run: () => {
      typeIntoPalette(scopedQuery('organizations', group.shortName));
    },
  };
}

export interface FoundOrganizations {
  readonly rows: PaletteItem[];
  readonly fit: number;
  /** How many match, past the rows too. */
  readonly total: number;
}

const NOBODY: FoundOrganizations = { rows: [], fit: Infinity, total: 0 };
/** A shared acronym of a small institute must not beat the problem or the page a word names. */
const KNOWN_ACRONYM_PEOPLE = 200;

function fitOfOrganization({ names, terms, count }: OrganizationEntry, text: string): number {
  if (names.includes(text) || (count >= KNOWN_ACRONYM_PEOPLE && terms.includes(text))) return NAME_FIT.exact;
  if (names.some((name) => name.startsWith(text))) return NAME_FIT.start;
  const word = ` ${text}`;
  if (terms.some((term) => term.startsWith(text) || term.includes(word))) return NAME_FIT.wordStart;
  return NAME_FIT.inside;
}

/** "iits" are the group "IIT". */
const isGroupName = ({ group }: OrganizationGroupEntry, text: string): boolean =>
  [group.id, normalizeOrganizationName(group.shortName), normalizeOrganizationName(group.name)].some(
    (name) => name === text || `${name}s` === text,
  );

/** The words that find every group of the section. The name of nearly every university has such a word already. */
const SECTION_WORDS: Readonly<Record<GroupSection, readonly string[]>> = {
  universities: [],
  companies: ['company', 'companies'],
  schools: ['school', 'schools'],
};

/** Organizations of 10 or more people, and the families and leagues, whose name, short name or alias matches `query`. */
export function organizationItems(
  search: PeopleSearch | null,
  query: string,
  limit = ORGANIZATION_ROWS,
): FoundOrganizations {
  if (!search?.organizations.size) return NOBODY;
  const { college, organizations } = search;
  const own = college?.id ? organizations.withId(String(college.id)) : undefined;
  const found = organizations.search(query, limit);
  const total = organizations.found;
  const text = normalizeOrganizationName(query);
  const groups =
    text.length < 3
      ? []
      : organizations.groups.filter(
          (entry) =>
            groupMatches(entry.group, text) ||
            isGroupName(entry, text) ||
            SECTION_WORDS[sectionOfGroup(entry.group)].includes(text),
        );
  const named = groups.find((group) => isGroupName(group, text));
  const rows = [
    ...groups.map(groupItem),
    ...found.flatMap((entry) => [
      organizationItem(entry, organizations),
      ...(college && entry === own ? ownCollegeItems(college, query) : []),
    ]),
  ];
  const [best] = found;
  return {
    rows,
    fit: Math.min(
      named ? NAME_FIT.exact : groups.length > 0 ? NAME_FIT.wordStart : Infinity,
      best ? fitOfOrganization(best, text) : Infinity,
    ),
    // "iit" lists its members, so it counts them and not every name with these letters.
    total: named ? named.members.length : total + groups.length,
  };
}

/** The organizations of "organizations: iit": every member of a group that has this name, else every match. */
export function organizationListItems(search: PeopleSearch, text: string): FoundOrganizations {
  const { organizations } = search;
  if (!text)
    return {
      rows: [
        ...organizations.groups.map(groupItem),
        ...organizations.entries.slice(0, LIST_ROWS).map((entry) => organizationItem(entry, organizations)),
      ],
      fit: 0,
      total: organizations.size,
    };
  const named = organizations.groups.find((group) => isGroupName(group, normalizeOrganizationName(text)));
  if (named)
    return {
      rows: named.members.map((entry) => organizationItem(entry, organizations)),
      fit: 0,
      total: named.members.length,
    };
  return organizationItems(search, text, LIST_ROWS);
}

/** The rating pages of the user's own organization and country, which an earlier page read from the public profile. */
export function ownPlaceItems(handle: string, search: PeopleSearch | null): PaletteItem[] {
  const own = savedOwnPlaces(handle);
  const { organization, country } = own ?? {};
  return [
    ...(organization
      ? [
          {
            kind: 'Organization',
            title: organization.shortName ?? organization.name,
            aliases: [
              'my institute',
              'my college',
              'my university',
              'my school',
              'my company',
              'my organization',
              'мой университет',
            ],
            sub: `Your ${ownWordOf(search, handle)}`,
            organization: { logo: organization.logo, flag: null, people: 0 },
            href: `/ratings/organization/${organization.id}`,
          },
        ]
      : []),
    ...(country
      ? [
          {
            kind: 'Country',
            title: country,
            aliases: ['my country', 'моя страна'],
            sub: 'Your country',
            flag: flagOfCountry(country),
            href: countryPath(country),
          },
        ]
      : []),
  ];
}

const placesOf = new WeakMap<readonly OrganizationEntry[], readonly PaletteItem[]>();
const NO_ENTRIES: readonly OrganizationEntry[] = [];

/** The user's own country, every country of Codeforces and the larger cities of the organizations. */
export function placeRows({ data, handle }: ResultContext): readonly PaletteItem[] {
  const entries = data.people?.organizations.entries ?? NO_ENTRIES;
  const kept = placesOf.get(entries);
  if (kept) return kept;
  const own = ownPlaceItems(handle, data.people).filter(({ kind }) => kind === 'Country');
  const rows = [...own, ...countryRows(), ...(data.people ? cityRows(entries) : [])];
  placesOf.set(entries, rows);
  return rows;
}

/** Organizations that match only with a typing error, the largest first. */
export const nearlyOrganizationItems = (search: PeopleSearch | null, query: string): PaletteItem[] =>
  search?.organizations
    .searchNearly(query, ORGANIZATION_ROWS)
    .map((entry) => organizationItem(entry, search.organizations)) ?? [];
