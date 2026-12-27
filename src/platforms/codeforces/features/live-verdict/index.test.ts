import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ContentScriptContext } from 'wxt/utils/content-script-context';

import { el } from '@/core/dom/create-element';
import { OutsideTextError } from '@/core/features/error-log';
import { isExtensionGone, watchExtensionContext } from '@/core/features/extension-context';
import { callApi } from '@/platforms/codeforces/api/client';
import type { Submission } from '@/platforms/codeforces/api/types';
import { stopLivePoller } from '@/platforms/codeforces/live-poller';
import { readLiveState, trackSubmission, updateLiveState } from '@/platforms/codeforces/live-submissions';
import { rememberRoundTimes } from '@/platforms/codeforces/round-times';

import { liveVerdict } from './index';

vi.mock('@/platforms/codeforces/api/client', () => ({ callApi: vi.fn() }));

const judged = (id: number, verdict: string): Submission =>
  ({
    id,
    verdict,
    passedTestCount: 3,
    timeConsumedMillis: 15,
    memoryConsumedBytes: 0,
    problem: { contestId: 2294, index: 'A', name: 'Domino String' },
  }) as unknown as Submission;

/** An answer of the API that comes `afterMs` after the call was sent. */
function answerIn(afterMs: number, answer: readonly Submission[] | Error): void {
  vi.mocked(callApi).mockImplementationOnce(((_method: string, _params: object, options?: { onSent?: () => void }) => {
    options?.onSent?.();
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        if (answer instanceof Error) reject(answer);
        else resolve(answer);
      }, afterMs);
    });
  }) as unknown as typeof callApi);
}

const calls = (): number => vi.mocked(callApi).mock.calls.length;
const verdictOf = async (id: number): Promise<string | undefined> => (await readLiveState()).subs[String(id)]?.verdict;

/** One tab: every lock is free. happy-dom has no Web Locks. */
const freeLocks = {
  request: (_name: string, ...rest: unknown[]) => Promise.resolve().then(rest.at(-1) as () => unknown),
};

