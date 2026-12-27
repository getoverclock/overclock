import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { DEFAULT_SETTINGS, getSettings, saveSettings } from '@/settings/settings';
import { THEME_EXTENSION_KEY } from '@/themes/theme-file';
import { MAX_USER_THEMES } from '@/themes/user-themes';

import { buildBackup, IMPORT_LIMITS, importBackup, importBackupFile, mergeBackup, parseBackup } from './backup';
import { STORAGE_KEYS } from './storage-keys';
import { isCachedData } from './stored-data';

const NOW = new Date('2026-12-21T10:00:00Z');
const nordFile = readFileSync(join(import.meta.dirname, '../../themes/library/nord.tokens.json'), 'utf8');
/** A theme file as `addUserTheme` saves it under `id`. */
function savedUserTheme(id: string): Record<string, unknown> {
  const json = JSON.parse(nordFile) as { $extensions: Record<string, Record<string, unknown>> };
  json.$extensions[THEME_EXTENSION_KEY] = { ...json.$extensions[THEME_EXTENSION_KEY], id };
  return json;
}
/** The answer "Use the file's settings". */
const takeAll = () => Promise.resolve(true);
const keptTest = (input: string) => ({ input, answer: '2', from: 1, test: 3, at: 4 });

describe('buildBackup', () => {
  it('carries what a person made and leaves caches and derived data out', () => {
    const local = {
      'note:4A': { text: 'idea', t: 1 },
      'timer:4A': { spent: 60_000, since: null },
      'timer:4A:tourist_2.0': { spent: 60_000, since: null },
      'draft:4A': { code: 'int main', t: 2 },
      'kept:4A': [{ input: '1', answer: '2', from: 1, test: 3, at: 4 }],
      userThemes: { 'user-x': {} },
      'cache:problemset': { data: [] },
      'cache:practice:tourist': { data: {} },
      'ability:tourist': { m: 3000 },
      recent: [],
    };
    const backup = buildBackup(local, { theme: 'nord' }, '0.1.0', NOW);
    expect(Object.keys(backup.data).sort()).toEqual([
      'draft:4A',
      'kept:4A',
      'note:4A',
      'timer:4A',
      'timer:4A:tourist_2.0',
      'userThemes',
    ]);
    expect(backup).toMatchObject({ format: 'overclock-backup', version: 1, exportedAt: NOW.toISOString() });
  });
});

describe('backup coverage', () => {
  /** Storage keys a backup leaves out, each with its reason. A key on neither side fails the test below. */
  const NOT_BACKED_UP: Partial<Record<keyof typeof STORAGE_KEYS, string>> = {
    telemetry: 'counts and notice days of this browser; never consent or an id for another',
    pause: 'a passing state of this browser',
    remoteFlags: 'a file Overclock asks for again',
    picturePacks: 'pictures that one press downloads again',
    pictureOfferClosed: 'an offer closed in this browser',
    recentVisits: 'a cache of pages opened, for the command palette',
    acceptedDraft: 'which draft was accepted, known again from the submissions; the draft itself is carried',
    draftOwner: 'who opened a draft of version 1 or 2 first; the draft itself is carried',
    openSubmit: 'a submit without an answer, for the next visit of the box',
    lastFail: 'a cache of the newest failed submission',
    submissionReads: 'rate bookkeeping for the last hour',
    liveVerdicts: 'submissions being judged now',
    verdictSounds: 'sounds already played, so one tab plays each',
    contestSounds: 'sounds already played, so one tab plays each',
    cleanedAt: 'when the cleanup of this browser ran',
    fullScreenHints: 'hint counts',
    leftZen: 'a hint already understood',
    rankRecord: 'in Chrome sync already; a browser without it starts at the present rank',
    shareCard: 'the last choices in the share window, one press each to choose again',
    shareCardTurnedOn: 'whether one account shows its real name and place, one press each to choose again',
    ability: 'derived: the profile panel fits it again from Codeforces',
    unsentFavourite: 'a message for the next page',
    noteFolds: 'a passing fold state, outside the note record (D65)',
    todayPlan: 'a plan for one local day',
    practiceUi: 'the filter My practice opens on, one click to choose again',
    closedFriendGroups: 'which groups of the Friends page are closed, one click to close again',
    people: 'public profile data Overclock reads again from Codeforces',
    peoplePictures: 'pictures Overclock downloads again from Codeforces',
    writerCards: 'public profile data Overclock reads again from Codeforces',
    homeMarkDrawing: 'a drawing made again from the settings, which hold the mark and its colour',
    organizationIndex: 'public organization list Overclock reads again from Codeforces',
    keptComment: 'unposted comments stay on this computer and end after 30 days',
    olderComment: 'unposted comments stay on this computer and end after 30 days',
    homeVisit: 'when this browser last showed home, which the next visit writes again',
  };

  it.each(Object.entries(STORAGE_KEYS))('carries %s or names why it does not', (name, key) => {
    const storageKey =
      typeof key === 'string'
        ? key
        : name === 'todayPlan'
          ? STORAGE_KEYS.todayPlan(NOW, 'me')
          : (key as (problemKey: string, handle: string) => string)('4A', 'me');
    const carried = storageKey in buildBackup({ [storageKey]: {} }, {}, '0.1.0', NOW).data;
    expect(carried, `${name} must be backed up or listed in NOT_BACKED_UP`).toBe(!(name in NOT_BACKED_UP));
  });

  it('lets Clear cached data remove the API answers and the people cache, and no other key', () => {
    expect(isCachedData('cache:problemset')).toBe(true);
    expect(isCachedData('cache:practice:tourist')).toBe(true);
    const rebuildable = Object.entries(STORAGE_KEYS)
      .filter(([name, key]) =>
        isCachedData(
          typeof key === 'string'
            ? key
            : name === 'todayPlan'
              ? STORAGE_KEYS.todayPlan(NOW, 'me')
              : (key as (problemKey: string, handle: string) => string)('4A', 'me'),
        ),
      )
      .map(([name]) => name);
    expect(rebuildable).toEqual([
      'people',
      'peoplePictures',
      'seenPosts',
      'homeVisit',
      'writerCards',
      'organizationIndex',
    ]);
  });
});

