import { fakeBrowser } from 'wxt/testing/fake-browser';

import * as queries from '@/platforms/codeforces/api/queries';

import { problemPeek } from './index';

describe('problem peek', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('ends the wait for a statement after 30 s and says what to do', async () => {
    fakeBrowser.reset();
    vi.spyOn(queries, 'getProblemset').mockRejectedValue(new Error('offline'));
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    const request = vi.fn<typeof fetch>(() => Promise.reject(new DOMException('too slow', 'TimeoutError')));
    vi.stubGlobal('fetch', request);
    document.body.innerHTML = `<table class="problems"><tr>
      <td class="id"><a href="/problemset/problem/1/A">1A</a></td>
      <td><a href="/problemset/problem/1/A">Theatre Square</a></td>
    </tr></table>`;
    await problemPeek.start(new URL('https://codeforces.com/problemset'));
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-peek-btn')).not.toBeNull();
    });
    document.querySelector<HTMLElement>('.oc-peek-btn')?.click();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('Could not load the statement');
    });
    expect(timeout).toHaveBeenCalledWith(30_000);
    expect(request.mock.calls[0]?.[1]?.signal).toBe(limit.signal);
  });
});
