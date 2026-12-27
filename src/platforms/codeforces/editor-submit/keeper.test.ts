import { fakeBrowser } from 'wxt/testing/fake-browser';

import { PAUSE_KEY } from '@/core/availability/pause';
import { FLAGS_KEY, type StoredFlags } from '@/core/availability/remote-flags';

import { startEditorSubmitKeeper } from './keeper';
import type { EditorLinkState, TakeAnswer, WaitingRequest } from './messages';
import { EDITOR_SUBMIT_KEY } from './options';
import type { RouterEvents } from './router-client';

interface FakeLink {
  readonly port: number;
  readonly events: RouterEvents;
  isOpen: boolean;
  takes: number;
}
const { links } = vi.hoisted(() => ({ links: [] as FakeLink[] }));
vi.mock('./router-client', () => ({
  connectToRouter: (port: number, events: RouterEvents) => {
    const link: FakeLink = { port, events, isOpen: true, takes: 0 };
    links.push(link);
    return {
      takeSubmissions: () => {
        link.takes++;
      },
      close: () => {
        link.isOpen = false;
      },
    };
  },
}));

const PROBLEM = '/contest/1932/problem/C';
const SITE = 'https://codeforces.com';
const CODE = 'int main() {}';
const ALARM = 'oc-editor-submit';
const RECEIVE_GAP_MS = 3_000;

type OnMessage = (message: unknown, sender: unknown, respond: (answer: unknown) => void) => unknown;