describe('parseBackup', () => {
  it('reads its own output and drops unknown keys', () => {
    const text = JSON.stringify({ ...buildBackup({ 'note:1A': { text: 'a', t: 1 } }, {}, '0.1.0', NOW), extra: 1 });
    const withJunk = text.replace('"data":{', '"data":{"cache:x":1,');
    expect(parseBackup(withJunk).data).toEqual({ 'note:1A': { text: 'a', t: 1 } });
  });

  it('drops records whose shape their readers cannot use, and broken themes', () => {
    const text = JSON.stringify({
      ...buildBackup({}, {}, '0.1.0', NOW),
      data: {
        'note:1A': 5,
        'note:2B': { text: 'b', t: 1 },
        'timer:1A': { spent: 'long' },
        'timer:2B': { spent: 60_000, since: null, done: false, solvedIn: 0 },
        'draft:1A': { t: 1 },
        'kept:1A': [keptTest('1'), { input: 2 }],
        'kept:2B': [keptTest('1')],
        userThemes: {
          'user-nord': savedUserTheme('user-nord'),
          'user-broken': { base: {} },
          nord: savedUserTheme('nord'),
        },
      },
    });
    expect(parseBackup(text).data).toEqual({
      'note:2B': { text: 'b', t: 1 },
      'timer:2B': { spent: 60_000, since: null, done: false, solvedIn: 0 },
      'kept:2B': [keptTest('1')],
      userThemes: { 'user-nord': savedUserTheme('user-nord') },
    });
  });

  it('explains a file that is not a backup, or one from a newer version', () => {
    expect(() => parseBackup('not json')).toThrow('not JSON');
    expect(() => parseBackup('{"format":"other"}')).toThrow('not an Overclock backup');
    expect(() => parseBackup('{"format":"overclock-backup","version":2}')).toThrow('newer Overclock');
  });
});

