import { fakeBrowser } from 'wxt/testing/fake-browser';

import { onPageEvent } from '@/platforms/codeforces/page-events';

import { commandPalette } from '.';

const CONTEST_PAGE = `<table class="problems">
  ${['A', 'B', 'C'].map((index) => `<tr><td class="id"><a>${index}</a></td><td><a>Name</a></td></tr>`).join('')}
</table>`;

describe.each(['/contest/2294', '/gym/104000', '/group/MWSDmqGsZm/contest/219158'])('the keys in %s', (base) => {
  const address = { href: '', pathname: '' };
  const listeners: Parameters<typeof document.addEventListener>[] = [];

  /** Opens `path` of the contest, presses `keys` one after another and gives the address they lead to. */
  async function placeAfter(path: string, keys: string): Promise<string> {
    address.pathname = base + path;
    await commandPalette.start(new URL(`https://codeforces.com${base}${path}`));
    for (const key of keys)
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    return address.href;
  }

  beforeEach(() => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    address.href = '';
    vi.stubGlobal('location', address);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(CONTEST_PAGE))),
    );
    document.body.innerHTML = `<div class="lang-chooser"><a href="/profile/me">me</a></div>
      <div id="sidebar"><table class="rtable"><tr><th><a href="https://codeforces.com${base}">Round</a></th></tr></table>
      <div class="roundbox"><a href="https://codeforces.com/blog/entry/1">Tutorial</a></div></div>`;
    // A page has one key map, so the one of the test before must not answer too.
    const add = document.addEventListener.bind(document);
    vi.spyOn(document, 'addEventListener').mockImplementation((...listener: Parameters<typeof add>) => {
      listeners.push(listener);
      add(...listener);
    });
  });
  afterEach(() => {
    for (const listener of listeners.splice(0)) document.removeEventListener(...listener);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ['gs', '/standings'],
    ['gf', '/standings/friends/true'],
    ['gm', '/my'],
    ['gc', ''],
  ])('%s opens the page of this contest', async (keys, place) => {
    for (const path of ['', '/problem/B', '/submit', '/my', '/standings']) {
      address.href = '';
      expect(await placeAfter(path, keys), path).toBe(base + place);
    }
  });

  it('ga opens the solutions of the problem, and ge the editorial', async () => {
    expect(await placeAfter('/problem/B', 'ga')).toBe(`${base}/status/B`);
    expect(await placeAfter('/problem/B', 'ge')).toBe('https://codeforces.com/blog/entry/1');
  });

  it.each([
    [']', 'C'],
    ['[', 'A'],
  ])('%s opens the problem beside this one', async (key, index) => {
    await placeAfter('/problem/B', key);
    await vi.waitFor(() => {
      expect(address.href).toBe(`${base}/problem/${index}`);
    });
  });

  it('s goes to the submit box of the problem', async () => {
    const focus = vi.fn();
    onPageEvent('oc-focus-editor', focus);
    await placeAfter('/problem/B', 's');
    expect(focus).toHaveBeenCalled();
  });
});
