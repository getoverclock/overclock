import { fakeBrowser } from 'wxt/testing/fake-browser';

import { getRatingHistory, peekContestInfo } from '@/platforms/codeforces/api/queries';

import { standingsCard } from './index';

vi.mock('@/platforms/codeforces/api/queries', async (original) => ({
  ...(await original<object>()),
  getRatingHistory: vi.fn(),
  peekContestInfo: vi.fn(),
}));
vi.mock('@/platforms/codeforces/contest-clock', async (original) => ({
  ...(await original<object>()),
  runningContestClock: () => Promise.resolve(null),
}));

const header = (handle: string): string =>
  `<div class="lang-chooser"><div><a href="/profile/${handle}">${handle}</a></div></div>`;
const participant = (rank: number, handle: string): string =>
  `<tr participantId="${String(rank)}"><td>${String(rank)}</td><td class="contestant-cell"><a class="rated-user user-red">${handle}</a></td><td>1</td><td>+</td></tr>`;
const standings = (rows: string, { status = 'Final standings', extra = '' } = {}): string =>
  `<span class="contest-status"> ${status} </span>${extra}<div class="datatable"><table class="standings">
   <tr><th>#</th><th>Who</th><th>=</th><th><a href="/contest/2294/problem/A">A</a></th></tr>${rows}</table></div>`;
const friendsPage = (rows: string, options?: { status?: string; extra?: string }): string =>
  header('me') + standings(rows, options);

const answer = vi.fn<() => Promise<Response>>();
const cardText = (): string => document.querySelector('.oc-stand')?.textContent ?? '';

async function openStandings(path = '/contest/2294/standings'): Promise<void> {
  history.replaceState(null, '', path);
  await standingsCard.start(new URL(path, 'https://codeforces.com'));
}

describe('the standings card', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.mocked(getRatingHistory).mockRejectedValue(new Error('offline'));
    vi.mocked(peekContestInfo).mockResolvedValue(null);
    sessionStorage.clear();
    vi.stubGlobal('fetch', answer);
    document.body.innerHTML = friendsPage(participant(1, 'stranger'));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    answer.mockReset();
  });

  it.each([
    ['a 503 page', () => new Response('busy', { status: 503 })],
    ['a check page sent with 200', () => new Response('<title>Just a moment...</title>')],
    ['a sign-in page', () => new Response('<form id="enterForm"></form>')],
    ['signed-out standings', () => new Response(standings(participant(1, 'stranger')))],
    [
      'a redirect',
      () => Object.defineProperty(new Response(friendsPage(participant(1, 'me'))), 'redirected', { value: true }),
    ],
    [
      'no connection',
      () => {
        throw new TypeError('offline');
      },
    ],
  ])('claims nothing on %s and offers another try', async (_, respond) => {
    answer.mockImplementationOnce(() => Promise.resolve().then(respond));
    await openStandings();
    expect(cardText()).toContain('The friends standings did not load.');
    expect(cardText()).not.toMatch(/take part|took part|stranger|#1/);

    answer.mockResolvedValueOnce(new Response(friendsPage(participant(1, 'pal') + participant(2, 'me'))));
    const retry = [...document.querySelectorAll<HTMLElement>('.oc-stand button')].find(
      (button) => button.textContent === 'Try again',
    );
    retry?.click();
    retry?.click();
    await vi.waitFor(() => {
      expect(cardText()).toContain('#2 among friends, 0 of 1 behind you');
    });
    expect(answer).toHaveBeenCalledTimes(2);
  });

  it('says that nobody took part when the final friends standings are empty', async () => {
    answer.mockResolvedValueOnce(new Response(friendsPage('')));
    await openStandings();
    expect(cardText()).toContain('You did not take part.');
    expect(cardText()).toContain('None of your friends took part.');
  });

  it.each(['Contest is running', 'Pending system testing'])(
    'says only that the user has no row, and offers no virtual contest, while the standings say "%s"',
    async (status) => {
      answer.mockResolvedValueOnce(new Response(friendsPage(participant(1, 'pal'), { status })));
      await openStandings();
      expect(document.querySelector('.oc-st-me')?.textContent).toBe('YouYou are not in the standings.');
      expect(document.querySelector('.oc-stand a[href$="/virtual"]')).toBeNull();
    },
  );

  it('offers a virtual contest to a person who missed a finished contest', async () => {
    answer.mockResolvedValueOnce(new Response(friendsPage(participant(1, 'pal'))));
    await openStandings();
    expect(document.querySelector('.oc-stand a[href$="/virtual"]')).not.toBeNull();
  });

  describe('while the stored list of contests says that the contest is finished', () => {
    const FINISHED = { value: { 2294: [7200, 1_700_000_000, 'Round', 1] } };
    const countdown = '<span class="countdown before-contest-2294-finish">01:12:40</span>';

    it.each([
      ['a page that says "Contest is running"', { status: 'Contest is running' }, false],
      ['a page that says "Pending system testing"', { status: 'Pending system testing' }, false],
      [
        'a Russian page with a countdown, as in a virtual run',
        { status: 'Идет соревнование', extra: countdown },
        false,
      ],
      ['an English page with a countdown, as in a virtual run', { extra: countdown }, false],
      ['a Russian page without a countdown', { status: 'Окончательное положение' }, true],
    ])('follows the page and not the list on %s', async (_, options, offered) => {
      vi.mocked(peekContestInfo).mockResolvedValue(FINISHED as never);
      document.body.innerHTML = friendsPage(participant(1, 'stranger'), options);
      answer.mockResolvedValueOnce(new Response(friendsPage(participant(1, 'pal'), options)));
      await openStandings();
      expect(document.querySelector('.oc-stand a[href$="/virtual"]') !== null).toBe(offered);
      expect(cardText()).toContain(offered ? 'You did not take part.' : 'You are not in the standings.');
    });
  });

  it.each([
    ['unofficial results are hidden', { extra: '<input id="showUnofficial" type="checkbox">' }],
    ['there are more pages', { extra: '<span class="page-index" pageIndex="2"></span>' }],
  ])('says only what the list shows when %s', async (_, options) => {
    answer.mockResolvedValueOnce(new Response(friendsPage('', options)));
    await openStandings();
    expect(cardText()).toContain('You are not in the friends standings.');
    expect(cardText()).toContain('The friends standings list none of your friends.');
    expect(cardText()).not.toMatch(/take part|took part/);
  });

  it('reads the friends view from the page itself', async () => {
    document.body.innerHTML = friendsPage(participant(1, 'pal') + participant(2, 'me'));
    await openStandings('/contest/2294/standings/friends/true');
    expect(cardText()).toContain('#2 among friends');
    expect(answer).not.toHaveBeenCalled();
  });
});