describe('mergeBackup', () => {
  const backup = (data: Record<string, unknown>) => parseBackup(JSON.stringify(buildBackup(data, {}, '0.1.0', NOW)));

  it('adds what is missing and keeps the newer note and the longer timer', () => {
    const local = { 'note:1A': { text: 'new', t: 5 }, 'timer:1A': { spent: 10 } };
    const incoming = backup({
      'note:1A': { text: 'old', t: 3 },
      'note:2B': { text: 'b', t: 1 },
      'timer:1A': { spent: 99 },
    });
    const { writes, counts } = mergeBackup(local, incoming);
    expect(writes).toEqual({ 'note:2B': { text: 'b', t: 1 }, 'timer:1A': { spent: 99 } });
    expect(counts).toMatchObject({ notes: 1, timers: 1 });
  });

  it('carries note review times, keeps the later time of each note and drops values that are not times', () => {
    const file = JSON.stringify(
      buildBackup({ noteReviews: { '1A': 9, '2B': 3, '3C': 4, '4D': 'soon' } }, {}, '0.1.0', NOW),
    );
    const { writes, counts } = mergeBackup({ noteReviews: { '1A': 5, '2B': 7 } }, parseBackup(file));
    expect(writes).toEqual({ noteReviews: { '1A': 9, '2B': 7, '3C': 4 } });
    expect(counts.noteReviews).toBe(2);
  });

  it('keeps a forgotten review from the future at the time of the import', () => {
    const file = JSON.stringify(
      buildBackup({ noteReviews: { '1A': { at: Date.now() + 9e9, forgot: true } } }, {}, '0.1.0', NOW),
    );
    const { writes } = mergeBackup({}, parseBackup(file));
    const review = (writes.noteReviews as Record<string, { at: number; forgot: boolean }>)['1A'];
    expect(review?.forgot).toBe(true);
    expect(review?.at).toBeLessThanOrEqual(Date.now());
  });

  it('carries whether a note was forgotten, and drops an answer without a time', () => {
    const forgot = (at: unknown) => ({ at, forgot: true });
    const file = JSON.stringify(
      buildBackup({ noteReviews: { '1A': forgot(9), '2B': forgot(3), '3C': forgot('soon') } }, {}, '0.1.0', NOW),
    );
    const { writes } = mergeBackup({ noteReviews: { '1A': 5, '2B': forgot(7) } }, parseBackup(file));
    expect(writes).toEqual({ noteReviews: { '1A': forgot(9), '2B': forgot(7) } });
  });

  it('joins kept tests and themes without duplicates', () => {
    const local = { 'kept:1A': [keptTest('x')], userThemes: { 'user-a': savedUserTheme('user-a') } };
    const incoming = backup({
      'kept:1A': [keptTest('x'), keptTest('y')],
      userThemes: { 'user-a': savedUserTheme('user-a'), 'user-b': savedUserTheme('user-b') },
    });
    const { writes, counts } = mergeBackup(local, incoming);
    expect(writes).toEqual({
      'kept:1A': [keptTest('x'), keptTest('y')],
      userThemes: { 'user-a': savedUserTheme('user-a'), 'user-b': savedUserTheme('user-b') },
    });
    expect(counts).toMatchObject({ keptTests: 1, themes: 1 });
  });

  it('never adds themes past the limit a person has when adding them by hand', () => {
    const ids = (count: number, from: number) =>
      Array.from({ length: count }, (_, i) => `user-t${(from + i).toString()}`);
    const files = (list: string[]) => Object.fromEntries(list.map((id) => [id, savedUserTheme(id)]));
    const local = { userThemes: files(ids(MAX_USER_THEMES - 1, 0)) };
    const { writes, counts } = mergeBackup(local, backup({ userThemes: files(ids(3, 100)) }));
    expect(Object.keys(writes.userThemes as object)).toHaveLength(MAX_USER_THEMES);
    expect(counts.themes).toBe(1);
    const fresh = mergeBackup({}, backup({ userThemes: files(ids(MAX_USER_THEMES + 2, 0)) }));
    expect(Object.keys(fresh.writes.userThemes as object)).toHaveLength(MAX_USER_THEMES);
  });
});

describe('the home mark in a backup', () => {
  it('comes back with its colour, and one this build does not know changes nothing', async () => {
    const fileWith = (topBar: Record<string, unknown>) =>
      JSON.stringify({ ...buildBackup({}, {}, '0.1.0', NOW), settings: { topBar } });
    fakeBrowser.reset();
    await importBackup(fileWith({ ...DEFAULT_SETTINGS.topBar, homeMark: 'brush', homeMarkColor: 'warm' }), takeAll);
    expect((await getSettings()).topBar).toMatchObject({ homeMark: 'neon', homeMarkColor: 'warm' });
    await importBackup(fileWith({ ...DEFAULT_SETTINGS.topBar, homeMark: 'gone', homeMarkColor: 'pink' }), takeAll);
    expect((await getSettings()).topBar).toMatchObject({ homeMark: 'neon', homeMarkColor: 'warm' });
  });
});

