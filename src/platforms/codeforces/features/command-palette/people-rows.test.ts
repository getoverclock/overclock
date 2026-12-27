import { fakeBrowser } from 'wxt/testing/fake-browser';

import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import {
  cardOfUser,
  cardWithJoinYear,
  emptyPeople,
  type Person,
  updatePeople,
  withVisit,
} from '@/platforms/codeforces/people/people-store';
import topPeople from '@/platforms/codeforces/people/top-people.json' with { type: 'json' };
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import type { ResultContext } from './palette-data';
import { groupOf } from './palette-list';
import {
  collegeCommand,
  loadPeopleSearch,
  organizationItems,
  peopleItems,
  peopleListItems,
  strangerItems,
} from './people-rows';

vi.mock('@/platforms/codeforces/ratings/institution-data', () => ({
  loadInstitutions: () => Promise.resolve(null),
  loadOrganizationIds: () => Promise.resolve([]),
  extensionUrl: (path: string) => path,
}));

const DAY_MS = 86_400_000;
let owners = 0;

/** The palette's people for a fresh signed-in handle with these cached people. */
async function searchOf(people: readonly Person[], change: { organizationId?: number; organizationAt?: number } = {}) {
  const owner = `me${String(++owners)}`;
  await updatePeople(owner, () => ({
    ...emptyPeople(owner),
    organizationId: 7,
    organizationAt: Date.now() - 3 * DAY_MS,
    ...change,
    people: Object.fromEntries(people.map((person) => [person.handle.toLowerCase(), person])),
  }));
  await fakeBrowser.storage.local.set({
    [STORAGE_KEYS.organizationIndex]: {
      at: 0,
      organizations: [
        ['7', 'Lab College', 40],
        ['8', 'Other Academy', 30],
      ],
    },
  });
  return loadPeopleSearch(owner);
}

const member = (handle: string, name: string, rating: number, joinYear?: number, sources = ['organization'] as const) =>
  ({ handle, name, rating, sources, visitedAt: 0, ...(joinYear ? { joinYear } : {}) }) satisfies Person;

function context(people: ResultContext['data']['people'], handle = 'me', peopleSearch = true): ResultContext {
  const turnOnPeopleSearch = vi.fn();
  return {
    data: { people, settings: { ...DEFAULT_SETTINGS, peopleSearch } },
    handle,
    turnOnPeopleSearch,
  } as unknown as ResultContext;
}

const zed = (count: number): Person[] =>
  Array.from({ length: count }, (_, i) => member(`zed${String(i)}`, 'Zed Lab', 1000 + i));

