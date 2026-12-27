import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import type * as RequestPace from './request-pace';
import type { AskedBy } from './request-pace';

type Pace = typeof RequestPace;

const START = Date.parse('2026-12-25T12:00:00Z');
const SRC = join(import.meta.dirname, '../..');

let sent: { readonly url: string; readonly at: number }[];
let respond: (url: string) => Promise<Response>;

/** A new copy of the module is a new tab: the same storage and server, its own memory. */
async function openTab(): Promise<Pace> {
  vi.resetModules();
  return import('./request-pace');
}
const ask = (tab: Pace, url: string, askedBy: AskedBy): Promise<string> =>
  tab.askCodeforces(url, { askedBy }, (response) => response.text());
const refusal = (status: number, headers: Record<string, string> = {}): Response =>
  new Response('<title>Just a moment...</title>', { status, headers });
const atOf = (url: string): number | undefined => sent.find((request) => request.url === url)?.at;

/** Exclusive locks of all tabs of one host, and the list of those that are held. */
function sharedLocks(): Pick<LockManager, 'request' | 'query'> {
  const held = new Set<string>();
  const lines = new Map<string, Promise<unknown>>();
  const request = (name: string, ...rest: unknown[]): Promise<unknown> => {
    const run = rest.at(-1) as (lock: object | null) => unknown;
    if ((rest[0] as LockOptions).ifAvailable && held.has(name)) return Promise.resolve(run(null));
    const turn = (lines.get(name) ?? Promise.resolve()).then(async () => {
      held.add(name);
      try {
        return await run({ name });
      } finally {
        held.delete(name);
      }
    });
    lines.set(
      name,
      turn.catch(() => undefined),
    );
    return turn;
  };
  return {
    request,
    query: () => Promise.resolve({ held: [...held].map((name) => ({ name, mode: 'exclusive' })), pending: [] }),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  localStorage.clear();
  Object.defineProperty(navigator, 'locks', { configurable: true, value: sharedLocks() });
  sent = [];
  respond = () => Promise.resolve(new Response('answer'));
  vi.stubGlobal('fetch', (url: string) => {
    sent.push({ url, at: Date.now() - START });
    return respond(url);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'locks');
});

describe('a page that Codeforces does not have', () => {
  const status = (tab: Pace, askedBy: AskedBy): Promise<number> =>
    tab.askCodeforces('/gone', { askedBy }, (response) => Promise.resolve(response.status));

  it('is asked for once in 5 minutes by a page, or at each press, and lets nothing rest', async () => {
    const [first, second] = [await openTab(), await openTab()];
    respond = () => Promise.resolve(new Response('', { status: 404 }));
    await expect(status(first, 'view')).resolves.toBe(404);
    await expect(status(first, 'view')).resolves.toBe(404);
    await expect(status(first, 'background')).resolves.toBe(404);
    expect(sent).toHaveLength(1);
    expect(second.restLeftMs('page', 'background')).toBe(0);
    await status(first, 'press');
    expect(sent).toHaveLength(2);
    await status(second, 'view');
    expect(sent).toHaveLength(3);
    vi.setSystemTime(START + 5 * 60_000);
    await status(first, 'view');
    expect(sent).toHaveLength(4);
  });
});

describe('the background requests of all tabs', () => {
  it.each([
    ['with Web Locks', true],
    ['without Web Locks', false],
  ])('leave one at a time and 3 s or more apart, %s', async (_name, hasLocks) => {
    if (!hasLocks) Reflect.deleteProperty(navigator, 'locks');
    const tabs = hasLocks ? [await openTab(), await openTab(), await openTab()] : [await openTab()];
    const all = Promise.all(
      tabs.flatMap((tab, i) => [1, 2, 3].map((k) => ask(tab, `/${String(i)}-${String(k)}`, 'background'))),
    );
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await all;
    expect(sent).toHaveLength(tabs.length * 3);
    for (const [i, { at }] of sent.entries()) if (i) expect(at - sent[i - 1]!.at).toBeGreaterThanOrEqual(3000);
  });

  it('ask once after an error, and wait twice as long after each one, 5 minutes at most', async () => {
    const tab = await openTab();
    respond = () => Promise.resolve(refusal(503));
    const all = Promise.all(Array.from({ length: 10 }, (_, k) => ask(tab, `/${String(k)}`, 'background')));
    await vi.advanceTimersByTimeAsync(3_600_000);
    await all;
    const gaps = sent.slice(1).map(({ at }, i) => at - sent[i]!.at);
    expect(sent.map(({ url }) => url)).toEqual(Array.from({ length: 10 }, (_, k) => `/${String(k)}`));
    expect(gaps).toEqual([3, 6, 12, 24, 48, 96, 192, 300, 300].map((seconds) => seconds * 1000));
  });

  it.each([
    ['seconds', '90'],
    ['a date', new Date(START + 90_000).toUTCString()],
  ])('wait for the time that Codeforces names in %s, in every tab', async (_name, value) => {
    const [first, second] = [await openTab(), await openTab()];
    respond = () => Promise.resolve(refusal(429, { 'retry-after': value }));
    await ask(first, '/first', 'background');
    respond = () => Promise.resolve(new Response('answer'));
    const next = ask(second, '/second', 'background');
    await vi.advanceTimersByTimeAsync(89_000);
    expect(sent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5000);
    await next;
    expect(atOf('/second')).toBeGreaterThanOrEqual(90_000);
  });

  it('count the errors from one again after an hour without any', async () => {
    const tab = await openTab();
    for (let k = 0; k < 8; k++) tab.noteFailure('page');
    expect(tab.restLeftMs('page', 'background')).toBe(300_000);
    vi.setSystemTime(START + 3_600_000);
    tab.noteFailure('page');
    expect(tab.restLeftMs('page', 'background')).toBe(3000);
  });

  it('go on at the usual pace after a good answer', async () => {
    const tab = await openTab();
    respond = (url) => Promise.resolve(url === '/1' ? refusal(503) : new Response('answer'));
    const all = Promise.all(['/1', '/2', '/3'].map((url) => ask(tab, url, 'background')));
    await vi.advanceTimersByTimeAsync(20_000);
    await all;
    expect(sent.map(({ at }) => at)).toEqual([0, 3000, 6000]);
  });

  it('wait until the requests of the page on the screen are answered', async () => {
    const tab = await openTab();
    let finish: (() => void) | undefined;
    const view = tab.asWorkOfView(() => new Promise<void>((resolve) => (finish = resolve)));
    const later = ask(tab, '/later', 'background');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sent).toEqual([]);
    finish?.();
    await view;
    await vi.advanceTimersByTimeAsync(6000);
    await later;
    expect(atOf('/later')).toBeGreaterThanOrEqual(13_000);
  });

  it('let a search go first that the person started, and one tab searches at a time', async () => {
    const [searching, other] = [await openTab(), await openTab()];
    const search = searching.searchForPerson(async () => {
      for (const url of ['/s1', '/s2', '/s3'])
        await searching.askCodeforces(url, { askedBy: 'background', isForSearch: true }, (response) => response.text());
      return 'found';
    });
    await vi.advanceTimersByTimeAsync(0);
    const refresh = ask(other, '/refresh', 'background');
    expect(await other.searchForPerson(() => Promise.resolve('found'))).toBeNull();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await search).toBe('found');
    await refresh;
    expect(sent.map(({ url }) => url)).toEqual(['/s1', '/s2', '/s3', '/refresh']);
    expect(atOf('/s3')).toBe(6000);
  });

  it('end a search at once when the bot protection refused, so the person hears of it', async () => {
    const tab = await openTab();
    tab.noteFailure('page', refusal(403));
    const read = tab.askCodeforces('/s', { askedBy: 'background', isForSearch: true }, (response) => response.text());
    await expect(read).rejects.toThrow('busy');
    expect(sent).toEqual([]);
  });

  it('are dropped while they wait, and ask nothing when the caller has changed its mind', async () => {
    const tab = await openTab();
    await ask(tab, '/first', 'background');
    const stop = new AbortController();
    const dropped = expect(
      tab.askCodeforces('/dropped', { askedBy: 'background', signal: stop.signal }, () => Promise.resolve()),
    ).rejects.toThrow();
    const refused = expect(
      tab.askCodeforces(
        '/refused',
        { askedBy: 'background', beforeSend: () => Promise.reject(new Error('a contest runs')) },
        () => Promise.resolve(),
      ),
    ).rejects.toThrow('a contest runs');
    stop.abort();
    await vi.advanceTimersByTimeAsync(10_000);
    await dropped;
    await refused;
    expect(sent).toHaveLength(1);
  });

  it('wait one gap at most after the clock was set back', async () => {
    const tab = await openTab();
    await ask(tab, '/1', 'background');
    vi.setSystemTime(START - 3_600_000);
    const next = ask(tab, '/2', 'background');
    await vi.advanceTimersByTimeAsync(3000);
    await next;
    expect(sent).toHaveLength(2);
    tab.noteFailure('page', refusal(503, { 'retry-after': '20' }));
    vi.setSystemTime(Date.now() - 3_600_000);
    expect(tab.restLeftMs('page', 'background')).toBe(20_000);
    vi.setSystemTime(Date.now() + 5000);
    expect(tab.restLeftMs('page', 'background')).toBe(15_000);
  });
});