describe('the posts seen on home', () => {
  const fileOf = (seenPosts: unknown) =>
    JSON.stringify({ ...buildBackup({}, {}, '0.1.0', NOW), data: { [STORAGE_KEYS.seenPosts]: seenPosts } });

  it('are carried, and what is not a post id drops', () => {
    const visits = { at: 5, before: [2], ids: [3, 2] };
    expect(buildBackup({ seenPosts: visits }, {}, '0.1.0', NOW).data).toEqual({ seenPosts: visits });
    expect(parseBackup(fileOf({ at: 5, before: [2, 'y'], ids: [3, 'x', -1, 2.5, 3, 2] })).data).toEqual({
      seenPosts: visits,
    });
    expect(parseBackup(fileOf({ ...visits, at: 9e15 }), 7).data).toEqual({ seenPosts: { ...visits, at: 7 } });
    expect(() => parseBackup(fileOf({ a: 1 }))).toThrow('nothing that Overclock can read');
    expect(parseBackup(fileOf({ at: 5, before: [], ids: [] })).skipped).toBe(0);
  });

  it('join the ones of this browser, up to the limit', () => {
    const here = { at: 9, before: [8], ids: [9, 8] };
    const { writes } = mergeBackup({ seenPosts: here }, parseBackup(fileOf({ at: 5, before: [7], ids: [8, 7] })));
    expect(writes).toEqual({ seenPosts: { at: 9, before: [8, 7], ids: [9, 8, 7] } });
    const full = { ...here, ids: Array.from({ length: 50 }, (_, i) => i + 100) };
    const added = parseBackup(fileOf({ at: 5, before: [], ids: [1] }));
    expect(mergeBackup({ seenPosts: full }, added).writes).toEqual({});
  });
});

describe('practice plans in a backup', () => {
  it('merge by the later choice, and leave out what is not one', () => {
    const plan = { at: 9, retryOn: '2026-12-26' };
    const file = JSON.stringify(
      buildBackup(
        { practiceChoices: { '1A': plan, '2B': { at: 3 }, '3C': { at: 4, retryOn: 'soon' }, '4D': { at: 5 } } },
        {},
        '0.1.0',
        NOW,
      ),
    );
    const { writes, counts } = mergeBackup(
      { practiceChoices: { '1A': { at: 5 }, '2B': { at: 7 } } },
      parseBackup(file),
    );
    expect(writes).toEqual({ practiceChoices: { '1A': plan, '2B': { at: 7 }, '4D': { at: 5 } } });
    expect(counts.practiceChoices).toBe(2);
  });
});

describe('entries that cannot be read', () => {
  const file = (data: unknown, settings: unknown = {}) =>
    JSON.stringify({ ...buildBackup({}, {}, '0.1.0', NOW), data, settings });

  beforeEach(() => {
    fakeBrowser.reset();
  });

  it.each([
    ['records of wrong types', file({ 'note:1A': 5, 'draft:4A': [], 'cache:x': { v: 1 } })],
    ['settings of wrong types too', file({ 'note:1A': 5 }, { theme: 7, hideTags: 'yes' })],
    ['only unknown settings', file({}, { unknown: 1 })],
    ['lists in place of its parts', file([1], [2])],
  ])('refuses a file with nothing but %s, and says so', async (_name, text) => {
    await expect(importBackup(text, takeAll)).rejects.toThrow('This file holds nothing that Overclock can read.');
    expect(await browser.storage.local.get(null)).toEqual({});
  });

  it('counts the skipped ones beside those it takes, inside lists too', async () => {
    const data = { 'note:1A': { text: 'a', t: 1 }, 'note:2B': 5, noteReviews: { '1A': 5, '2B': 'soon' } };
    const counts = await importBackup(file(data, { hideTags: 'yes' }), takeAll);
    expect(counts).toMatchObject({ notes: 1, skipped: 3, settings: 'same' });
  });

  it('counts nothing in a file of this version or in an empty one', async () => {
    const full = file({ 'note:1A': { text: 'a', t: 1 }, userThemes: {}, noteReviews: {} }, DEFAULT_SETTINGS);
    expect((await importBackup(full, takeAll)).skipped).toBe(0);
    expect((await importBackup(file({}), takeAll)).skipped).toBe(0);
  });
});

