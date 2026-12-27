import { fakeBrowser } from 'wxt/testing/fake-browser';

import type * as queries from '@/platforms/codeforces/api/queries';
import { debriefHintKey } from '@/platforms/codeforces/skin/adapters/contest-problem-columns';
import type { SubmissionLogEntry } from '@/platforms/codeforces/submission-summary';
import { getSettings, saveSettings } from '@/settings/settings';

import { debriefMarks } from './debrief-marks';
import { rememberDebrief } from './debrief-place';
import { contestDebrief } from './index';

const START = 1_700_000_000;
const URL_OF_CONTEST = new URL('https://codeforces.com/contest/1');

const api = vi.hoisted(() => ({
  log: [] as unknown[],
  stored: false,
  answers: Promise.resolve(),
}));

vi.mock('@/platforms/codeforces/api/queries', async (importOriginal) => {
  const problem = (index: string) => ({
    key: `1${index}`,
    contestId: 1,
    index,
    name: `Problem ${index}`,
    rating: 800,
    tags: [],
    solvedCount: 1,
  });
  const summary = () => ({ value: { log: api.log }, at: 1 });
  const contests = () => ({ value: { 1: [7200, 1_700_000_000, 'Round', 1] }, at: 1 });
  const problemset = () => ({ value: [problem('A'), problem('B')], at: 1 });
  const ratings = () => ({ value: [], at: 1 });
  const get = (answer: () => unknown) => () => api.answers.then(answer);
  const peek = (answer: () => unknown) => () => Promise.resolve(api.stored ? answer() : null);
  return {
    ...(await importOriginal<typeof queries>()),
    getUserSummary: get(summary),
    getContestInfo: get(contests),
    getProblemset: get(problemset),
    getRatingHistory: get(ratings),
    peekUserSummary: peek(summary),
    peekContestInfo: peek(contests),
    peekProblemset: peek(problemset),
    peekRatingHistory: peek(ratings),
  };
});

const submission = (type: 'C' | 'P'): SubmissionLogEntry => [1, 'A', 'OK', START + 360, 360, type, 5, 800, 0];

/** The parts of a contest page that matter here, as the browser has them right after parsing. */
function contestPage(handle: string): void {
  document.body.innerHTML = `
    <div class="lang-chooser">${handle && `<a href="/profile/${handle}">${handle}</a>`}</div>
    <div id="pageContent">
      <div class="datatable"><div><table class="problems">
        <tr><th>#</th></tr><tr class="accepted-problem"><td class="id"><a>A</a></td></tr>
      </table></div></div>
      <div id="complete">Complete problemset</div>
      <div id="questions">Questions</div>
    </div>`;
}

const columnOrder = (): string[] =>
  [...document.querySelectorAll('#pageContent > *')].map((node) => node.id || (node.classList[0] ?? ''));

