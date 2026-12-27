import { fakeBrowser } from 'wxt/testing/fake-browser';

const { isExtensionGone } = vi.hoisted(() => ({ isExtensionGone: vi.fn(() => false) }));
vi.mock('@/core/features/extension-context', () => ({ isExtensionGone }));

import {
  deleteExpiredKeptComments,
  deleteKeptComments,
  dropKeptComment,
  keepComment,
  keepWhileLeaving,
  KEPT_COMMENTS_MS,
  type KeptComment,
  keptCommentId,
  MAX_KEPT_COMMENT_LENGTH,
  MAX_OLDER_COMMENTS,
  readKeptComments,
  setAside,
} from './kept-comments';
import { STORAGE_KEYS } from './storage-keys';

const NOW = new Date('2026-12-25T10:00:00Z').getTime();
const PAGE = '/blog/entry/1';
let tab = '';
let visits = 0;
const LONG = 'A text that is clearly longer than thirty characters.';

function comment(text: string, patch: Partial<KeptComment> = {}): KeptComment {
  const { page = PAGE, place = 'new' } = patch;
  const id = keptCommentId(page, place);
  return { id, page, place, label: 'New comment', text, locale: 'en', at: Date.now(), tab, ...patch };
}
const texts = async (): Promise<{ current: string[]; older: string[] }> => {
  const { current, older } = await readKeptComments();
  return { current: Object.values(current).map(({ text }) => text), older: older.map(({ text }) => text) };
};
const storedKeys = async (): Promise<string[]> => Object.keys(await fakeBrowser.storage.local.get(null));