describe('the keeper of the connection to the editor', () => {
  let tabs: { id: number; url: string; windowId: number; lastAccessed: number }[];
  let onMessage: OnMessage | undefined;
  let told: [tabId: number, news: string][];
  let fronted: number[];
  let opened: string[];

  const openLinks = (): FakeLink[] => links.filter(({ isOpen }) => isOpen);
  const link = (): FakeLink => {
    const [open] = openLinks();
    if (!open) throw new Error('not connected');
    return open;
  };
  const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0);
  const setOptions = async (options: unknown): Promise<void> => {
    await fakeBrowser.storage.local.set({ [EDITOR_SUBMIT_KEY]: options });
    await settle();
  };
  const ring = async (): Promise<void> => {
    await fakeBrowser.alarms.onAlarm.trigger({ name: ALARM, scheduledTime: 0, persistAcrossSessions: true });
    await settle();
  };
  const ask = async (question: object, tabId = 7, path = PROBLEM): Promise<unknown> => {
    const answer = new Promise((resolve) => {
      onMessage?.(
        { type: 'oc-editor-submit', ...question },
        { tab: { id: tabId }, frameId: 0, url: SITE + path },
        resolve,
      );
    });
    await settle();
    return answer;
  };
  const waiting = (tabId = 7, path = PROBLEM): Promise<WaitingRequest | null> =>
    ask({ ask: 'request' }, tabId, path) as Promise<WaitingRequest | null>;
  const take = (id: string | undefined, tabId = 7): Promise<TakeAnswer> =>
    ask({ ask: 'take', id }, tabId) as Promise<TakeAnswer>;
  const state = (): Promise<EditorLinkState> => ask({ ask: 'state' }) as Promise<EditorLinkState>;
  const send = (sourceCode = CODE, path = PROBLEM): void => {
    link().events.onSubmitRequest({ url: SITE + path, sourceCode });
  };
  /** Sends one and waits until it was read, which a message shortly before it can delay. */
  const submit = async (sourceCode = CODE, path = PROBLEM): Promise<void> => {
    send(sourceCode, path);
    await vi.advanceTimersByTimeAsync(RECEIVE_GAP_MS);
  };
  const start = async (options: unknown = { on: true, port: 27121 }): Promise<void> => {
    await fakeBrowser.storage.local.set({ [EDITOR_SUBMIT_KEY]: options });
    startEditorSubmitKeeper();
    await settle();
  };

  beforeEach(() => {
    fakeBrowser.reset();
    vi.useFakeTimers();
    vi.setSystemTime(1_800_000_000_000);
    links.length = 0;
    told = [];
    fronted = [];
    opened = [];
    tabs = [{ id: 7, url: SITE + PROBLEM, windowId: 1, lastAccessed: 1 }];
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({
      host_permissions: [`${SITE}/*`],
      version: '1.0.0',
    } as never);
    vi.spyOn(fakeBrowser.runtime.onMessage, 'addListener').mockImplementation(((listener: OnMessage) => {
      onMessage = listener;
    }) as never);
    vi.spyOn(fakeBrowser.tabs, 'query').mockImplementation(() => Promise.resolve([...tabs]));
    vi.spyOn(fakeBrowser.tabs, 'get').mockImplementation((id: number) => {
      const tab = tabs.find((open) => open.id === id);
      return tab ? Promise.resolve(tab) : Promise.reject(new Error('No tab'));
    });
    vi.spyOn(fakeBrowser.tabs, 'create').mockImplementation((({ url }: { url: string }) => {
      opened.push(url);
      const tab = { id: 100 + opened.length, url, windowId: 1, lastAccessed: 9 };
      tabs.push(tab);
      return Promise.resolve(tab);
    }) as never);
    vi.spyOn(fakeBrowser.tabs, 'update').mockImplementation(((id: number) => {
      fronted.push(id);
      return Promise.resolve();
    }) as never);
    vi.spyOn(fakeBrowser.windows, 'update').mockResolvedValue({} as never);
    Object.assign(fakeBrowser.tabs, {
      sendMessage: (id: number, { news }: { news: string }) => {
        told.push([id, news]);
        return Promise.resolve();
      },
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('connects only while it should', () => {
    it.each([null, { on: false, port: 27121 }, { on: 'yes' }])('not with the options %o', async (options) => {
      await start(options);
      await vi.advanceTimersByTimeAsync(120_000);
      expect(links).toHaveLength(0);
      expect(await fakeBrowser.alarms.get(ALARM)).toBeUndefined();
      expect(await state()).toBe('off');
    });

    it('not without a Codeforces tab, and with one again', async () => {
      tabs = [];
      await start();
      expect(links).toHaveLength(0);
      expect(await fakeBrowser.alarms.get(ALARM)).toBeUndefined();
      expect(await state()).toBe('no-tab');
      tabs = [{ id: 7, url: SITE + PROBLEM, windowId: 1, lastAccessed: 1 }];
      await waiting();
      expect(openLinks()).toHaveLength(1);
    });

    it('not while Overclock is paused, and not when a flag switches the feature off', async () => {
      await start();
      expect(openLinks()).toHaveLength(1);
      await fakeBrowser.storage.local.set({ [PAUSE_KEY]: { until: null } });
      await settle();
      expect(openLinks()).toHaveLength(0);
      expect(await state()).toBe('stopped');
      expect(await fakeBrowser.alarms.get(ALARM)).toBeUndefined();
      await fakeBrowser.storage.local.remove(PAUSE_KEY);
      await settle();
      expect(openLinks()).toHaveLength(1);
      vi.stubEnv('OC_FLAGS_ADDRESS', 'https://flags.example/flags.json');
      const file = { notice: '', rules: [{ off: ['feature:editor-submit'], upTo: null }] };
      await fakeBrowser.storage.local.set({ [FLAGS_KEY]: { askedAt: 1, file } satisfies StoredFlags });
      await settle();
      expect(openLinks()).toHaveLength(0);
      vi.unstubAllEnvs();
    });

    it('ends with the last tab and with the switch, and moves to a new port', async () => {
      await start();
      link().events.onOpen();
      await setOptions({ on: true, port: 5000 });
      expect(openLinks().map(({ port }) => port)).toEqual([5000]);
      link().events.onOpen();
      await fakeBrowser.tabs.onRemoved.trigger(7, { windowId: 1, isWindowClosing: false });
      await settle();
      expect(openLinks()).toHaveLength(0);
      await waiting();
      expect(openLinks()).toHaveLength(1);
      await setOptions({ on: false, port: 5000 });
      expect(openLinks()).toHaveLength(0);
    });

    it('tries again after 5 s and 10 s, then with the alarm', async () => {
      await start();
      const fail = (): void => {
        const last = link();
        last.isOpen = false;
        last.events.onEnd();
      };
      fail();
      await vi.advanceTimersByTimeAsync(4_900);
      expect(links).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(100);
      expect(links).toHaveLength(2);
      fail();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(links).toHaveLength(3);
      fail();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(links).toHaveLength(3);
      await ring();
      expect(links).toHaveLength(4);
    });
  });

  it('never asks for the submissions by itself, only for the person', async () => {
    await start();
    link().events.onOpen();
    link().events.onStatus(false);
    expect(await state()).toBe('elsewhere');
    await submit();
    await ring();
    expect(link().takes).toBe(0);
    await ask({ ask: 'use' });
    expect(link().takes).toBe(1);
  });

  describe('the request that waits', () => {
    it('goes to the open page of its problem and to no other tab or page', async () => {
      tabs.push({ id: 8, url: `${SITE}/contests`, windowId: 1, lastAccessed: 5 });
      await start();
      await submit();
      expect(told).toEqual([[7, 'changed']]);
      expect(fronted).toEqual([7]);
      expect(opened).toEqual([]);
      expect(await waiting()).toMatchObject({ code: CODE, key: '1932C' });
      expect(await waiting(8, '/contests')).toBeNull();
      expect(await waiting(7, '/contest/1932/problem/D')).toBeNull();
    });

    it('opens its page when none is open, and at most one page every 10 seconds', async () => {
      tabs = [{ id: 8, url: `${SITE}/contests`, windowId: 1, lastAccessed: 5 }];
      await start();
      await submit();
      expect(opened).toEqual([SITE + PROBLEM]);
      await ask({ ask: 'cancel', id: (await waiting(101))?.id }, 101);
      await submit(CODE, '/contest/1932/problem/D');
      expect(opened).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(10_000);
      await submit(CODE, '/contest/1932/problem/D');
      expect(opened).toHaveLength(2);
    });

    describe('gets one tab and the focus once for every answer of the person', () => {
      const OTHER = '/contest/1850/problem/B';
      beforeEach(() => {
        tabs = [{ id: 8, url: `${SITE}/contests`, windowId: 1, lastAccessed: 5 }];
      });

      it('in a flood of 50 for many problems', async () => {
        await start();
        for (let sent = 0; sent < 50; sent++) {
          send(`code ${String(sent)}`, sent % 2 ? `/contest/${String(1000 + sent)}/problem/A` : PROBLEM);
          await vi.advanceTimersByTimeAsync(700);
        }
        await vi.advanceTimersByTimeAsync(60_000);
        expect(opened).toEqual([SITE + PROBLEM]);
        expect(fronted).toEqual([101]);
        expect((await waiting(101))?.key).toBe('1932C');
      });

      it('and other code leaves the card, which names it, and its press as they are', async () => {
        await start();
        await submit();
        const shown = await waiting(101);
        told = [];
        await submit(CODE, OTHER);
        await submit(CODE, OTHER);
        expect(await waiting(101)).toEqual({ ...shown, passedOver: '1850B' });
        expect(told).toEqual([[101, 'changed']]);
        expect(await take(shown?.id, 101)).toEqual({ taken: true });
        await vi.advanceTimersByTimeAsync(10_000);
        await submit(CODE, OTHER);
        expect(opened).toEqual([SITE + PROBLEM, SITE + OTHER]);
        expect(fronted).toEqual([101, 102]);
        expect(await waiting(102, OTHER)).not.toHaveProperty('passedOver');
      });

      it('and newer code for the same problem takes no focus and leaves the press time to work', async () => {
        await start();
        send('first');
        await settle();
        for (let sent = 0; sent < 10; sent++) send(`newer ${String(sent)}`);
        await vi.advanceTimersByTimeAsync(RECEIVE_GAP_MS - 100);
        const first = await waiting(101);
        expect(first?.code).toBe('first');
        await vi.advanceTimersByTimeAsync(100);
        expect(await waiting(101)).toMatchObject({ code: 'newer 9' });
        expect(opened).toHaveLength(1);
        expect(fronted).toEqual([101]);
      });

      it.each(['no-box', 'expiry'])('also after %s, which is no answer, until the tab closes', async (end) => {
        await start();
        link().events.onOpen();
        await submit();
        if (end === 'no-box') await ask({ ask: 'no-box', id: (await waiting(101))?.id }, 101);
        else await vi.advanceTimersByTimeAsync(10 * 60_000);
        expect(await waiting(101)).toBeNull();
        told = [];
        await vi.advanceTimersByTimeAsync(10_000);
        await submit(CODE, OTHER);
        await submit();
        expect(opened).toHaveLength(1);
        expect(fronted).toEqual([101]);
        expect(told).toEqual([
          [101, 'refused'],
          [101, 'changed'],
        ]);
        tabs = tabs.filter(({ id }) => id !== 101);
        await fakeBrowser.tabs.onRemoved.trigger(101, { windowId: 1, isWindowClosing: false });
        await settle();
        await submit(CODE, OTHER);
        expect(opened).toEqual([SITE + PROBLEM, SITE + OTHER]);
      });

      it('and says where the card waits when another Codeforces page is in front', async () => {
        await start();
        await submit();
        tabs = tabs.map((tab) => (tab.id === 8 ? { ...tab, lastAccessed: 20 } : tab));
        told = [];
        await submit('newer');
        expect(told).toEqual([
          [101, 'changed'],
          [8, 'refused'],
        ]);
      });
    });

    it.each<[string, Record<string, unknown>]>([
      ['the switch', { [EDITOR_SUBMIT_KEY]: { on: false, port: 27121 } }],
      ['a pause', { [PAUSE_KEY]: { until: null } }],
    ])('is gone at once with %s, also in a flood and behind a step that hangs', async (_name, items) => {
      await start();
      send('shown');
      await settle();
      const open = link();
      const query = vi.mocked(fakeBrowser.tabs.query);
      const go = Promise.withResolvers<undefined>();
      query.mockImplementation(async () => {
        await go.promise;
        return [...tabs] as never;
      });
      fronted = [];
      told = [];
      for (let sent = 0; sent < 50; sent++) send(`code ${String(sent)}`);
      await vi.advanceTimersByTimeAsync(RECEIVE_GAP_MS);
      send('late');
      expect(open.isOpen).toBe(true);
      await fakeBrowser.storage.local.set(items);
      await settle();
      expect(open.isOpen).toBe(false);
      go.resolve(undefined);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(await waiting()).toBeNull();
      expect(told).toEqual([]);
      expect(fronted).toEqual([]);
      expect(openLinks()).toHaveLength(0);
    });

    it('is one: a newer one takes the place of the older one', async () => {
      await start();
      await submit('first');
      const first = await waiting();
      await submit('second');
      expect(await waiting()).toMatchObject({ code: 'second' });
      expect(await take(first?.id)).toEqual({ taken: false, gone: true });
    });

    it('can be used once, in its own tab', async () => {
      await start();
      await submit();
      const request = await waiting();
      expect(await take(request?.id, 8)).toEqual({ taken: false, gone: true });
      expect(await take(request?.id)).toEqual({ taken: true });
      expect(await take(request?.id)).toEqual({ taken: false, gone: true });
      expect(await waiting()).toBeNull();
    });

    it('waits until 10 seconds after the last one, also after the worker started again', async () => {
      await start();
      await submit();
      await take((await waiting())?.id);
      await submit('next');
      const next = await waiting();
      await vi.advanceTimersByTimeAsync(4_000 - RECEIVE_GAP_MS);
      startEditorSubmitKeeper();
      await settle();
      expect(await take(next?.id)).toEqual({ taken: false, waitMs: 6_000 });
      await vi.advanceTimersByTimeAsync(6_000);
      expect(await take(next?.id)).toEqual({ taken: true });
    });

    it('is dropped after 10 minutes, with Cancel, with its tab and with the switch', async () => {
      tabs.push({ id: 8, url: `${SITE}/contests`, windowId: 1, lastAccessed: 5 });
      await start();
      link().events.onOpen();
      await submit();
      const old = await waiting();
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(await take(old?.id)).toEqual({ taken: false, gone: true });

      await submit();
      await ask({ ask: 'cancel', id: (await waiting())?.id });
      expect(await waiting()).toBeNull();

      await submit();
      await fakeBrowser.tabs.onRemoved.trigger(7, { windowId: 1, isWindowClosing: false });
      await settle();
      expect(await waiting()).toBeNull();

      await submit();
      const last = await waiting();
      await setOptions({ on: false, port: 27121 });
      expect(await take(last?.id)).toEqual({ taken: false, gone: true });
    });

    it('is not kept where a page could read it', async () => {
      await start();
      await submit('secret code');
      expect(JSON.stringify(await fakeBrowser.storage.local.get())).not.toContain('secret code');
    });
  });

  it('says why a submission is refused, and not more often than every 3 seconds', async () => {
    await start();
    link().events.onSubmitRequest({ url: 'https://example.org/', sourceCode: CODE });
    link().events.onSubmitRequest({ url: 'https://example.org/', sourceCode: CODE });
    await vi.advanceTimersByTimeAsync(RECEIVE_GAP_MS - 100);
    expect(told).toEqual([[7, 'refused']]);
    link().events.onSubmitRequest({ url: 'https://example.org/', sourceCode: CODE });
    await vi.advanceTimersByTimeAsync(100);
    expect(told).toHaveLength(2);
    expect(opened).toEqual([]);
    expect(await waiting()).toBeNull();
  });
});