describe('what a person waits for', () => {
  const failOften = async (tab: Pace, times: number): Promise<void> => {
    for (let k = 0; k < times; k++) tab.noteFailure('page', refusal(503));
    await Promise.resolve();
  };

  it('leaves at once after a press, also while everything else rests', async () => {
    const tab = await openTab();
    tab.noteFailure('page', refusal(429, { 'retry-after': '3600' }));
    void ask(tab, '/data/submit', 'press');
    void tab.fetchNow('/data/customtest');
    expect(sent.map(({ at }) => at)).toEqual([0, 0]);
  });

  it('asks for a verdict without a rest, unless Codeforces names a time', async () => {
    const tab = await openTab();
    await failOften(tab, 5);
    await ask(tab, '/my', 'verdict');
    expect(atOf('/my')).toBe(0);
    tab.noteFailure('page', refusal(429, { 'retry-after': '10' }));
    const named = ask(tab, '/named', 'verdict');
    await vi.advanceTimersByTimeAsync(10_000);
    await named;
    expect(atOf('/named')).toBe(10_000);
  });

  it('waits 12 s at most for a page on the screen, and hears at once of a longer time that Codeforces names', async () => {
    const tab = await openTab();
    await failOften(tab, 8);
    const view = ask(tab, '/view', 'view');
    await vi.advanceTimersByTimeAsync(12_000);
    await view;
    expect(atOf('/view')).toBe(12_000);
    tab.noteFailure('page', refusal(503, { 'retry-after': '600' }));
    await expect(ask(tab, '/later', 'view')).rejects.toThrow('busy');
    expect(sent).toHaveLength(1);
  });

  it('asks nothing for the page on the screen right after the bot protection refused', async () => {
    const tab = await openTab();
    respond = () => Promise.resolve(refusal(403));
    await ask(tab, '/first', 'view');
    await expect(ask(tab, '/second', 'view')).rejects.toThrow('busy');
    expect(sent).toHaveLength(1);
  });

  it('does not rest because the person left a page before its answers came', async () => {
    const tab = await openTab();
    window.dispatchEvent(new Event('pagehide'));
    tab.noteFailure('page');
    expect(tab.restLeftMs('page', 'background')).toBe(0);
  });

  it('keeps the photos, the API and the pages apart', async () => {
    const tab = await openTab();
    tab.noteFailure('picture');
    expect(tab.restLeftMs('page', 'view')).toBe(0);
    expect(tab.restLeftMs('api', 'view')).toBe(0);
  });
});