describe('import limits', () => {
  const file = (data: Record<string, unknown>, settings = {}) =>
    JSON.stringify({ ...buildBackup({}, settings, '0.1.0', NOW), data });
  const many = (prefix: string, record: unknown) =>
    Object.fromEntries(Array.from({ length: IMPORT_LIMITS.records + 1 }, (_, i) => [`${prefix}${String(i)}`, record]));
  const long = 'x'.repeat(IMPORT_LIMITS.textLength + 1);
  const deep = `${'['.repeat(100_000)}${']'.repeat(100_000)}`;

  beforeEach(() => {
    fakeBrowser.reset();
  });

  it.each([
    ['too many notes', () => file(many('note:', { text: 'a', t: 1 })), 'more than 20,000 notes'],
    ['too many note reviews', () => file({ noteReviews: many('', 1) }), 'more than 20,000 note reviews'],
    ['a long note', () => file({ 'note:4A': { text: long, t: 1 } }), 'note 4A is longer than 200,000 characters'],
    ['a long draft', () => file({ 'draft:4A': { code: long, t: 1 } }), 'draft 4A is longer'],
    ['a long kept test', () => file({ 'kept:4A': [keptTest(long)] }), 'kept test of 4A is longer'],
    ['deep nesting', () => file({ 'note:4A': 'deep' }).replace('"deep"', deep), 'nested too deeply'],
    [
      'deep settings',
      () => file({ 'note:2B': { text: 'b', t: 1 } }).replace('"settings":{}', `"settings":{"a":${deep}}`),
      'nested too deeply',
    ],
  ])('refuses the whole file for %s and writes nothing', async (_name, text, message) => {
    const withGoodNote = text().replace('"data":{', '"data":{"note:1A":{"text":"good","t":1},');
    await expect(importBackup(withGoodNote, takeAll)).rejects.toThrow(message);
    expect(await browser.storage.local.get(null)).toEqual({});
  });

  it('refuses a file that is too large before reading it', async () => {
    const huge = { size: IMPORT_LIMITS.fileBytes + 1, text: vi.fn() };
    await expect(importBackupFile(huge as unknown as File, takeAll)).rejects.toThrow('the limit is 60 MB');
    expect(huge.text).not.toHaveBeenCalled();
  });

  it('counts bytes, as the size of a picked file does, so an export says at once that it is too large', () => {
    const cyrillic = 'ж'.repeat(IMPORT_LIMITS.fileBytes / 2 + 1);
    expect(cyrillic.length).toBeLessThan(IMPORT_LIMITS.fileBytes);
    expect(() => parseBackup(cyrillic)).toThrow('too large');
  });

  it('puts the records back when the settings cannot be saved', async () => {
    const before = { 'note:1A': { text: 'here', t: 1 } };
    await browser.storage.local.set(before);
    vi.spyOn(browser.storage.sync, 'set').mockRejectedValueOnce(new Error('QUOTA_BYTES_PER_ITEM quota exceeded'));
    const text = file({ 'note:1A': { text: 'new', t: 2 }, 'note:2B': { text: 'b', t: 1 } }, { hideTags: true });
    await expect(importBackup(text, takeAll)).rejects.toThrow('quota exceeded');
    expect(await browser.storage.local.get(null)).toEqual(before);
  });

  it('drops a record whose key would lead its link to another page', () => {
    const key = '1/../../../../settings/general?from=backup#';
    const text = file({
      [`note:${key}`]: { text: 'a', t: 1 },
      'draft:customtest': { code: 'x', t: 1 },
      'draft:4A@any.example-1': { code: 'y', t: 1 },
      noteReviews: { [key]: 1 },
    });
    expect(parseBackup(text).data).toEqual({
      'draft:customtest': { code: 'x', t: 1 },
      'draft:4A@any.example-1': { code: 'y', t: 1 },
    });
  });

  it('takes a save time from the future as now, so later edits win', () => {
    const text = file({ 'note:1A': { text: 'a', t: 9e15 }, noteReviews: { '1A': 9e15 } });
    expect(parseBackup(text, 1000).data).toEqual({ 'note:1A': { text: 'a', t: 1000 }, noteReviews: { '1A': 1000 } });
  });
});