describe('the live verdict poll', () => {
  beforeEach(async () => {
    Object.defineProperty(navigator, 'locks', { value: freeLocks, configurable: true });
    vi.useFakeTimers();
    fakeBrowser.reset();
    vi.mocked(callApi).mockReset();
    vi.mocked(callApi).mockImplementation(() => new Promise(() => undefined));
    document.body.innerHTML = '<div class="lang-chooser"><a href="/profile/me">me</a></div>';
    await trackSubmission({ handle: 'me', id: 1, key: '2294A', cid: 2294 });
  });
  afterEach(() => {
    stopLivePoller();
    vi.clearAllTimers();
    Reflect.deleteProperty(navigator, 'locks');
    vi.useRealTimers();
  });

  it('asks every 2.5 seconds while Codeforces answers, and shows the verdict with the answer', async () => {
    answerIn(300, [judged(1, 'TESTING')]);
    answerIn(300, [judged(1, 'TESTING')]);
    answerIn(300, [judged(1, 'OK')]);
    await liveVerdict.start(new URL('https://codeforces.com/'));
    await vi.advanceTimersByTimeAsync(100);
    expect(calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(2500);
    expect(calls()).toBe(2);
    await vi.advanceTimersByTimeAsync(2500);
    expect(calls()).toBe(3);
    await vi.advanceTimersByTimeAsync(300);
    expect(await verdictOf(1)).toBe('OK');
  });

  describe('with a notice of Codeforces', () => {
    // What a notice said stays known for the life of the page, so each test follows its own submission.
    let id = 100;
    beforeEach(async () => {
      id++;
      await updateLiveState((state) => {
        state.subs = {};
      });
      await trackSubmission({ handle: 'me', id, key: '2294A', cid: 2294 });
    });
    const notify = async (text: string): Promise<void> => {
      if (!document.querySelector('#jGrowl')) document.body.append(el('div', { id: 'jGrowl' }));
      document
        .querySelector('#jGrowl')
        ?.append(el('div', { class: 'jGrowl-notification' }, el('div', { class: 'message' }, text)));
      await vi.advanceTimersByTimeAsync(1);
    };
    const pill = (): Element | null => document.querySelector(`.oc-live-pill[data-id="${id}"]`);
    const pillText = (): string | null | undefined => pill()?.querySelector('.oc-toast__title')?.textContent;

    it('shows its verdict at once, stores nothing, and asks in place of the next poll', async () => {
      for (let i = 0; i < 9; i++) answerIn(100, [{ ...judged(id, 'TESTING'), passedTestCount: 1 }]);
      await liveVerdict.start(new URL('https://codeforces.com/'));
      await vi.advanceTimersByTimeAsync(500);
      expect(pillText()).toBe('Running on test 2');
      await notify('Wrong answer on test 2');
      expect(pillText()).toBe('Wrong answer on test 2');
      expect(pill()?.className).toContain('oc-toast--bad');
      expect(pill()?.querySelector('.oc-live-view')).toBeNull();
      expect((await readLiveState()).subs[String(id)]).toMatchObject({ verdict: 'TESTING', passed: 1 });
      expect((await readLiveState()).subs[String(id)]?.doneAt).toBeUndefined();
      expect(calls()).toBe(1);
      await vi.advanceTimersByTimeAsync(1650);
      expect(calls()).toBe(2);
      await vi.advanceTimersByTimeAsync(2700);
      expect(calls()).toBe(2);
      expect(pillText()).toBe('Wrong answer on test 2');
      await vi.advanceTimersByTimeAsync(300);
      expect(calls()).toBe(3);
    });

    it('only asks after "Pretests passed", and does nothing after an announcement', async () => {
      for (let i = 0; i < 9; i++) answerIn(100, [judged(id, 'TESTING')]);
      await liveVerdict.start(new URL('https://codeforces.com/'));
      await vi.advanceTimersByTimeAsync(500);
      await notify('Accepted solutions are published now');
      await vi.advanceTimersByTimeAsync(1800);
      expect(calls()).toBe(1);
      await vi.advanceTimersByTimeAsync(300);
      expect(calls()).toBe(2);
      await notify('Pretests passed');
      expect(pillText()).toBe('Running on test 4');
      await vi.advanceTimersByTimeAsync(2150);
      expect(calls()).toBe(3);
    });

    it('asks nothing from a hidden tab', async () => {
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      await liveVerdict.start(new URL('https://codeforces.com/'));
      await vi.advanceTimersByTimeAsync(500);
      const before = calls();
      await notify('Wrong answer on test 9');
      await vi.advanceTimersByTimeAsync(1800);
      expect(calls()).toBe(before);
      visibility.mockRestore();
    });
  });

  it('has one poll in flight, however long the answer takes, and rests as long after it', async () => {
    answerIn(20_000, [judged(1, 'TESTING')]);
    answerIn(300, [judged(1, 'TESTING')]);
    await liveVerdict.start(new URL('https://codeforces.com/'));
    await vi.advanceTimersByTimeAsync(39_000);
    expect(calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls()).toBe(2);
    await vi.advanceTimersByTimeAsync(2500);
    expect(calls()).toBe(3);
  });

  it('asks again at once after an answer that took a little longer than one interval', async () => {
    answerIn(3000, [judged(1, 'TESTING')]);
    await liveVerdict.start(new URL('https://codeforces.com/'));
    await vi.advanceTimersByTimeAsync(3200);
    expect(calls()).toBe(2);
  });

  it('asks less often while Codeforces fails, and as before after a good answer', async () => {
    for (let i = 0; i < 3; i++) answerIn(100, new Error('busy'));
    for (let i = 0; i < 9; i++) answerIn(100, [judged(1, 'TESTING')]);
    await liveVerdict.start(new URL('https://codeforces.com/'));
    await vi.advanceTimersByTimeAsync(4900);
    expect(calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(calls()).toBe(2);
    await vi.advanceTimersByTimeAsync(9000);
    expect(calls()).toBe(2);
    await vi.advanceTimersByTimeAsync(35_000);
    const afterRecovery = calls();
    expect(afterRecovery).toBeGreaterThanOrEqual(4);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls()).toBe(afterRecovery + 2);
  });

  it('saves a verdict before it asks for the submissions that the first answer does not list', async () => {
    await trackSubmission({ handle: 'me', id: 2, key: '102001A', cid: 102001 });
    answerIn(100, [judged(1, 'OK')]);
    await liveVerdict.start(new URL('https://codeforces.com/'));
    await vi.advanceTimersByTimeAsync(200);
    expect(calls()).toBe(2);
    expect(await verdictOf(1)).toBe('OK');
  });

  it('keeps its rhythm when Codeforces refuses one contest', async () => {
    await trackSubmission({ handle: 'me', id: 2, key: '102001A', cid: 102001 });
    answerIn(100, [judged(1, 'TESTING')]);
    answerIn(100, new OutsideTextError('contestId: not found'));
    await liveVerdict.start(new URL('https://codeforces.com/'));
    await vi.advanceTimersByTimeAsync(2700);
    expect(calls()).toBe(3);
  });

  it('reads the own list of a contest that the API refuses, at least 3 seconds after the call before it', async () => {
    const root = '/group/abc/contest/7';
    await trackSubmission({ handle: 'me', id: 2, key: '7A', cid: 7, base: root, listPage: `${root}/my` });
    vi.mocked(callApi).mockImplementation((method: string) =>
      method === 'user.status' ? Promise.resolve([]) : Promise.reject(new OutsideTextError('contestId: not found')),
    );
    const row = (id: number): string => `<tr data-submission-id="${String(id)}"><td class="status-verdict-cell"
      waiting="false"><span class="submissionVerdictWrapper" submissionVerdict="WRONG_ANSWER"><span
      class="verdict-rejected">Wrong answer on test <span class="verdict-format-judged">4</span></span></span></td></tr>`;
    const readPage = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() =>
        Promise.resolve(new Response(`<table class="status-frame-datatable">${row(2)}</table>`)),
      );
    await liveVerdict.start(new URL('https://codeforces.com/'));
    await vi.advanceTimersByTimeAsync(2900);
    expect(readPage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(readPage.mock.calls.map(([path]) => path)).toEqual([`${root}/my`]);
    expect(await verdictOf(2)).toBe('WRONG_ANSWER');
    readPage.mockRestore();
  });

  const pill = (): string => document.querySelector('.oc-live-pill .oc-toast__title')?.textContent ?? '';

  it('says after 5 seconds that no answer comes, and asks each time only once', async () => {
    answerIn(20_000, new Error('busy'));
    await liveVerdict.start(new URL('https://codeforces.com/'));
    await vi.advanceTimersByTimeAsync(2000);
    expect(pill()).toBe('In queue');
    await vi.advanceTimersByTimeAsync(6000);
    expect(pill()).toBe('Cannot get the verdict now');
    expect(vi.mocked(callApi).mock.calls[0]?.[2]).toMatchObject({ askedBy: 'verdict' });
  });

  it('goes on to the contest when Codeforces refuses the list of the person', async () => {
    answerIn(100, new OutsideTextError('handle: not found'));
    answerIn(100, [judged(1, 'OK')]);
    await liveVerdict.start(new URL('https://codeforces.com/'));
    await vi.advanceTimersByTimeAsync(500);
    expect(vi.mocked(callApi).mock.calls.map(([method]) => method)).toEqual(['user.status', 'contest.status']);
    expect(await verdictOf(1)).toBe('OK');
    expect((await readLiveState()).isSilent).toBeFalsy();
  });

  it.each([
    ['lists nothing', () => Promise.resolve([])],
    ['refuses every question', () => Promise.reject(new OutsideTextError('refused'))],
  ])('says that no verdict shows and asks less often when Codeforces %s', async (_name, answer) => {
    vi.mocked(callApi).mockImplementation(answer);
    await liveVerdict.start(new URL('https://codeforces.com/'));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(pill()).toBe('No verdict shown yet');
    const before = calls();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls() - before).toBeLessThanOrEqual(8);
    vi.mocked(callApi).mockImplementation(() => Promise.resolve([judged(1, 'TESTING')]));
    await vi.advanceTimersByTimeAsync(16_000);
    expect(pill()).toBe('Running on test 4');
  });

  it('reads the own list when the API answers without the submission', async () => {
    await trackSubmission({ handle: 'me', id: 1, key: '2294A', cid: 2294, listPage: '/contest/2294/my' });
    vi.mocked(callApi).mockImplementation(() => Promise.resolve([]));
    const readPage = vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(
        new Response(`<table class="status-frame-datatable"><tr data-submission-id="1"><td class="status-verdict-cell"
          waiting="false"><span class="submissionVerdictWrapper" submissionVerdict="OK"><span class="verdict-accepted">
          Accepted</span></span></td></tr></table>`),
      ),
    );
    await liveVerdict.start(new URL('https://codeforces.com/'));
    await vi.advanceTimersByTimeAsync(14_000);
    expect(readPage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(readPage).toHaveBeenCalledTimes(1);
    expect(await verdictOf(1)).toBe('OK');
    readPage.mockRestore();
  });
});

