import { fakeBrowser } from 'wxt/testing/fake-browser';

import { el } from '@/core/dom/create-element';
import { cacheStorageKey } from '@/core/storage/cache';
import { stopLivePoller } from '@/platforms/codeforces/live-poller';
import { trackSubmission } from '@/platforms/codeforces/live-submissions';
import { rememberRoundTimes } from '@/platforms/codeforces/round-times';

import { liveVerdict } from './index';

vi.mock('@/platforms/codeforces/api/client', () => ({ callApi: vi.fn(() => new Promise(() => undefined)) }));

const NOW = Date.UTC(2026, 11, 25, 12);
const RUNNING = `<div id="sidebar"><table class="rtable"><tr><td><span class="contest-state-phase">Contest is running</span>
  <span class="countdown before-contest-2294-finish">01:18:56</span></td></tr></table></div>`;
const FINISHED = `<div id="sidebar"><table class="rtable"><tr><td><span class="contest-state-phase">Finished</span></td></tr></table></div>`;

/** A judged row, as the status pages of Codeforces have it. */
const row = (contestId: number): string => `<tr data-submission-id="${String(contestId)}1">
  <td><a href="/contest/${String(contestId)}/problem/A">A</a></td>
  <td class="status-verdict-cell" waiting="false"><span class="submissionVerdictWrapper" submissionid="${String(contestId)}1"
  submissionverdict="WRONG_ANSWER"><span class="verdict-rejected">Wrong answer on test <span class="verdict-format-judged">2</span></span></span></td></tr>`;

async function open(path: string, aside: string, contests: readonly number[]): Promise<void> {
  history.replaceState(null, '', path);
  document.body.innerHTML = `<div class="lang-chooser"><a href="/profile/me">me</a></div>${aside}
    <div class="datatable"><table>${contests.map(row).join('')}</table></div><div id="footer"></div>`;
  void liveVerdict.start(new URL(path, 'https://codeforces.com'));
  await vi.advanceTimersByTimeAsync(300);
}
const contestsWithButton = (): (string | undefined)[] =>
  [...document.querySelectorAll('.oc-show-test')].map((button) => button.closest('tr')?.dataset.submissionId);
const pillButton = (): Element | null => document.querySelector('.oc-live-view');

