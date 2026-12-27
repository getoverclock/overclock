// @vitest-environment node
import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { usableFlagsAddress } from './flags-address';
import { askForFlags, startRemoteFlags } from './flags-keeper';
import { FLAGS_KEY, type StoredFlags } from './remote-flags';

const HOUR = 3_600_000;
const GOOD = '{"v":1,"rules":[{"off":["skin"]}]}';
const isKnown = (name: string): boolean => name === 'skin';
// The set-up of the tests replaces `fetch` before each test; this server is on this machine.
const realFetch = globalThis.fetch;

const stored = async (): Promise<StoredFlags | undefined> =>
  (await fakeBrowser.storage.local.get<Record<string, StoredFlags | undefined>>(FLAGS_KEY))[FLAGS_KEY];
const offNow = async (): Promise<unknown> => (await stored())?.file?.rules[0]?.off;
const nextAsk = async (): Promise<number | undefined> =>
  (await fakeBrowser.alarms.get('oc-remote-flags'))?.scheduledTime;

describe('remote flags keeper', () => {
  let server: Server;
  let address = '';
  let requests: { method?: string | undefined; url?: string | undefined; headers: IncomingHttpHeaders }[] = [];
  let answer: (response: ServerResponse) => void = () => undefined;

  beforeAll(async () => {
    server = createServer((request, response) => {
      requests.push({ method: request.method, url: request.url, headers: request.headers });
      answer(response);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    address = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/flags.json`;
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  beforeEach(() => {
    fakeBrowser.reset();
    requests = [];
    answer = (response) => response.end(GOOD);
    globalThis.fetch = realFetch;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('asks for nothing, reads no storage and sets no alarm without an address', async () => {
    const read = vi.spyOn(fakeBrowser.storage.local, 'get');
    startRemoteFlags(isKnown);
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install', temporary: false } as never);
    expect(requests).toEqual([]);
    expect(read).not.toHaveBeenCalled();
    expect(await fakeBrowser.alarms.getAll()).toEqual([]);
    read.mockRestore();
  });

  it('asks once for the start and the install together, with nothing about the person', async () => {
    vi.stubEnv('OC_FLAGS_ADDRESS', address);
    startRemoteFlags(isKnown);
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install', temporary: false } as never);
    await vi.waitFor(async () => {
      expect(await offNow()).toEqual(['skin']);
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe('GET');
    expect(requests[0]?.url).toBe('/flags.json');
    const { cookie, referer, authorization, origin } = requests[0]?.headers ?? {};
    expect([cookie, referer, authorization, origin]).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('asks with no cookie, no cache, no page address and no redirect', async () => {
    const fetched = vi.fn<(address: string, init: RequestInit) => Promise<Response>>(() =>
      Promise.resolve(new Response(GOOD)),
    );
    globalThis.fetch = fetched as never;
    await askForFlags('https://flags.example/flags.json', isKnown);
    const [asked, init] = fetched.mock.calls[0] ?? [];
    expect(asked).toBe('https://flags.example/flags.json');
    const { signal, ...rest } = init ?? {};
    expect(rest).toEqual({
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    });
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it('asks at most once per 3 hours, also when the first request failed or the worker starts again', async () => {
    const now = Date.now();
    vi.useFakeTimers({ now, toFake: ['Date'] });
    answer = (response) => response.destroy();
    await expect(askForFlags(address, isKnown)).rejects.toThrow();
    expect(await nextAsk()).toBe(now + 3 * HOUR);
    vi.setSystemTime(now + 3 * HOUR - 1);
    await askForFlags(address, isKnown);
    expect(requests).toHaveLength(1);
    expect(await nextAsk()).toBe(now + 3 * HOUR);
    vi.setSystemTime(now + 3 * HOUR);
    answer = (response) => response.end(GOOD);
    await askForFlags(address, isKnown);
    expect(requests).toHaveLength(2);
    expect(await nextAsk()).toBe(now + 6 * HOUR);
  });

  it('asks again when the last request lies in the future, after a wrong clock', async () => {
    await fakeBrowser.storage.local.set({ [FLAGS_KEY]: { askedAt: Date.now() + 1000 * HOUR, file: null } });
    await askForFlags(address, isKnown);
    expect(requests).toHaveLength(1);
  });

  it.each<[string, (response: ServerResponse) => void]>([
    ['an error page', (response) => response.writeHead(500).end(GOOD)],
    ['a missing file', (response) => response.writeHead(404).end('<h1>404</h1>')],
    ['bad JSON', (response) => response.end('{')],
    ['an empty answer', (response) => response.writeHead(204).end()],
    ['a file over 4 KB', (response) => response.end(GOOD + ' '.repeat(4097))],
    ['a file that never ends', (response) => void stream(response)],
    ['a redirect', (response) => response.writeHead(302, { location: '/other.json' }).end()],
  ])('keeps the last good file after %s', async (_, bad) => {
    await askForFlags(address, isKnown);
    const { file } = (await stored())!;
    await fakeBrowser.storage.local.set({ [FLAGS_KEY]: { askedAt: 0, file } });
    answer = bad;
    await askForFlags(address, isKnown).catch(() => undefined);
    expect(await offNow()).toEqual(['skin']);
    expect(requests).toHaveLength(2);
  });

  it('takes a file with no rules as the end of every flag', async () => {
    await askForFlags(address, isKnown);
    await fakeBrowser.storage.local.set({ [FLAGS_KEY]: { ...(await stored()), askedAt: 0 } });
    answer = (response) => response.end('{"v":1,"rules":[]}');
    await askForFlags(address, isKnown);
    expect((await stored())?.file).toEqual({ notice: '', rules: [] });
  });
});

/** Sends spaces until the reader goes away. */
async function stream(response: ServerResponse): Promise<void> {
  while (!response.destroyed && response.writable) {
    response.write(' '.repeat(1024));
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

describe('usableFlagsAddress', () => {
  it('takes https only, never Codeforces, and this machine in a development build', () => {
    expect(usableFlagsAddress('https://flags.example/a.json')).toBe('https://flags.example/a.json');
    expect(usableFlagsAddress('http://127.0.0.1:9/a.json')).toBe('http://127.0.0.1:9/a.json');
    for (const refused of [
      '',
      'flags.json',
      'http://flags.example/a.json',
      'https://codeforces.com/a.json',
      'https://m1.codeforces.com/a.json',
      'https://codeforces.org/a.json',
      'https://name:word@flags.example/a.json',
      'data:application/json,{}',
      'javascript:alert(1)',
    ]) {
      expect(usableFlagsAddress(refused), refused).toBeNull();
    }
    vi.stubEnv('DEV', false);
    expect(usableFlagsAddress('http://127.0.0.1:9/a.json')).toBeNull();
    vi.unstubAllEnvs();
  });
});