describe('people rows', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('says why each person is listed, a friend first', async () => {
    const search = await searchOf([
      { ...member('zeda', '', 1), sources: ['organization', 'friend'] },
      member('zedb', '', 1),
      { ...member('zedc', '', 1), sources: ['visited'], visitedAt: 5 },
    ]);
    expect(peopleItems(search, 'zed').rows.map((row) => row.sub)).toEqual(['Friend', 'Your college', 'Visited']);
    expect(peopleItems(search, 'tourist').rows[0]?.sub).toBe('Well known');
  });

  describe('with the friend list of the page', () => {
    const friends = (owner: string, handles: string[]): void => {
      vi.spyOn(friendStore, 'known', 'get').mockReturnValue(true);
      vi.spyOn(friendStore, 'ownerHandle', 'get').mockReturnValue(owner);
      vi.spyOn(friendStore, 'writtenHandles', 'get').mockReturnValue(handles);
      vi.spyOn(friendStore, 'isFriend').mockImplementation((handle) =>
        handles.some((friend) => friend.toLowerCase() === handle.toLowerCase()),
      );
    };
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('shows a friend first for the start of the handle, with nothing in the people cache (the reported case)', async () => {
      friends('fresh', ['Shubi_Lab', 'Other']);
      const search = await loadPeopleSearch('fresh');
      const live = ['shub', 'shuba', 'shubb', 'shubc', 'shubd'].map((handle) => ({
        handle,
        rankClass: 'user-red',
        rankTitle: 'Grandmaster',
      }));
      expect(peopleItems(search, 'shub').rows[0]).toMatchObject({ title: 'Shubi_Lab', sub: 'Friend' });
      const strangers = strangerItems(search, 'shub', live);
      expect(strangers.map((row) => row.title)).toEqual(['shub', 'shuba', 'shubb', 'shubc', 'shubd']);
      expect(strangers.every((row) => groupOf(row) === 'On Codeforces')).toBe(true);
    });

    it('draws a live answer that is a friend as that friend, once', async () => {
      friends('fresh', ['Shubi_Lab']);
      const search = await loadPeopleSearch('fresh');
      const live = [{ handle: 'Shubi_Lab', rankClass: 'user-red', rankTitle: 'Grandmaster' }];
      expect(strangerItems(search, 'shub', live)).toEqual([]);
      expect(peopleItems(search, 'shub').rows.map((row) => [row.title, row.sub])).toEqual([['Shubi_Lab', 'Friend']]);
    });

    it('follows the friend list where the people cache is behind', async () => {
      await updatePeople('behind', () => ({
        ...emptyPeople('behind'),
        people: {
          zed_gone: { ...member('zed_gone', '', 1), sources: ['friend'] },
          zed_both: { ...member('zed_both', '', 1), sources: ['friend', 'visited'] },
          zed_new: { ...member('zed_new', 'Zed New', 5), sources: ['visited'] },
        },
      }));
      friends('behind', ['Zed_New']);
      expect(peopleItems(await loadPeopleSearch('behind'), 'zed').rows.map((row) => [row.title, row.sub])).toEqual([
        ['zed_new', 'Friend'],
        ['zed_both', 'Visited'],
      ]);
    });

    it('ignores the list of another signed-in handle', async () => {
      friends('someone', ['Shubi_Lab']);
      expect(peopleItems(await loadPeopleSearch('fresh2'), 'shub').rows).toEqual([]);
    });
  });

  it('counts everybody who matches, past the 6 rows, and lists them all', async () => {
    const search = await searchOf(zed(7));
    const { rows, total } = peopleItems(search, 'zed lab');
    expect(rows).toHaveLength(6);
    expect(total).toBe(7);
    const list = peopleListItems(context(search), 'people: zed lab') ?? [];
    expect(list[0]?.note).toBe('7 people for “zed lab”');
    expect(list.slice(1).every((row) => row.person)).toBe(true);
    expect(list).toHaveLength(8);
  });

  it('cuts a very long list and says so', async () => {
    const list = peopleListItems(context(await searchOf(zed(1234))), 'people: zed') ?? [];
    expect(list.filter((row) => row.person)).toHaveLength(100);
    expect(list.at(-1)?.note).toMatch(/^The first 100 of 1,234 people\./);
  });

  it('leaves every other text to the search', () => {
    for (const query of ['people', 'college of engineering', 'gennady', 'my people: a'])
      expect(peopleListItems(context(null), query)).toBeNull();
    expect(peopleListItems(context(null), 'people: a')?.[0]?.loading).toBe(true);
  });
});