describe('where the debrief goes', () => {
  let drawFrame: () => void;
  let sendAnswers: () => void;

  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    api.log = [submission('C')];
    api.stored = false;
    api.answers = new Promise((resolve) => {
      sendAnswers = resolve;
    });
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    drawFrame = () => {
      for (const frame of frames.splice(0)) frame(0);
    };
  });

  /** Opens the page as a real load does: the settings are read while the page is still on its way. */
  async function openContest(handle: string): Promise<{ done: Promise<void> }> {
    document.body.innerHTML = '';
    const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const done = Promise.resolve(contestDebrief.start(URL_OF_CONTEST));
    await getSettings();
    await new Promise((resolve) => setTimeout(resolve));
    contestPage(handle);
    await new Promise((resolve) => setTimeout(resolve));
    state.mockReturnValue('interactive');
    document.dispatchEvent(new Event('DOMContentLoaded'));
    return { done };
  }

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('closes the content column when it arrives on a first visit, and is remembered', async () => {
    contestPage('tourist');
    const done = contestDebrief.start(URL_OF_CONTEST);
    await Promise.resolve();
    drawFrame();
    expect(document.querySelector('.oc-debrief')).toBeNull();
    sendAnswers();
    await done;
    expect(columnOrder()).toEqual(['datatable', 'complete', 'questions', 'oc']);
    expect(document.querySelector('.oc-debrief')?.textContent).toContain('1 of 2 solved');
    expect(JSON.parse(localStorage.getItem(debriefHintKey(1)) ?? 'null')).toMatchObject({ handle: 'tourist', rows: 2 });
  });

  it.each([
    ['before a virtual contest', [1, 'B', 'OK', START - 90_000, 2e9, 'P', 5, 800, 0]],
    ['in the twin round of the other division', [2, 'D', 'OK', START - 90_000, 2e9, 'P', 5, 800, 0]],
  ])('offers no upsolve for a problem solved %s, and says where the result is from', async (_, earlier) => {
    await saveSettings({ ratingDisplay: 'hidden' });
    api.log = [[1, 'A', 'OK', START + 360, 360, 'V', 5, 800, 0], earlier];
    contestPage('tourist');
    const row = document.querySelector('table.problems tr.accepted-problem')!;
    const second = row.cloneNode(true) as HTMLElement;
    second.querySelector('a')!.textContent = 'B';
    row.after(second);
    const done = contestDebrief.start(URL_OF_CONTEST);
    sendAnswers();
    await done;
    const result = document.querySelectorAll('.oc-debrief__row')[2];
    expect(result?.querySelector('.oc-debrief__name')?.textContent).toBe('Problem B');
    expect(result?.textContent).toContain('Solved outside this run');
    expect(document.querySelector('.oc-debrief__upsolve')).toBeNull();
    expect(document.querySelector('.oc-debrief')?.textContent).not.toMatch(/Not tried|upsolve the open/);
  });

  it('takes its place before the first frame on a return visit, and is filled there', async () => {
    rememberDebrief(1, 'tourist', { rows: 2, lines: [1, 2] });
    const { done } = await openContest('tourist');
    const card = document.querySelector('.oc-debrief');
    expect(columnOrder()).toEqual(['datatable', 'oc', 'complete', 'questions']);
    expect(card?.getAttribute('aria-busy')).toBe('true');
    expect(card?.querySelectorAll('.oc-debrief__row[aria-hidden]')).toHaveLength(2);
    expect(card?.querySelectorAll('.oc-debrief__foot > p')).toHaveLength(2);
    drawFrame();
    sendAnswers();
    await done;
    expect(document.querySelector('.oc-debrief')).toBe(card);
    expect(card?.hasAttribute('aria-busy')).toBe(false);
    expect(card?.textContent).toContain('1 of 2 solved');
  });

  it('holds nothing when debriefs are off, and forgets what it remembered', async () => {
    await saveSettings({ debrief: false });
    rememberDebrief(1, 'tourist', { rows: 2, lines: [1] });
    const { done } = await openContest('tourist');
    await done;
    expect(document.querySelector('.oc-debrief')).toBeNull();
    expect(localStorage.getItem(debriefHintKey(1))).toBeNull();
  });

  it('holds nothing while the switch is not known yet, and closes the column', async () => {
    rememberDebrief(1, 'tourist', { rows: 2, lines: [1] });
    contestPage('tourist');
    // The page is parsed already, so the feature reaches the table before the settings read ends.
    const done = contestDebrief.start(URL_OF_CONTEST);
    await Promise.resolve();
    expect(document.querySelector('.oc-debrief')).toBeNull();
    drawFrame();
    sendAnswers();
    await done;
    expect(columnOrder()).toEqual(['datatable', 'complete', 'questions', 'oc']);
  });

  it('keeps held room and says so when debriefs are turned off before the answers come', async () => {
    rememberDebrief(1, 'tourist', { rows: 2, lines: [1] });
    const { done } = await openContest('tourist');
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-debrief')).not.toBeNull();
    });
    await saveSettings({ debrief: false });
    sendAnswers();
    await done;
    expect(columnOrder()).toEqual(['datatable', 'oc', 'complete', 'questions']);
    expect(document.querySelector('.oc-debrief__message')?.textContent).toBe('Contest debriefs are off.');
  });

  it('goes under the table at once when stored data fills it before the first frame', async () => {
    api.stored = true;
    contestPage('tourist');
    const done = contestDebrief.start(URL_OF_CONTEST);
    await vi.waitFor(() => {
      expect(columnOrder()).toEqual(['datatable', 'oc', 'complete', 'questions']);
    });
    sendAnswers();
    await done;
    expect(document.querySelectorAll('.oc-debrief')).toHaveLength(1);
  });

  it('closes the column when stored data comes after the first frame', async () => {
    api.stored = true;
    contestPage('tourist');
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
    });
    const done = contestDebrief.start(URL_OF_CONTEST);
    sendAnswers();
    await done;
    expect(columnOrder()).toEqual(['datatable', 'complete', 'questions', 'oc']);
  });

  it.each([
    ['the user only practised', 'tourist', 'P'],
    ['nobody is signed in', '', 'C'],
  ] as const)('adds and reserves nothing when %s', async (_, handle, type) => {
    api.log = [submission(type)];
    localStorage.setItem(debriefHintKey(1), '1');
    contestPage(handle);
    const done = contestDebrief.start(URL_OF_CONTEST);
    await Promise.resolve();
    expect(document.querySelector('.oc-debrief')).toBeNull();
    drawFrame();
    sendAnswers();
    await done;
    expect(document.querySelector('.oc-debrief')).toBeNull();
    expect(localStorage.getItem(debriefHintKey(1))).toBeNull();
  });

  it('keeps the reserved card and says why when the debrief it expected does not come', async () => {
    rememberDebrief(1, 'tourist', { rows: 2, lines: [1] });
    api.log = [];
    const { done } = await openContest('tourist');
    drawFrame();
    sendAnswers();
    await done;
    expect(columnOrder()).toEqual(['datatable', 'oc', 'complete', 'questions']);
    expect(document.querySelector('.oc-debrief__message')?.textContent).toContain('no contest submission');
    expect(localStorage.getItem(debriefHintKey(1))).toBeNull();
  });
});

describe('what the site remembers about debriefs', () => {
  const start = (): Promise<void> => Promise.resolve(debriefMarks.start(new URL('https://codeforces.com/')));

  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    for (const contest of [1, 2]) rememberDebrief(contest, 'tourist', { rows: 2, lines: [1] });
    localStorage.setItem('other', '1');
    contestPage('tourist');
  });

  it('stays while the user is signed in and debriefs are on', async () => {
    await start();
    expect(localStorage).toHaveLength(3);
  });

  it('is forgotten for every contest at the moment debriefs are turned off', async () => {
    await start();
    await saveSettings({ debrief: false });
    await vi.waitFor(() => {
      expect(Object.keys(localStorage)).toEqual(['other']);
    });
  });

  it('is forgotten on the next page when the switch went off with no page open', async () => {
    await saveSettings({ debrief: false });
    await start();
    expect(Object.keys(localStorage)).toEqual(['other']);
  });

  it('is forgotten once the user signed out, but not on a page without the site header', async () => {
    document.body.innerHTML = '';
    await start();
    expect(localStorage).toHaveLength(3);
    contestPage('');
    await start();
    expect(Object.keys(localStorage)).toEqual(['other']);
  });
});