describe('the button for a failed test', () => {
  beforeEach(async () => {
    Object.defineProperty(navigator, 'locks', {
      value: { request: (_name: string, ...rest: unknown[]) => Promise.resolve().then(rest.at(-1) as () => unknown) },
      configurable: true,
    });
    vi.useFakeTimers({ now: NOW });
    fakeBrowser.reset();
    localStorage.clear();
    const start = NOW / 1000 - 3600;
    await fakeBrowser.storage.local.set({
      [cacheStorageKey('contests')]: { t: NOW, v: { 2294: [7200, start, 'Runs', 0], 2290: [7200, 1, 'Over', 1] } },
    });
  });
  afterEach(async () => {
    // The end of the table stops the watch on its rows, which would else go on in the next test.
    document.body.append(el('div', { id: 'footer' }));
    await vi.advanceTimersByTimeAsync(0);
    stopLivePoller();
    vi.clearAllTimers();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    Reflect.deleteProperty(navigator, 'locks');
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('is not in My submissions while the round runs, and is there after it', async () => {
    await open('/contest/2294/my', RUNNING, [2294]);
    expect(contestsWithButton()).toEqual([]);
    vi.setSystemTime(NOW + 2 * 3_600_000);
    await open('/contest/2294/my', FINISHED, [2294]);
    expect(contestsWithButton()).toEqual(['22941']);
  });

  it('is only at the contests that are over in a list of many contests', async () => {
    await open('/submissions/me', '', [2294, 2290]);
    expect(contestsWithButton()).toEqual(['22901']);
  });

  it('waits for the first contest list in a list of many contests', async () => {
    const list = await fakeBrowser.storage.local.get();
    await fakeBrowser.storage.local.clear();
    await open('/submissions/me', '', [2294, 2290]);
    expect(contestsWithButton()).toEqual([]);
    await fakeBrowser.storage.local.set(list);
    await vi.advanceTimersByTimeAsync(0);
    expect(contestsWithButton()).toEqual(['22901']);
  });

  it('comes without a contest list when none was stored in time, because Codeforces decides then', async () => {
    await fakeBrowser.storage.local.clear();
    await open('/submissions/me', '', [2294, 2290]);
    await vi.advanceTimersByTimeAsync(9000);
    expect(contestsWithButton()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(contestsWithButton()).toEqual(['22941', '22901']);
  });

  /** Storage does not answer, and the parser delivers the judged rows one by one: a round that runs and one that is over. */
  async function parseRowsBeforeStorageAnswers(path: string, aside: string): Promise<void> {
    vi.spyOn(fakeBrowser.storage.local, 'get').mockImplementation(() => new Promise<never>(() => undefined));
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    history.replaceState(null, '', path);
    document.body.innerHTML = `<div class="lang-chooser"><a href="/profile/me">me</a></div>${aside}
      <div class="datatable"><table><tbody></tbody></table></div>`;
    void liveVerdict.start(new URL(path, 'https://codeforces.com'));
    for (const contestId of [2294, 2290]) {
      const line = el('tr', { 'data-submission-id': `${String(contestId)}1` });
      document.querySelector('tbody')?.append(line);
      line.append(
        el('td', {}, [el('a', { href: `/contest/${String(contestId)}/problem/A` }, 'A')]),
        el('td', { class: 'status-verdict-cell' }, [
          el(
            'span',
            {
              class: 'submissionVerdictWrapper',
              submissionid: `${String(contestId)}1`,
              submissionverdict: 'WRONG_ANSWER',
            },
            'Wrong answer on test 2',
          ),
        ]),
        el('td', {}),
      );
      await vi.advanceTimersByTimeAsync(0);
    }
  }

  it('comes with its row while storage does not answer, only at the contest that is over', async () => {
    rememberRoundTimes({ 2294: [7200, NOW / 1000 - 3600, 'Runs', 0] }, NOW);
    await parseRowsBeforeStorageAnswers('/submissions/me', '');
    expect(contestsWithButton()).toEqual(['22901']);
  });

  it('waits for storage in a list of many contests without a copy of the round times', async () => {
    await parseRowsBeforeStorageAnswers('/submissions/me', '');
    expect(contestsWithButton()).toEqual([]);
  });

  it('comes with its row in a finished contest without a copy, because the page tells its state', async () => {
    await parseRowsBeforeStorageAnswers('/contest/2290/status', FINISHED);
    expect(contestsWithButton()).toEqual(['22901']);
  });

  it('is not in the pill until the round is over, also on a page of nothing', async () => {
    await trackSubmission({
      id: 7,
      key: '2294A',
      cid: 2294,
      handle: 'me',
      verdict: 'WRONG_ANSWER',
      passed: 1,
      doneAt: NOW,
      roundEndsAt: NOW + 60_000,
    });
    await open('/', '', []);
    expect(document.querySelector('.oc-live-pill')).not.toBeNull();
    expect(pillButton()).toBeNull();
    vi.setSystemTime(NOW + 61_000);
    await open('/', '', []);
    expect(pillButton()).not.toBeNull();
  });

  it('is not in the pill when the page says that the round was made longer', async () => {
    await trackSubmission({
      id: 7,
      key: '2294A',
      cid: 2294,
      handle: 'me',
      verdict: 'WRONG_ANSWER',
      passed: 1,
      doneAt: NOW,
      roundEndsAt: NOW - 1,
    });
    await open('/contest/2294', RUNNING, []);
    expect(document.querySelector('.oc-live-pill')).not.toBeNull();
    expect(pillButton()).toBeNull();
  });
});