describe('kept comments', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    sessionStorage.clear();
    // Each test is a new visit of the page, as the memory of the last write is per visit.
    tab = `a${String(++visits)}`;
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('keeps one text for each place, and an empty one removes it', async () => {
    expect(await keepComment(comment('one'))).toBe(true);
    await keepComment(comment('one more'));
    await keepComment(comment('answer', { place: '77' }));
    expect(await texts()).toEqual({ current: ['one more', 'answer'], older: [] });
    await keepComment(comment(' \n'));
    expect(await texts()).toEqual({ current: ['answer'], older: [] });
  });

  it('loses no text when many tabs save or close at the same moment', async () => {
    const tabs = Array.from({ length: 6 }, (_, at) => String(at));
    await Promise.all(
      tabs.map((at) =>
        (Number(at) % 2 ? keepComment : keepWhileLeaving)(comment(`text ${at}`, { place: at, tab: `t${at}` })),
      ),
    );
    expect((await texts()).current.toSorted()).toEqual(tabs.map((at) => `text ${at}`));
  });

  it('keeps the texts of two tabs in one place, and shows each tab its own', async () => {
    await Promise.all([
      keepWhileLeaving(comment('of this tab', { at: NOW - 1 })),
      keepWhileLeaving(comment('of the other', { tab: 'b' })),
    ]);
    expect(await texts()).toEqual({ current: ['of the other'], older: ['of this tab'] });
    const id = keptCommentId(PAGE, 'new');
    expect((await readKeptComments(tab)).current[id]?.text).toBe('of this tab');
    expect((await readKeptComments('b')).current[id]?.text).toBe('of the other');
  });

  it('keeps the last words of a page that closes after the extension was updated, before any write ends', async () => {
    isExtensionGone.mockReturnValue(true);
    const set = vi.spyOn(fakeBrowser.storage.local, 'set').mockReturnValue(new Promise(() => undefined) as never);
    void keepWhileLeaving(comment('last words'));
    // The page is gone here: nothing after a wait would run.
    expect(Object.values(sessionStorage).join()).toContain('last words');
    isExtensionGone.mockReturnValue(false);
    set.mockRestore();
    expect((await texts()).current).toEqual(['last words']);
  });

  it('shows a text only to the person who wrote it, and removes none of another person', async () => {
    const id = keptCommentId(PAGE, 'new');
    await keepComment(comment('Words of A, and more.', { handle: 'A', tab: 'a' }));
    await keepComment(comment('Words of A', { handle: 'B', tab: 'b' }));
    for (let n = 0; n < MAX_OLDER_COMMENTS; n += 1)
      await setAside(comment(`B ${String(n)}.`, { handle: 'B', tab: 'b', place: String(n) }));
    await deleteExpiredKeptComments();
    const ofA = await readKeptComments('later', 'A');
    expect(Object.values(ofA.current).map(({ text }) => text)).toEqual(['Words of A, and more.']);
    expect(ofA.older).toEqual([]);
    expect((await readKeptComments('later', 'B')).current[id]?.text).toBe('Words of A');
    await dropKeptComment(id, 'a');
    expect((await readKeptComments('later', 'B')).current[id]?.text).toBe('Words of A');
  });

  it('gives a text of an older build to the first account that reads it, and to no other', async () => {
    const id = keptCommentId(PAGE, 'new');
    await keepComment(comment('Of an older build'));
    expect((await readKeptComments('later', '')).current[id]?.text).toBe('Of an older build');
    expect((await readKeptComments('later', 'A')).current[id]?.text).toBe('Of an older build');
    expect((await readKeptComments('later', 'B')).current).toEqual({});
    expect((await readKeptComments('later', 'A')).current[id]?.text).toBe('Of an older build');
  });

  it('replaces the record of an earlier visit that this one goes on with', async () => {
    const earlier = comment('helo', { tab: 'earlier' });
    await keepComment(earlier);
    await keepComment(comment('hello'), earlier);
    expect(await texts()).toEqual({ current: ['hello'], older: [] });
    expect(await storedKeys()).toHaveLength(1);
  });

  it('leaves the record of an earlier visit whose tab wrote on', async () => {
    const earlier = comment('helo', { tab: 'earlier' });
    await keepComment(earlier);
    await keepComment(comment('helo from there', { tab: 'earlier' }));
    vi.setSystemTime(NOW + 1);
    await keepComment(comment('hello'), earlier);
    expect((await texts()).older).toEqual(['helo from there']);
  });

  it('puts a long text aside when less than half of it is left', async () => {
    await keepComment(comment(LONG));
    await keepComment(comment(LONG.slice(0, 40)));
    expect((await texts()).older).toEqual([]);
    await keepComment(comment('A'));
    expect(await texts()).toEqual({ current: ['A'], older: [LONG.slice(0, 40)] });
    await keepComment(comment(''));
    expect(await texts()).toEqual({ current: [], older: [LONG.slice(0, 40)] });
  });

  it('puts a long text of an earlier visit aside when little of it is left', async () => {
    const earlier = comment(LONG, { tab: 'earlier' });
    await keepComment(earlier);
    await keepComment(comment('B'), earlier);
    expect(await texts()).toEqual({ current: ['B'], older: [LONG] });
  });

  it('hides a text that a newer one of its place goes on with', async () => {
    await keepComment(comment('hello', { at: NOW - 1 }));
    await keepComment(comment('hello world', { tab: 'b' }));
    expect(await texts()).toEqual({ current: ['hello world'], older: [] });
  });

  it('does not fill the older texts with each step of two tabs that write in one place', async () => {
    for (const end of [1, 2, 3, 4]) {
      vi.setSystemTime(NOW + end);
      await keepComment(comment('abcd'.slice(0, end)));
      await keepComment(comment('wxyz'.slice(0, end), { tab: 'b' }));
    }
    const { current, older } = await texts();
    expect([...current, ...older].toSorted()).toEqual(['abcd', 'wxyz']);
  });

  it('ends after 30 days, in every part', async () => {
    const old = { at: NOW - KEPT_COMMENTS_MS };
    const youngKey = STORAGE_KEYS.olderComment('young');
    await fakeBrowser.storage.local.set({
      [STORAGE_KEYS.keptComment(tab, keptCommentId(PAGE, 'new'))]: comment('old', old),
      [youngKey]: comment('young', { at: old.at + 1 }),
      [STORAGE_KEYS.olderComment('old')]: comment('old too', old),
      'note:4A': 'stays',
    });
    expect(await texts()).toEqual({ current: [], older: ['young'] });
    await deleteExpiredKeptComments();
    expect(await storedKeys()).toEqual([youngKey, 'note:4A']);
    vi.setSystemTime(NOW + 1);
    await deleteExpiredKeptComments();
    expect(await storedKeys()).toEqual(['note:4A']);
  });

  it('writes nothing in the daily cleanup while nothing was ever kept', async () => {
    await deleteExpiredKeptComments();
    expect(await storedKeys()).toEqual([]);
  });

  it('counts a time ahead of the clock as now', async () => {
    await keepComment(comment('later', { at: NOW + KEPT_COMMENTS_MS }));
    expect((await readKeptComments()).current[keptCommentId(PAGE, 'new')]?.at).toBe(NOW);
  });

  describe('a page that is left', () => {
    it('writes once, at once, without a read', () => {
      const get = vi.spyOn(fakeBrowser.storage.local, 'get');
      const set = vi.spyOn(fakeBrowser.storage.local, 'set');
      void keepWhileLeaving(comment('bye'));
      expect(set).toHaveBeenCalledOnce();
      expect(get).not.toHaveBeenCalled();
    });

    it('wins over a save that started earlier and ends later', async () => {
      await keepWhileLeaving(comment('newest'));
      await keepComment(comment('new', { at: NOW - 5 }));
      expect(await texts()).toEqual({ current: ['newest'], older: [] });
    });

    it('puts a long text aside when little of it is left', async () => {
      await keepComment(comment(LONG));
      await keepWhileLeaving(comment('A'));
      expect(await texts()).toEqual({ current: ['A'], older: [LONG] });
    });
  });

  it('forgets a posted text and the copies it holds, and no other', async () => {
    await keepComment(comment('part', { tab: 'b' }));
    await keepComment(comment('something else', { tab: 'c', at: NOW - 1 }));
    await keepComment(comment('part and the rest'));
    await keepComment(comment('part', { place: '5' }));
    await dropKeptComment(keptCommentId(PAGE, 'new'), tab);
    expect((await texts()).current.toSorted()).toEqual(['part', 'something else']);
    await dropKeptComment(keptCommentId(PAGE, 'new'), tab);
    expect((await texts()).current.toSorted()).toEqual(['part', 'something else']);
  });

  it('sets a text aside, with the stored one when it has other words', async () => {
    await keepComment(comment('stored', { at: NOW - 5 }));
    expect(await setAside(comment('shown'))).toBe(true);
    expect(await texts()).toEqual({ current: [], older: ['shown', 'stored'] });
  });

  it('sets every text of the place aside, so none comes back into the thread', async () => {
    await keepComment(comment('of another tab', { tab: `${tab}b`, at: NOW - 5 }));
    await keepComment(comment('mine'));
    await setAside(comment('mine'));
    expect(await texts()).toEqual({ current: [], older: ['mine', 'of another tab'] });
  });

  it('holds 20 older texts, newest first, no text twice, and never drops the one just set aside', async () => {
    for (let n = 1; n <= MAX_OLDER_COMMENTS + 2; n++) {
      await setAside(comment(`text ${String(n)}.`, { place: String(n), at: NOW - 1000 + n }));
    }
    await setAside(comment('text 22.', { place: 'again' }));
    let { older } = await texts();
    expect(older).toHaveLength(MAX_OLDER_COMMENTS);
    expect(older.slice(0, 2)).toEqual(['text 22.', 'text 21.']);
    await setAside(comment('from last week', { place: 'w', at: NOW - 7 * 24 * 60 * 60_000 }));
    ({ older } = await texts());
    expect(older).toHaveLength(MAX_OLDER_COMMENTS);
    expect(older.at(-1)).toBe('from last week');
  });

  it('refuses a text over the limit and says so, and the stored one stays', async () => {
    await keepComment(comment('fine'));
    const tooLong = comment('x'.repeat(MAX_KEPT_COMMENT_LENGTH + 1));
    expect(await Promise.all([keepComment(tooLong), setAside(tooLong), keepWhileLeaving(tooLong)])).toEqual([
      false,
      false,
      false,
    ]);
    expect((await texts()).current).toEqual(['fine']);
    expect(await keepComment(comment('x'.repeat(MAX_KEPT_COMMENT_LENGTH)))).toBe(true);
  });

  it('says when the browser does not store it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValue(new Error('full'));
    expect(await keepComment(comment('text'))).toBe(false);
    expect(await keepWhileLeaving(comment('text'))).toBe(false);
  });

  it.each([
    ['a word', 'broken'],
    ['a list', [1, 2]],
    ['null', null],
    ['a wrong shape', { text: 5 }],
    ['an id that is not its place', { ...comment('a'), id: 'x' }],
    ['a time that is no number', { ...comment('a'), at: 'now' }],
  ])('drops %s in the storage, and the next save works', async (_, broken) => {
    const key = STORAGE_KEYS.keptComment(tab, keptCommentId(PAGE, 'new'));
    await fakeBrowser.storage.local.set({ [key]: broken, [STORAGE_KEYS.olderComment('x')]: broken });
    expect(await texts()).toEqual({ current: [], older: [] });
    expect(await keepComment(comment('good'))).toBe(true);
    expect((await texts()).current).toEqual(['good']);
    await deleteExpiredKeptComments();
    expect(await storedKeys()).toEqual([key]);
  });

  it('deletes everything', async () => {
    await keepComment(comment('one'));
    await setAside(comment('two', { place: '5' }));
    await keepWhileLeaving(comment('three'));
    await deleteKeptComments();
    expect(await storedKeys()).toEqual([]);
  });
});