it('puts the test button after a verdict before the page is ready, and only once', async () => {
  fakeBrowser.reset();
  rememberRoundTimes({}, Date.now());
  Object.defineProperty(navigator, 'locks', { value: freeLocks, configurable: true });
  const loading = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
  document.body.innerHTML = `<div class="lang-chooser"><a href="/profile/me">me</a></div>
    <div id="pageContent"><div class="datatable"><div><table class="status-frame-datatable"><tbody><tr data-submission-id="7">
      <td><a href="/contest/2294/problem/A">A</a></td>
      <td class="status-verdict-cell"><span class="submissionVerdictWrapper" submissionid="7" submissionverdict="WRONG_ANSWER"><span class="verdict-rejected">Wrong answer on test <span class="verdict-format-judged">3</span></span></span></td>
    </tr></tbody></table></div></div></div><div id="footer"></div>`;
  const buttons = (): (string | null)[] =>
    [...document.querySelectorAll('.oc-show-test')].map((button) => button.textContent);
  const started = liveVerdict.start(new URL('https://codeforces.com/contest/2294/status'));
  await vi.waitFor(() => {
    expect(buttons()).toEqual(['Show test 3']);
  });
  loading.mockRestore();
  document.dispatchEvent(new Event('DOMContentLoaded'));
  await started;
  expect(buttons()).toEqual(['Show test 3']);
  stopLivePoller();
  Reflect.deleteProperty(navigator, 'locks');
});