/** Files that ask somebody else than Codeforces, or a file of the package. Each address stands beside its reason. */
const ASKS_ELSEWHERE: Readonly<Record<string, string>> = {
  'core/availability/flags-keeper.ts': 'the flags file on the site of Overclock',
  'platforms/codeforces/home-marks/drawing-loader.ts': 'a file of the package',
  'platforms/codeforces/pictures/pack-keeper.ts': 'a file of the package',
  'platforms/codeforces/pictures/pack-store.ts': 'the picture packs on GitHub, and files of the package',
  'telemetry/usage-counts.ts': 'the counts of Overclock',
  'platforms/codeforces/editor-submit/router-client.ts': 'the editor on this computer',
};
const GATE = ['platforms/codeforces/request-pace.ts', 'platforms/codeforces/api/client.ts'];

describe('every request to Codeforces', () => {
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .map((file) => ({ file: relative(SRC, join(SRC, file)), text: readFileSync(join(SRC, file), 'utf8') }));
  const REQUEST =
    /(?:(?<![\w.])|\b(?:window|globalThis|self)\.)fetch\((?!\s*extensionUrl\()|\bnew (?:XMLHttpRequest|EventSource|WebSocket)\b|\bsendBeacon\(|\$\.(?:ajax|get|post|getJSON)\(/;

  it('goes through the shared pace, and a new reader must name who asks', () => {
    const own = files.filter(({ text }) => REQUEST.test(text)).map(({ file }) => file);
    expect(own.toSorted()).toEqual([...GATE, ...Object.keys(ASKS_ELSEWHERE)].toSorted());
  });

  it('leaves without a pace only from these files, each after a press or inside a turn', () => {
    const immediate = files.filter(({ file, text }) => /\bfetchNow\b/.test(text) && !GATE.includes(file));
    expect(immediate.map(({ file }) => file.replace('platforms/codeforces/', '')).toSorted()).toEqual([
      // The Save button. Its daily read stands inside a turn of the background.
      'api/favourites.ts',
      // The button that adds or removes a friend.
      'components/user-handle/friend-request.ts',
      // Run samples and Custom test, and the reads of their result.
      'features/problem-page/sample-runner.ts',
      // Submit.
      'features/problem-page/submit-panel.ts',
      // Letters typed into a search box.
      'people/handle-lookup.ts',
      // "View test" and the code of a submission.
      'submission-source.ts',
    ]);
  });

  it('is never sent again by the reader itself: only these files ask in a loop for the same thing', () => {
    const readers = files.filter(({ text }) => /\b(?:callApi|readCodeforcesPage|askCodeforces|fetchNow)\(/.test(text));
    const repeats = readers.filter(({ text }) => /\bfor \(;;\)|\bwhile \(|\bsetInterval\(/.test(text));
    expect(repeats.map(({ file }) => file.replace('platforms/codeforces/', '')).toSorted()).toEqual([
      // Looks for a submit without a clear answer, every 5 seconds and for 20 at most.
      'features/problem-page/find-sent-submission.ts',
      // Only the clock on the button.
      'features/problem-page/submit-panel.ts',
      // Follows a submission until its verdict, with longer rests after each failure.
      'live-poller.ts',
      'request-pace.ts',
      // Another page of the list each time, 4 at most.
      'skin/adapters/ratings/find-my-row.ts',
    ]);
  });
});