describe('a comment that is written after the extension was updated', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    sessionStorage.clear();
    tab = `u${String(++visits)}`;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const loseExtension = () =>
    vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValue(new Error('Extension context invalidated.'));

  it.each([
    ['saved while writing', keepComment],
    ['saved on leaving', keepWhileLeaving],
  ])('is there again after the reload when it was %s', async (_, keep) => {
    await keepComment(comment('before', { at: Date.now() - 1 }));
    const lost = loseExtension();
    expect(await keep(comment('before and after'))).toBe(false);
    lost.mockRestore();
    expect(await texts()).toEqual({ current: ['before and after'], older: [] });
    expect(sessionStorage).toHaveLength(0);
  });

  it('belongs to its writer also when another account reloads the page', async () => {
    const lost = loseExtension();
    const ofA = comment('Words of A', { handle: 'A', sent: ['5'], sentPrints: ['print of A'] });
    await keepWhileLeaving(ofA);
    lost.mockRestore();
    const { id } = ofA;
    expect(await readKeptComments('later', 'B')).toEqual({ current: {}, older: [] });
    await keepComment(comment('Words of B', { handle: 'B', tab: 'b' }));
    expect((await readKeptComments('later', 'B')).current[id]?.text).toBe('Words of B');
    expect((await readKeptComments('later', 'A')).current[id]).toMatchObject({
      text: 'Words of A',
      sentPrints: ['print of A'],
    });
  });

  it('goes to the Drafts list when a copy of the tab comes back after a newer text', async () => {
    const lost = loseExtension();
    await keepWhileLeaving(comment('older words', { at: Date.now() - 2 }));
    lost.mockRestore();
    const copy = Object.entries(sessionStorage) as [string, string][];
    const { current } = await readKeptComments('first', '');
    const [before] = Object.values(current);
    await keepComment(comment('quite another text', { tab: 'first', at: Date.now() }), before);
    for (const [key, text] of copy) sessionStorage.setItem(key, text);
    expect(await texts()).toEqual({ current: ['quite another text'], older: ['older words'] });
  });

  it('does not come back over a newer text or after Delete all', async () => {
    const lost = loseExtension();
    await keepComment(comment('old'));
    lost.mockRestore();
    await keepComment(comment('newer', { at: Date.now() + 1 }));
    expect((await texts()).current).toEqual(['newer']);
    const lostAgain = loseExtension();
    await keepComment(comment('posted', { at: Date.now() + 2 }));
    lostAgain.mockRestore();
    await deleteKeptComments();
    expect(await texts()).toEqual({ current: [], older: [] });
  });
});
