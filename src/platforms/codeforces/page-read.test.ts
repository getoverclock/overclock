import { readCodeforcesPage } from './page-read';

const CHALLENGE = '<!DOCTYPE html><html><head><title>Just a moment...</title></head></html>';

describe('readCodeforcesPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const answer = (response: Response) => {
    const fetch = vi.fn(() => Promise.resolve(response));
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('sends the cookies, which the bot protection of Codeforces asks for', async () => {
    const fetch = answer(new Response('<div class="userbox">'));
    expect(await readCodeforcesPage('/profile/me', 'class="userbox', { askedBy: 'press' })).toContain('userbox');
    expect(fetch).toHaveBeenCalledWith('/profile/me', expect.objectContaining({ credentials: 'include' }));
  });

  it('takes the page when a redirect only drops the query', async () => {
    const page = Object.defineProperties(new Response('<tr class="standingsStatisticsRow">'), {
      redirected: { value: true },
      url: { value: `${location.origin}/contest/1/standings` },
    });
    answer(page);
    const read = readCodeforcesPage('/contest/1/standings?showUnofficial=false', 'standingsStatisticsRow', {
      askedBy: 'press',
    });
    await expect(read).resolves.toContain('standingsStatisticsRow');
  });

  it('gives up on a page that never comes', async () => {
    const stop = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(stop.signal);
    vi.stubGlobal('fetch', (_path: string, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('too late'));
        });
      });
    });
    const read = expect(readCodeforcesPage('/profile/me', 'class="userbox', { askedBy: 'press' })).rejects.toThrow(
      'too late',
    );
    stop.abort();
    await read;
  });

  it.each([
    ['a 403 challenge page', new Response(CHALLENGE, { status: 403 })],
    ['a challenge page sent with 200', new Response(CHALLENGE)],
    ['another success status', new Response('<div class="userbox">', { status: 203 })],
    ['a server error', new Response('<div class="userbox">', { status: 502 })],
    [
      'a redirect to another page',
      Object.defineProperties(new Response('<div class="userbox">'), {
        redirected: { value: true },
        url: { value: `${location.origin}/enter?back=%2Fprofile%2Fme` },
      }),
    ],
  ])('rejects %s', async (_, response) => {
    answer(response);
    await expect(readCodeforcesPage('/profile/me', 'class="userbox', { askedBy: 'press' })).rejects.toThrow(
      '/profile/me',
    );
  });
});
