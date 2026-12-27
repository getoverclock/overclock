import '@@/tools/test-setup/popover-methods';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { cached } from '@/core/storage/cache';
import { getUsersInfo } from '@/platforms/codeforces/api/queries';
import type { User } from '@/platforms/codeforces/api/types';
import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import type { PeopleDocument } from '@/platforms/codeforces/people/people-store';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

import { type CommandPalette, createCommandPalette } from './palette';

const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.oc-palette__item')];
const texts = (): string[] => rows().map((row) => row.textContent);
const type = (text: string): void => {
  const field = document.querySelector<HTMLInputElement>('.oc-palette input');
  if (!field) throw new Error('The palette is closed');
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true }));
};
const ANSWERS: Readonly<Record<string, User>> = {
  Quokka_Lab: {
    handle: 'Quokka_Lab',
    firstName: 'Ann',
    lastName: 'Quo',
    rating: 1700,
    avatar: 'https://userpic/q.jpg',
  },
  quokka_two: { handle: 'quokka_two', rating: 1200 },
  other: { handle: 'other' },
  me: { handle: 'me' },
  quokka_far: { handle: 'quokka_far', rating: 1600 },
};

describe('details of the people rows', () => {
  let asked: string[];
  let palette: CommandPalette | undefined;
  let clock = Date.parse('2027-01-01T00:00:00Z');

  beforeEach(async () => {
    fakeBrowser.reset();
    vi.useFakeTimers({ now: (clock += 24 * 60 * 60_000) });
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    asked = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.startsWith('/data/handles')) return Promise.resolve(new Response(''));
        if (!url.startsWith('/api/user.info')) return Promise.reject(new Error('offline'));
        const handles = new URLSearchParams(url.split('?')[1]).get('handles') ?? '';
        asked.push(handles);
        const result = handles.split(';').map((handle) => ANSWERS[handle]);
        return Promise.resolve(Response.json({ status: 'OK', result }));
      }),
    );
    await cached('problemset', 60_000, () => Promise.resolve([]));
    await cached('contests', 60_000, () => Promise.resolve({}));
    await cached('upcoming', 60_000, () => Promise.resolve([]));
    document.body.innerHTML =
      '<div class="lang-chooser"><a href="/profile/me">me</a><a href="/x/logout">Logout</a></div>';
    await friendStore.start('me', ['Quokka_Lab', 'quokka_two', 'other']);
  });

  afterEach(async () => {
    if (palette?.isOpen()) palette.toggle();
    await friendStore.start('');
    localStorage.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  async function open(): Promise<void> {
    palette = createCommandPalette({ kind: 'other' });
    const shown = palette.show();
    await vi.advanceTimersByTimeAsync(2000);
    await shown;
  }

  it('come with one request after the typing stops, and no row moves', async () => {
    await open();
    for (const text of ['quo', 'quok', 'quokk']) {
      type(text);
      await vi.advanceTimersByTimeAsync(100);
    }
    const people = (): string[] => texts().filter((text) => !text.startsWith('Searching'));
    const before = people();
    expect(before.join('|')).toMatch(/Quokka_Lab.*quokka_two/);
    expect(asked).toEqual([]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(asked).toEqual(['Quokka_Lab;quokka_two']);
    expect(texts()[0]).toContain('Ann Quo');
    expect(rows()[0]?.querySelector('img')?.src).toBe('https://userpic/q.jpg');
    expect(people()).toHaveLength(before.length);
    expect(texts()[1]).toContain('quokka_two');
    const stored = await fakeBrowser.storage.local.get<Record<string, PeopleDocument>>(STORAGE_KEYS.people);
    expect(stored[STORAGE_KEYS.people]?.people.quokka_lab).toMatchObject({ name: 'Ann Quo', rating: 1700 });
    type('ann quo');
    expect(texts()[0]).toContain('Quokka_Lab');
    await vi.advanceTimersByTimeAsync(3000);
    expect(asked).toHaveLength(1);
  });

  it('of a friend and of the strangers of a slow handle search come with one request', async () => {
    const answer = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (!url.startsWith('/data/handles')) return answer(url);
        await new Promise((resolve) => setTimeout(resolve, 900));
        return new Response(
          'quokka_far|quokka_far|<span title="Expert quokka_far" class="rated-user user-blue">quokka_far</span>',
        );
      }),
    );
    await open();
    type('quokk');
    await vi.advanceTimersByTimeAsync(6000);
    expect(asked).toEqual(['Quokka_Lab;quokka_two;quokka_far']);
  });

  it('of a friend come with the daily refresh that is on its way, and nobody is asked for twice', async () => {
    const answer = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/')) await new Promise((resolve) => setTimeout(resolve, 600));
        return answer(url);
      }),
    );
    // The cache in memory still holds the people of the tests before under "me".
    document.body.innerHTML =
      '<div class="lang-chooser"><a href="/profile/you">you</a><a href="/x/logout">Logout</a></div>';
    await friendStore.start('you', ['Quokka_Lab', 'quokka_two', 'other']);
    await open();
    type('quokk');
    await vi.advanceTimersByTimeAsync(100);
    void getUsersInfo(['Quokka_Lab', 'other', 'me']);
    await vi.advanceTimersByTimeAsync(1000);
    expect(texts()[0]).toContain('Ann Quo');
    await vi.advanceTimersByTimeAsync(5000);
    expect(asked).toEqual(['Quokka_Lab;other;me', 'quokka_two']);
  });

  it('are not asked for once the palette is closed', async () => {
    await open();
    type('quokk');
    await vi.advanceTimersByTimeAsync(200);
    palette?.toggle();
    await vi.advanceTimersByTimeAsync(5000);
    expect(asked).toEqual([]);
  });

  it('are asked for again only a minute after a request that failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.startsWith('/api/user.info')) asked.push(url);
        return Promise.resolve(Response.json({ status: 'FAILED', comment: 'Internal error' }));
      }),
    );
    await open();
    type('quokk');
    await vi.advanceTimersByTimeAsync(5000);
    type('quokka');
    await vi.advanceTimersByTimeAsync(5000);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(60_000);
    type('quokk');
    await vi.advanceTimersByTimeAsync(5000);
    expect(asked).toHaveLength(2);
  });
});