describe('importBackup', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('gives back a note with a table, a link and a video letter by letter', async () => {
    const note = {
      text: '| n   | note         |\n| --- | ------------ |\n| 1   | a\\|b         |\n| 2   | two<br>lines |\n\n[guide](https://a.example/x)\n\nhttps://youtu.be/dQw4w9WgXcQ?t=90\n',
      t: 1,
    };
    await browser.storage.local.set({ 'note:1A': note });
    const text = JSON.stringify(buildBackup(await browser.storage.local.get(null), {}, '0.1.0', NOW));
    await browser.storage.local.clear();
    await importBackup(text, takeAll);
    expect(await browser.storage.local.get('note:1A')).toEqual({ 'note:1A': note });
  });

  it('brings Plaque to a person whose backup or synced settings still have the retired name style Crystal', async () => {
    const saved = { topBar: { ...DEFAULT_SETTINGS.topBar, homeMark: 'crystal', homeMarkColor: 'rank' } };
    const wanted = { homeMark: 'plaque', homeMarkColor: 'accent' };
    await fakeBrowser.storage.sync.set({ settings: saved });
    expect((await getSettings()).topBar).toMatchObject(wanted);
    fakeBrowser.reset();
    await importBackup(
      JSON.stringify({
        format: 'overclock-backup',
        version: 1,
        exportedAt: NOW.toISOString(),
        settings: saved,
        data: {},
      }),
      takeAll,
    );
    expect((await getSettings()).topBar).toMatchObject(wanted);
    expect(JSON.stringify(await fakeBrowser.storage.sync.get(null))).not.toContain('crystal');
  });

  it('leaves settings and storage valid when the file has wrong-typed settings and records', async () => {
    const text = JSON.stringify({
      ...buildBackup({}, {}, '0.1.0', NOW),
      settings: { soundGroups: null, navTabs: 5, notASetting: 1, hideTags: true },
      data: { 'note:1A': 5, 'note:2B': { text: 'b', t: 1 } },
    });
    const counts = await importBackup(text, takeAll);
    expect(counts).toMatchObject({ notes: 1, settings: 'taken' });
    expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, hideTags: true });
    expect(await browser.storage.sync.get('settings')).toEqual({ settings: { ...DEFAULT_SETTINGS, hideTags: true } });
    expect(await browser.storage.local.get(null)).toEqual({ 'note:2B': { text: 'b', t: 1 } });
  });

  it('takes "off" for the usage counts, but never consent or the state of another browser', async () => {
    const stateOfAnother = {
      noticeDays: ['2026-12-01'],
      everSent: true,
      overTime: { on: true, id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', handle: 'tourist', answered: true },
    };
    const fileWith = (usageCounts: 'on' | 'off'): string =>
      JSON.stringify({
        ...buildBackup({ [STORAGE_KEYS.telemetry]: stateOfAnother }, { usageCounts }, '0.1.0', NOW),
        data: { [STORAGE_KEYS.telemetry]: stateOfAnother },
      });
    expect(buildBackup({ [STORAGE_KEYS.telemetry]: stateOfAnother }, {}, '0.1.0', NOW).data).toEqual({});
    await importBackup(fileWith('on'), takeAll);
    expect((await getSettings()).usageCounts).toBe('unset');
    await importBackup(fileWith('off'), takeAll);
    expect((await getSettings()).usageCounts).toBe('off');
    await importBackup(fileWith('on'), takeAll);
    expect((await getSettings()).usageCounts).toBe('off');
    expect(await browser.storage.local.get(null)).toEqual({});
  });
});