describe('people from my organization', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  const college = () =>
    searchOf([
      member('lab_a', 'Asha Menon', 1500, 2019),
      member('lab_b', 'Rohan Das', 1900, 2021),
      member('lab_c', '', 1200),
      { ...member('lab_f', 'Not Here', 3000, 2021), sources: ['friend'] },
    ]);
  const rows = (list: ReturnType<typeof peopleListItems>) =>
    list?.filter((row) => row.person).map((row) => [row.title, row.person?.name]);

  it('lists every member by rating with name and join year, under the college, the count and the age', async () => {
    const list = peopleListItems(context(await college()), 'college:');
    expect(list?.[0]?.note).toBe('Lab College, 3 people, read 3 days ago');
    expect(rows(list)).toEqual([
      ['lab_b', 'Rohan Das · since 2021'],
      ['lab_a', 'Asha Menon · since 2019'],
      ['lab_c', ''],
    ]);
  });

  it('filters by name, handle, year or several of them', async () => {
    const search = await college();
    const handles = (query: string) => rows(peopleListItems(context(search), query))?.map(([handle]) => handle);
    expect(handles('college: menon asha')).toEqual(['lab_a']);
    expect(handles('college: lab_c')).toEqual(['lab_c']);
    expect(handles('college: 2021')).toEqual(['lab_b']);
    expect(handles('college: 2021 roh')).toEqual(['lab_b']);
    expect(handles('college: r')).toEqual(['lab_b']);
    expect(peopleListItems(context(search), 'college: zzz')?.[0]?.note).toContain('0 of 3 people');
  });

  it('loads no picture from Codeforces for a list', async () => {
    const search = await searchOf([{ ...member('lab_p', '', 1), avatar: 'https://userpic.codeforces.org/1.jpg' }]);
    const list = peopleListItems(context(search), 'college:');
    expect(list?.find((row) => row.person)?.person?.picture).toBeUndefined();
  });

  it('says when the list is not read yet, and never puts the switch first', async () => {
    const search = await searchOf([], { organizationId: 0, organizationAt: 0 });
    const off = peopleListItems(context(search, 'me', false), 'college:') ?? [];
    expect(off[0]?.note).toBe('The list of your organization is read once a week. Not read yet.');
    expect(off.find((row) => !row.info)?.href).toBe('/ratings');
    expect(off.some((row) => row.sub === 'Turn on')).toBe(true);
    const on = peopleListItems(context(search), 'college:') ?? [];
    expect(on.some((row) => row.sub === 'Turn on')).toBe(false);
    expect(peopleListItems(context(search, ''), 'college:')).toHaveLength(1);
  });

  it('is offered under a search for the own college only', async () => {
    const search = await college();
    const titles = (query: string) => organizationItems(search, query).rows.map((row) => row.title);
    expect(titles('lab')).toEqual(['Lab College', collegeCommand('college').title]);
    expect(titles('other')).toEqual(['Other Academy']);
    // The command itself is already among the results for this text.
    expect(titles('college')).toEqual(['Lab College']);
  });
});

describe('join year', () => {
  it('comes from the user.info answer, for the people cache only', () => {
    const registrationTimeSeconds = Date.UTC(2021, 5, 1) / 1000;
    expect(cardWithJoinYear({ handle: 'a', registrationTimeSeconds })).toEqual({
      handle: 'a',
      name: '',
      rating: 0,
      joinYear: 2021,
    });
    expect(cardWithJoinYear({ handle: 'a' })).not.toHaveProperty('joinYear');
    // Contest writers are stored from this card too, and nothing shows their year.
    expect(cardOfUser({ handle: 'a', registrationTimeSeconds })).not.toHaveProperty('joinYear');
  });

  it('stays when the profile of a college member is opened', () => {
    const doc = { ...emptyPeople('me'), people: { a: member('a', '', 1, 2021) } };
    expect(withVisit(doc, { handle: 'a', name: '', rating: 5 }, 9).people.a).toMatchObject({
      joinYear: 2021,
      rating: 5,
    });
  });
});

describe('the bundled well-known users', () => {
  // The name on a row of a well-known person is a live answer of Codeforces, kept in this browser only.
  it('ship as handle and rating, without a real name', async () => {
    for (const row of topPeople) expect(row).toEqual([expect.any(String), expect.any(Number)]);
    const search = await searchOf([]);
    expect(search.byHandle.get('tourist')).toMatchObject({ handle: 'tourist', name: '', sources: ['top'] });
  });
});