it('gives a row its test button while the rows after it are still being parsed, and not before its verdict is read', async () => {
  fakeBrowser.reset();
  Object.defineProperty(navigator, 'locks', { value: freeLocks, configurable: true });
  const loading = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
  document.body.innerHTML = `<div class="lang-chooser"><a href="/profile/me">me</a></div>
    <div id="pageContent"><div class="datatable"><div><table class="status-frame-datatable"><tbody><tr data-submission-id="7"><td><a href="/contest/2294/problem/A">A</a></td></tr></tbody></table></div></div></div>`;
  const buttons = (): (string | null)[] =>
    [...document.querySelectorAll('.oc-show-test')].map((button) => button.textContent);
  const parserAdds = async (parent: string, ...parts: HTMLElement[]): Promise<void> => {
    document.querySelector(parent)!.append(...parts);
    await new Promise((done) => setTimeout(done));
  };
  rememberRoundTimes({}, Date.now());
  const started = liveVerdict.start(new URL('https://codeforces.com/contest/2294/status'));
  await parserAdds('tr', el('td', { class: 'status-verdict-cell' }));
  await parserAdds(
    '.status-verdict-cell',
    el(
      'span',
      { class: 'submissionVerdictWrapper', submissionid: '7', submissionverdict: 'WRONG_ANSWER' },
      'Wrong answer on test 1',
    ),
  );
  expect(buttons()).toEqual([]);
  document.querySelector('.submissionVerdictWrapper')!.textContent += '2';
  await parserAdds('.status-verdict-cell', el('i', {}));
  expect(buttons()).toEqual(['Show test 12']);
  loading.mockRestore();
  document.dispatchEvent(new Event('DOMContentLoaded'));
  await started;
  expect(buttons()).toEqual(['Show test 12']);
  stopLivePoller();
  Reflect.deleteProperty(navigator, 'locks');
});

describe('the verdict pill once the extension was updated', () => {
  const { id } = fakeBrowser.runtime;
  const pill = (submission: number): HTMLElement =>
    document.querySelector<HTMLElement>(`.oc-live-pill[data-id="${String(submission)}"]`)!;
  const reload = vi.fn();

  beforeEach(async () => {
    Object.defineProperty(navigator, 'locks', { value: freeLocks, configurable: true });
    fakeBrowser.reset();
    vi.mocked(callApi).mockReset().mockResolvedValue([]);
    vi.spyOn(location, 'reload').mockImplementation(reload);
    document.body.innerHTML = '<div class="lang-chooser"><a href="/profile/me">me</a></div>';
    watchExtensionContext(new ContentScriptContext('test'), 'form[data-written]');
    await trackSubmission({ id: 1, key: '2294A', cid: 2294, handle: 'me' });
    await trackSubmission({ id: 2, key: '2294B', cid: 2294, handle: 'me' });
    await updateLiveState((state) => {
      Object.assign(state.subs['2']!, { verdict: 'WRONG_ANSWER', passed: 3, doneAt: Date.now() });
    });
    await liveVerdict.start(new URL('https://codeforces.com/'));
    Object.assign(fakeBrowser.runtime, { id: undefined });
    isExtensionGone();
  });

  afterEach(() => {
    stopLivePoller();
    Object.assign(fakeBrowser.runtime, { id });
    Reflect.deleteProperty(navigator, 'locks');
    vi.restoreAllMocks();
  });

  it('asks for a reload where the verdict was still awaited', () => {
    expect(pill(1).textContent).toContain('Reload the page to see the verdict');
    expect(pill(1).className).not.toContain('oc-toast--run');
    pill(1).querySelector<HTMLElement>('button')!.click();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('keeps a final verdict, which can be closed', () => {
    expect(pill(2).textContent).toContain('Wrong answer');
    pill(2).querySelector<HTMLElement>('[aria-label="Dismiss"]')!.click();
    expect(pill(2).hidden).toBe(true);
    expect(pill(1).hidden).toBe(false);
  });
});