describe('the settings of a backup that differ', () => {
  const fileWith = (settings: Record<string, unknown>): string =>
    JSON.stringify({ format: 'overclock-backup', version: 1, settings, data: { 'note:1A': { text: 'a', t: 1 } } });
  const mine = { theme: 'nord', maxRating: 2100, problemPeekWidth: 700 } as const;
  const importWith = async (settings: Record<string, unknown>, answer: boolean) => {
    const ask = vi.fn(() => Promise.resolve(answer));
    return { counts: await importBackup(fileWith(settings), ask), ask };
  };

  beforeEach(async () => {
    fakeBrowser.reset();
    await saveSettings(mine);
  });

  it('replace nothing when the person keeps theirs, and the notes come in', async () => {
    const { counts, ask } = await importWith({ theme: 'classic', maxRating: 3500, hideTags: false }, false);
    expect(ask).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(mine), { theme: 'classic', maxRating: 3500 });
    expect(counts).toMatchObject({ notes: 1, settings: 'kept' });
    expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, ...mine });
    expect(await browser.storage.local.get(null)).toHaveProperty('note:1A');
  });

  it('are taken when the person says so, also a width that goes back to the default', async () => {
    const { counts } = await importWith({ theme: 'classic', problemPeekWidth: null }, true);
    expect(counts.settings).toBe('taken');
    expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, maxRating: 2100 });
  });

  it('write nothing before the answer', async () => {
    const seen: unknown[] = [];
    await importBackup(fileWith({ theme: 'classic' }), async () => {
      seen.push(await browser.storage.local.get(null), (await getSettings()).theme);
      return true;
    });
    expect(seen).toEqual([{}, 'nord']);
  });

  it.each([
    ['the same settings', { ...DEFAULT_SETTINGS, ...mine }],
    ['no settings', {}],
    ['usage counts turned on', { usageCounts: 'on' }],
    [
      'values of a wrong type or unknown words',
      { theme: 5, maxRating: 'all', problemPeekWidth: 'wide', topBar: 3, friendsSort: 'luck', navTabs: { order: [1] } },
    ],
  ])('bring no question for a file with %s', async (_name, settings) => {
    const { counts, ask } = await importWith(settings, true);
    expect(ask).not.toHaveBeenCalled();
    expect(counts.settings).toBe('same');
    expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, ...mine });
  });

  it('change only the valid parts inside one setting', async () => {
    await saveSettings({ soundGroups: { ...DEFAULT_SETTINGS.soundGroups, hover: true, voice: false } });
    const { ask } = await importWith({ soundGroups: { verdicts: false, hover: 'loud' } }, true);
    const soundGroups = { ...DEFAULT_SETTINGS.soundGroups, verdicts: false, hover: true, voice: false };
    expect(ask).toHaveBeenCalledExactlyOnceWith(expect.anything(), { soundGroups });
    expect((await getSettings()).soundGroups).toEqual(soundGroups);
  });

  it('know the old names of the themes, also where the new one is the default', async () => {
    await saveSettings({ darkTheme: 'nord' });
    const { ask } = await importWith({ darkTheme: 'dark' }, true);
    expect(ask).toHaveBeenCalledExactlyOnceWith(expect.anything(), { darkTheme: DEFAULT_SETTINGS.darkTheme });
  });
});

describe('a backup from before the three rating modes', () => {
  it.each([
    [true, 'hidden'],
    [false, 'shown'],
  ])('restores hide rating %s as %s over the mode of this browser', async (hideRating, mode) => {
    fakeBrowser.reset();
    await saveSettings({ ratingDisplay: 'color' });
    await importBackup(
      JSON.stringify({ format: 'overclock-backup', version: 1, settings: { hideRating }, data: {} }),
      takeAll,
    );
    expect((await getSettings()).ratingDisplay).toBe(mode);
  });
});

describe('a backup from before the one rating graph', () => {
  it.each([
    ['form', 'recent', false],
    ['original', 'all', true],
    ['milestones', 'all', false],
  ])('restores the graph style %s over the choice of this browser', async (ratingGraphStyle, view, native) => {
    fakeBrowser.reset();
    await saveSettings({ ratingGraphView: view === 'all' ? 'recent' : 'all', nativeRatingGraph: !native });
    await importBackup(
      JSON.stringify({ format: 'overclock-backup', version: 1, settings: { ratingGraphStyle }, data: {} }),
      takeAll,
    );
    expect(await getSettings()).toMatchObject({ ratingGraphView: view, nativeRatingGraph: native });
  });
});

describe('a theme that got another name', () => {
  it('stays in use after the import of an older backup', async () => {
    fakeBrowser.reset();
    const settings = { theme: 'serika-dark', darkTheme: 'serika-dark' };
    await importBackup(JSON.stringify({ format: 'overclock-backup', version: 1, settings, data: {} }), takeAll);
    expect(await getSettings()).toMatchObject({ theme: 'lamplight', darkTheme: 'lamplight' });
  });
});
