import { fakeBrowser } from 'wxt/testing/fake-browser';

import { STORAGE_KEYS } from '../storage-keys';
import type { PersonCard } from './people-store';
import { loadWriterCards } from './writer-cards';

const { callApi } = vi.hoisted(() => ({ callApi: vi.fn() }));
vi.mock('../api/client', async (original) => ({ ...(await original<object>()), callApi }));

const DAY_MS = 86_400_000;
const PHOTO = 'https://userpic.codeforces.org/1/avatar/x.jpg';

async function load(...handles: string[]): Promise<ReadonlyMap<string, PersonCard>[]> {
  const shown: ReadonlyMap<string, PersonCard>[] = [];
  await loadWriterCards('me', handles, (cards) => shown.push(new Map(cards)));
  return shown;
}

/** The handles of each request so far. */
const asked = (): string[] => callApi.mock.calls.map((call) => (call[1] as { handles: string }).handles);
const fail = (): void => {
  callApi.mockRejectedValueOnce(new Error('Codeforces is down'));
};

describe('writers cache', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 20) });
    callApi.mockReset().mockImplementation((_method: string, { handles }: { handles: string }) => {
      const batch = handles.split(';');
      const gone = batch.find((handle) => handle.startsWith('gone'));
      return gone
        ? Promise.reject(new Error(`handles: User with handle ${gone} not found`))
        : Promise.resolve(batch.map((handle) => ({ handle, firstName: 'Ann', avatar: PHOTO })));
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks for all writers in one request and shows the answer', async () => {
    const [cards] = await load('Ada', 'bo');
    expect(asked()).toEqual(['Ada;bo']);
    expect([...(cards?.keys() ?? [])]).toEqual(['ada', 'bo']);
    expect(cards?.get('ada')).toMatchObject({ name: 'Ann', avatar: PHOTO });
  });

  it('asks nothing on a second visit, and only for new writers after that', async () => {
    await load('Ada');
    expect(await load('Ada')).toHaveLength(1);
    await load('ada', 'Cy');
    expect(asked()).toEqual(['Ada', 'Cy']);
  });

  it('shows the others when 4 handles are unknown, and asks for none of them again for a day', async () => {
    const handles = ['gone1', 'gone2', 'gone3', 'gone4', 'Ada'];
    expect((await load(...handles)).at(-1)?.has('ada')).toBe(true);
    const requests = asked().length;
    await load(...handles);
    expect(asked()).toHaveLength(requests);
    vi.setSystemTime(Date.now() + DAY_MS);
    await load(...handles);
    expect(asked().length).toBeGreaterThan(requests);
  });

  it('shows what it has at once and refreshes it after 7 days', async () => {
    await load('Ada');
    vi.setSystemTime(Date.now() + 8 * DAY_MS);
    expect(await load('Ada')).toHaveLength(2);
    expect(asked()).toHaveLength(2);
  });

  it('asks for no writer for a day after a failed request and keeps the cards it had', async () => {
    await load('Ada');
    vi.setSystemTime(Date.now() + 8 * DAY_MS);
    fail();
    const shown = await load('Ada');
    expect(shown.at(-1)?.get('ada')?.avatar).toBe(PHOTO);
    await load('Ada', 'new');
    expect(asked()).toHaveLength(2);
    vi.setSystemTime(Date.now() + DAY_MS);
    await load('Ada', 'new');
    expect(asked().at(-1)).toBe('Ada;new');
  });

  it('neither uses nor keeps a writer 30 days after the answer, also when later requests failed', async () => {
    await load('Ada');
    vi.setSystemTime(Date.now() + 29 * DAY_MS);
    fail();
    expect((await load('Ada')).at(-1)?.has('ada')).toBe(true);
    vi.setSystemTime(Date.now() + 2 * DAY_MS);
    fail();
    expect((await load('Ada')).at(-1)?.has('ada')).toBe(false);
    vi.setSystemTime(Date.now() + 31 * DAY_MS);
    await load('bo');
    const stored = await fakeBrowser.storage.local.get(STORAGE_KEYS.writerCards);
    expect(stored[STORAGE_KEYS.writerCards]).toHaveProperty('writers', { bo: expect.anything() as unknown });
  });
});
