import { fakeBrowser } from 'wxt/testing/fake-browser';

import { OutsideTextError } from '@/core/features/error-log';
import type { Submission } from '@/platforms/codeforces/api/types';
import { readAcceptedCode, readDraft, saveDraft, saveSubmissionAsDraft } from '@/platforms/codeforces/drafts';
import { stopLivePoller } from '@/platforms/codeforces/live-poller';
import { readLiveState, trackSubmission, updateLiveState } from '@/platforms/codeforces/live-submissions';
import { noteSeenSubmit } from '@/platforms/codeforces/open-submit';
import { onSampleRun, type SampleRunReport } from '@/platforms/codeforces/sample-tests';
import { isSingleKeyPress } from '@/platforms/codeforces/shortcut-keys';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { DEFAULT_SETTINGS } from '@/settings/settings';
import { fakeEditCommands } from '@@/tools/test-setup/native-edit-commands';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { submitPanel } from './submit-panel';

const { callApi } = vi.hoisted(() => ({ callApi: vi.fn() }));
vi.mock('@/platforms/codeforces/api/client', () => ({ callApi }));

const context = {
  problem: { contestId: 2294, index: 'A', basePath: '/contest/2294', kind: 'contest' as const, key: '2294A' },
  settings: DEFAULT_SETTINGS,
};
const myPage = (problem: string): string => `<table><tr data-submission-id="77">
  <td><span class="format-time">Dec/19/2026 19:26</span></td><td><a href="/profile/tester">tester</a></td>
  <td><a href="/contest/2294/problem/${problem}">${problem}</a></td></tr></table>
  <span class="format-timewithseconds">Dec/19/2026 19:26:16</span>`;
const CHECKED = { ...DEFAULT_SETTINGS, samplesBeforeSubmit: true };
const DRAFT_KEY = STORAGE_KEYS.draft('2294A@tester');

const storedDraft = async (): Promise<unknown> => (await fakeBrowser.storage.local.get(DRAFT_KEY))[DRAFT_KEY];

interface SiteAnswer {
  readonly status: number;
  readonly url: string;
  readonly html: string;
  readonly headers?: Record<string, string>;
}

function pageOf({ status, url, html, headers }: SiteAnswer): Response {
  const response = new Response(html, { status, ...(headers && { headers }) });
  Object.defineProperty(response, 'url', { value: url });
  return response;
}

interface Site {
  /** How the custom test endpoint answers. */
  readonly customTest?: (init: RequestInit) => Promise<Response>;
  readonly submitAnswer?: SiteAnswer | (() => Promise<Response>);
  readonly freshForm?: SiteAnswer;
  /** The code that a submission holds on Codeforces: unset for the code sent last, `null` when it cannot be read. */
  readonly storedSource?: string | null;
}

/** Stands in for Codeforces and records the code of every submit. */
function stubSite({ customTest, submitAnswer, freshForm, storedSource }: Site): string[] {
  const sent: string[] = [];
  const answer = submitAnswer ?? { status: 200, url: 'http://localhost/contest/2294/my', html: myPage('A') };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit = {}) => {
      if (url === '/data/customtest') return customTest?.(init) ?? Promise.reject(new Error('no custom test'));
      if (url === '/data/submitSource')
        return Promise.resolve(
          storedSource === null
            ? new Response('', { status: 404 })
            : new Response(JSON.stringify({ source: storedSource ?? sent.at(-1) })),
        );
      if (init.method !== 'POST') return Promise.resolve(freshForm ? pageOf(freshForm) : new Response(''));
      const source = (init.body as FormData).get('source');
      sent.push(typeof source === 'string' ? source : '');
      return typeof answer === 'function' ? answer() : Promise.resolve(pageOf(answer));
    }),
  );
  return sent;
}

/** A custom test that answers nothing until the run is aborted. */
const neverAnswers = (init: RequestInit): Promise<Response> =>
  new Promise((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => {
      reject(new DOMException('aborted', 'AbortError'));
    });
  });

const refusesRuns = (): Promise<Response> => Promise.resolve(new Response('', { status: 403 }));

/** Takes the panel of a test away at its end, so its draft save cannot land in the next test. */
let testEnds: AbortController;

function mount(handle = 'tester', settings = DEFAULT_SETTINGS): HTMLElement {
  document.body.innerHTML = `
    <div id="sidebar"><form class="submitForm" action="/contest/2294/problem/A">
      <input name="submittedProblemIndex" value="A">
      <select name="programTypeId"><option value="91" selected>GNU G++23</option></select>
    </form></div>
    <div class="sample-test"><div class="input"><pre>1</pre></div><div class="output"><pre>2</pre></div></div>`;
  const panel = submitPanel({ ...context, settings }, handle, { kind: 'problem', unmounted: testEnds.signal });
  document.body.append(panel);
  return panel;
}

function type(panel: HTMLElement, text: string): HTMLTextAreaElement {
  const code = panel.querySelector<HTMLTextAreaElement>('.oc-editor__text');
  if (!code) throw new Error('no editor');
  code.value = text;
  code.dispatchEvent(new Event('input'));
  return code;
}

const findButton = (panel: HTMLElement, label: string): HTMLButtonElement | undefined =>
  [...panel.querySelectorAll('button')].find((candidate) => candidate.textContent.startsWith(label));

async function waitForButton(panel: HTMLElement, label: string): Promise<HTMLButtonElement> {
  return vi.waitFor(() => {
    const found = findButton(panel, label);
    if (!found) throw new Error(`no ${label} button`);
    return found;
  });
}

const pressCtrlEnter = (code: HTMLElement): void => {
  code.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
};
let slowStorage: { mockRestore(): void } | undefined;
/** Lets the answer to one read of storage come late. It holds what was stored at the time of the question, as in Chrome. */
function delayStorageAnswer(number: number, ms = 150): void {
  const { local } = fakeBrowser.storage;
  const read = local.get.bind(local);
  let reads = 0;
  slowStorage = vi.spyOn(local, 'get').mockImplementation(async (keys) => {
    const isLate = reads++ === number;
    const answer = structuredClone(await read(keys));
    if (isLate) await new Promise((resolve) => setTimeout(resolve, ms));
    return answer;
  });
}
const resultText = (panel: HTMLElement): string => panel.querySelector('.oc-result')?.textContent ?? '';
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));

/** Every lock is free. happy-dom has no Web Locks. */
const freeLocks = {
  request: (_name: string, ...rest: unknown[]) => Promise.resolve().then(rest.at(-1) as () => unknown),
};

beforeEach(() => {
  Object.defineProperty(navigator, 'locks', { value: freeLocks, configurable: true });
  testEnds = new AbortController();
  fakeBrowser.reset();
  callApi.mockReset();
  callApi.mockReturnValue(new Promise(() => undefined));
});
afterEach(async () => {
  stopLivePoller();
  testEnds.abort();
  // A box that goes stores what was typed, which must not land in the next test.
  await settle();
  vi.unstubAllGlobals();
  slowStorage?.mockRestore();
});

describe('the keys of the page in the card', () => {
  it('rest while a button of the card has the focus, and work again after Esc', () => {
    const panel = mount();
    type(panel, 'int main() {}');
    const isShortcut = (): boolean => isSingleKeyPress(new KeyboardEvent('keydown', { key: 'z' }));
    findButton(panel, 'Run samples')?.focus();
    expect(isShortcut()).toBe(false);
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(panel);
    expect(isShortcut()).toBe(true);
  });
});

describe('the bar of the card', () => {
  it('says why Submit and Run samples rest, and keeps the keys in their tooltips', async () => {
    const panel = mount();
    const foot = panel.querySelector<HTMLElement>('.oc-editor-card__foot');
    const buttons = ['Submit', 'Run samples'].map((name) => findButton(panel, name));
    for (const button of buttons) {
      expect(button?.disabled).toBe(true);
      expect(button?.getAttribute('aria-description')).toContain('Write or paste a solution');
    }
    expect(foot?.title).toContain('Write or paste a solution');
    await settle();
    expect(buttons[0]?.title).toMatch(/^Submit \(.+\)$/);
    expect(buttons[1]?.title).toMatch(/\(.+\)$/);

    type(panel, 'int main() {}');
    expect(foot?.title).toBe('');
    for (const button of buttons) expect(button?.hasAttribute('aria-description')).toBe(false);
  });

  it('takes a file that is dropped on it, and leaves a file dropped elsewhere to the browser', async () => {
    const panel = mount();
    const code = panel.querySelector<HTMLTextAreaElement>('.oc-editor__text');
    const drop = (target: Element | null): Event => {
      const event = new Event('drop', { bubbles: true, cancelable: true });
      Object.assign(event, { dataTransfer: { types: ['Files'], files: [new File(['int dropped;'], 'a.cpp')] } });
      target?.dispatchEvent(event);
      return event;
    };
    const inserted = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { configurable: true, value: inserted });
    expect(drop(document.querySelector('.sample-test')).defaultPrevented).toBe(false);
    expect(drop(code).defaultPrevented).toBe(true);
    await vi.waitFor(() => {
      expect(inserted).toHaveBeenCalledWith('insertText', false, 'int dropped;');
    });
    Reflect.deleteProperty(document, 'execCommand');
  });
});

describe('a run of the samples by hand', () => {
  it('reports every step with the outcome of each test, and that a refused run stopped', async () => {
    const reports: SampleRunReport[] = [];
    const stop = onSampleRun((report) => reports.push(report));
    stubSite({ customTest: neverAnswers });
    const panel = mount();
    type(panel, 'int main() {}');
    findButton(panel, 'Run samples')?.click();
    await vi.waitFor(() => {
      expect(reports).toHaveLength(1);
    });
    expect(reports[0]).toMatchObject({ phase: 'running', tests: [{ input: '1\n', output: '2\n' }], outcomes: [null] });
    reports[0]?.cancel?.();
    await vi.waitFor(() => {
      expect(reports.at(-1)?.phase).toBe('stopped');
    });
    stop();
  });
});

describe('a submit that waits for the samples', () => {
  it('sends the code at once on Submit now, and only for a press by the person', async () => {
    const sent = stubSite({ customTest: neverAnswers });
    const panel = mount('tester', CHECKED);
    pressCtrlEnter(type(panel, 'int main() {}'));
    const submitNow = await waitForButton(panel, 'Submit now');
    clickFromPageScript(submitNow);
    await settle();
    expect(sent).toEqual([]);
    submitNow.click();
    await vi.waitFor(() => {
      expect(sent).toEqual(['int main() {}']);
    });
    expect(panel.querySelector('.oc-runs')?.childElementCount).toBe(0);
  });

  it('sends the checked code on Submit now, whatever the box holds by then', async () => {
    const sent = stubSite({ customTest: neverAnswers });
    const panel = mount('tester', CHECKED);
    const code = type(panel, 'int main() {}');
    pressCtrlEnter(code);
    const submitNow = await waitForButton(panel, 'Submit now');
    code.value = 'half of an edit';
    submitNow.click();
    await vi.waitFor(() => {
      expect(sent).toEqual(['int main() {}']);
    });
    expect(code.value).toBe('half of an edit');
  });

  it('sends the checked code on Submit anyway, and takes the offer back once the box or the language changes', async () => {
    const sent = stubSite({ customTest: refusesRuns });
    const panel = mount('tester', CHECKED);
    const code = type(panel, 'int main() {}');
    const failTheCheck = async (): Promise<HTMLButtonElement> => {
      pressCtrlEnter(code);
      return waitForButton(panel, 'Submit anyway');
    };
    await failTheCheck();
    panel.querySelector('.oc-lang-select')?.dispatchEvent(new Event('change'));
    expect(findButton(panel, 'Submit anyway')).toBeUndefined();

    type(panel, 'int main() { return 0; }');
    const submitAnyway = await failTheCheck();
    code.value = 'half of an edit';
    submitAnyway.click();
    await vi.waitFor(() => {
      expect(sent).toEqual(['int main() { return 0; }']);
    });
  });

  it('takes Submit anyway back when the draft of another tab replaces the code', async () => {
    stubSite({ customTest: refusesRuns });
    const panel = mount('tester', CHECKED);
    const code = type(panel, 'int main() {}');
    // The box takes a draft only once its own code is stored.
    await vi.waitFor(async () => {
      expect(await storedDraft()).toMatchObject({ code: 'int main() {}' });
    });
    code.blur();
    pressCtrlEnter(code);
    const submitAnyway = await waitForButton(panel, 'Submit anyway');
    expect(submitAnyway.className).toBe(findButton(panel, 'Run samples')?.className);
    await saveDraft('2294A', 'tester', { code: 'from another tab', t: Date.now() });
    await vi.waitFor(() => {
      expect(code.value).toBe('from another tab');
    });
    expect(findButton(panel, 'Submit anyway')).toBeUndefined();
  });

  it('sends nothing after Cancel', async () => {
    const sent = stubSite({ customTest: neverAnswers });
    const panel = mount('tester', CHECKED);
    pressCtrlEnter(type(panel, 'int main() {}'));
    (await waitForButton(panel, 'Cancel')).click();
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-runs__note')?.textContent).toContain('Nothing was submitted.');
    });
    await settle();
    expect(sent).toEqual([]);
    expect(resultText(panel)).toBe('');
  });

  it('sends the code on the second Ctrl Enter when the samples could not run', async () => {
    const sent = stubSite({ customTest: refusesRuns });
    const panel = mount('tester', CHECKED);
    const code = type(panel, 'int main() {}');
    pressCtrlEnter(code);
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Could not run the samples');
    });
    expect(sent).toEqual([]);
    pressCtrlEnter(code);
    await vi.waitFor(() => {
      expect(sent).toEqual(['int main() {}']);
    });
  });

  it('keeps blocking a submit whose sample fails', async () => {
    const answers = [{ customTestSubmitId: 5 }, { verdict: 'OK', output: '3' }];
    const sent = stubSite({
      customTest: () => Promise.resolve(new Response(JSON.stringify(answers.shift()))),
    });
    const panel = mount('tester', CHECKED);
    const code = type(panel, 'int main() {}');
    pressCtrlEnter(code);
    await vi.waitFor(
      () => {
        expect(resultText(panel)).toContain('Nothing was submitted.');
      },
      { timeout: 3000 },
    );
    pressCtrlEnter(code);
    await settle();
    expect(sent).toEqual([]);
    expect(findButton(panel, 'Submit anyway')).toBeDefined();
  });
});

describe('a submit with the settings of a new install', () => {
  it('sends the code at once and runs no sample', async () => {
    const customTest = vi.fn(refusesRuns);
    const sent = stubSite({ customTest });
    pressCtrlEnter(type(mount(), 'int main() {}'));
    await vi.waitFor(() => {
      expect(sent).toEqual(['int main() {}']);
    });
    expect(customTest).not.toHaveBeenCalled();
  });
});

describe('a sent submission', () => {
  const settings = { ...DEFAULT_SETTINGS, verdictAnimation: false };
  const judged = (verdict: Submission['verdict']): Partial<Submission> => ({
    id: 77,
    problem: { contestId: 2294, index: 'A', name: 'Domino String', type: 'PROGRAMMING', tags: [] },
    verdict,
    passedTestCount: 1,
    timeConsumedMillis: 15,
    memoryConsumedBytes: 1024,
  });

  it('keeps the draft after a rejected verdict', async () => {
    stubSite({});
    callApi.mockResolvedValue([judged('WRONG_ANSWER')]);
    const panel = mount('tester', settings);
    pressCtrlEnter(type(panel, 'int main() {}'));
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Wrong answer');
    });
    await settle();
    expect(await storedDraft()).toMatchObject({ code: 'int main() {}', sent: '77' });
  });

  it('says Pretests passed for the pretests, and keeps the draft', async () => {
    stubSite({});
    callApi.mockResolvedValue([{ ...judged('OK'), testset: 'PRETESTS' }]);
    const panel = mount('tester', settings);
    pressCtrlEnter(type(panel, 'int main() {}'));
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Pretests passed');
    });
    await settle();
    expect(resultText(panel)).not.toContain('Accepted');
    expect(await storedDraft()).toMatchObject({ code: 'int main() {}', sent: '77' });
    expect(await readAcceptedCode('2294A', 'tester')).toBeNull();
  });

  it('keeps the code of an accepted submission, and offers it when the page is loaded again', async () => {
    stubSite({});
    callApi.mockResolvedValue([{ ...judged('OK'), testset: 'TESTS' }]);
    const panel = mount('tester', settings);
    pressCtrlEnter(type(panel, 'int main() {}'));
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Accepted');
    });
    await vi.waitFor(async () => {
      expect(await readAcceptedCode('2294A', 'tester')).toMatchObject({ code: 'int main() {}' });
    });
    const reloaded = mount('tester', settings);
    const show = await waitForButton(reloaded, 'Show it');
    const code = reloaded.querySelector<HTMLTextAreaElement>('.oc-editor__text');
    expect(code?.value).toBe('');
    fakeEditCommands();
    show.click();
    expect(code?.value).toBe('int main() {}');
  });

  // A sent code needs about 15 answers of storage. Each one is late once, in the page before the reload.
  it.each(Array.from({ length: 20 }, (_, late) => late))(
    'offers the accepted code after a reload when answer %i of storage comes late',
    async (late) => {
      stubSite({});
      callApi.mockResolvedValue([{ ...judged('OK'), testset: 'TESTS' }]);
      delayStorageAnswer(late);
      const panel = mount('tester', settings);
      pressCtrlEnter(type(panel, 'int main() {}'));
      await vi.waitFor(() => {
        expect(resultText(panel)).toContain('Accepted');
      });
      const reloaded = mount('tester', settings);
      await waitForButton(reloaded, 'Show it');
      expect(await storedDraft()).toMatchObject({ code: 'int main() {}' });
    },
  );

  it.each(Array.from({ length: 20 }, (_, late) => late))(
    'keeps code typed right after the verdict when answer %i of storage comes late',
    async (late) => {
      stubSite({});
      callApi.mockResolvedValue([{ ...judged('OK'), testset: 'TESTS' }]);
      delayStorageAnswer(late, 700);
      const panel = mount('tester', settings);
      pressCtrlEnter(type(panel, 'int main() {}'));
      await vi.waitFor(() => {
        expect(resultText(panel)).toContain('Accepted');
      });
      type(panel, 'the next idea');
      await new Promise((resolve) => setTimeout(resolve, 1300));
      expect(await storedDraft()).toMatchObject({ code: 'the next idea' });
    },
  );

  it.each([
    ['unsent', {}],
    ['kept beside a sent one', { sent: '70', replaced: { code: 'the long draft', t: 5 } }],
  ])('keeps an older draft, %s, when the person types before storage answers', async (_, more) => {
    const older = 'sent' in more ? { code: 'sent code', t: 6, ...more } : { code: 'the long draft', t: 5 };
    await saveDraft('2294A', 'tester', older);
    delayStorageAnswer(0, 700);
    const panel = mount('tester', settings);
    const code = type(panel, 'quick test');
    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(await storedDraft()).toMatchObject({ code: 'quick test', replaced: { code: 'the long draft' } });
    expect(code.value).toBe('quick test');
    (await waitForButton(panel, 'Restore my draft')).click();
    expect(code.value).toBe('the long draft');
  });

  it.each([
    ['is in the box', false],
    ['has just saved here', true],
  ])('keeps the code of another tab beside this one when the person %s', async (_, savedFirst) => {
    await saveDraft('2294A', 'tester', { code: 'both', t: 5 });
    const panel = mount('tester', settings);
    const code = panel.querySelector<HTMLTextAreaElement>('.oc-editor__text');
    await vi.waitFor(() => {
      expect(code?.value).toBe('both');
    });
    code?.focus();
    const savedThere = Date.now();
    if (savedFirst) {
      type(panel, 'typed here');
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    await saveDraft('2294A', 'tester', { code: 'typed there', t: savedThere });
    if (!savedFirst) {
      type(panel, 'typed here');
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    await vi.waitFor(async () => {
      expect(await storedDraft()).toMatchObject({ code: 'typed here', replaced: { code: 'typed there' } });
    });
    (await waitForButton(panel, 'Restore my draft')).click();
    expect(code?.value).toBe('typed there');
  });

  it('leaves the Undo of Clear in place when another tab saves code', async () => {
    const panel = mount('tester', settings);
    await settle();
    fakeEditCommands();
    type(panel, 'typed here').focus();
    [...panel.querySelectorAll('button')].find(({ textContent }) => textContent === 'Clear')?.click();
    await saveDraft('2294A', 'tester', { code: 'typed there', t: 5 });
    await settle();
    expect(panel.querySelector('.oc-draft-note button')?.textContent).toBe('Undo');
    expect(await storedDraft()).toMatchObject({ code: 'typed there' });
  });

  it('never offers its own earlier save as the draft of another tab', async () => {
    const panel = mount('tester', settings);
    await settle();
    const code = panel.querySelector<HTMLTextAreaElement>('.oc-editor__text');
    code?.focus();
    const { local } = fakeBrowser.storage;
    const write = local.set.bind(local);
    slowStorage = vi.spyOn(local, 'set').mockImplementation(async (items) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await write(items);
    });
    for (const text of ['one', 'one two', 'one two three']) {
      type(panel, text);
      await new Promise((resolve) => setTimeout(resolve, 450));
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(await storedDraft()).toMatchObject({ code: 'one two three' });
    expect(await storedDraft()).not.toHaveProperty('replaced');
  });

  it('shows the verdict of a submission that waited while the page was loaded again', async () => {
    stubSite({});
    await trackSubmission({ id: '77', key: '2294A', cid: 2294, handle: 'tester' });
    const panel = mount('tester', settings);
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('In queue');
    });
    await updateLiveState((state) => {
      Object.assign(state.subs['77'] ?? {}, {
        verdict: 'WRONG_ANSWER',
        passed: 1,
        testset: 'TESTS',
        doneAt: Date.now(),
      });
    });
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Wrong answer on test 2');
    });
    expect(findButton(panel, 'View test 2')).toBeDefined();
    const theirs = mount('somebody', settings);
    await settle();
    expect(resultText(theirs)).toBe('');
  });

  it('lets the person send other code while the first waits, and follows the newer one', async () => {
    const sent = stubSite({});
    const panel = mount('tester', settings);
    const code = type(panel, 'first');
    pressCtrlEnter(code);
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('#77');
    });
    await vi.waitFor(() => {
      expect(findButton(panel, 'Submit')?.disabled).toBe(true);
    });
    pressCtrlEnter(code);
    await settle();
    expect(sent).toEqual(['first']);
    type(panel, 'second');
    expect(findButton(panel, 'Submit')?.disabled).toBe(false);
    pressCtrlEnter(code);
    await vi.waitFor(() => {
      expect(sent).toEqual(['first', 'second']);
    });
  });

  it('lets the person send the same code again when nobody can say what became of it', async () => {
    const sent = stubSite({});
    const panel = mount('tester', settings);
    const code = type(panel, 'first');
    pressCtrlEnter(code);
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('#77');
      expect(findButton(panel, 'Submit')?.disabled).toBe(true);
    });
    await updateLiveState((state) => {
      state.isSilent = true;
    });
    await vi.waitFor(() => {
      expect(findButton(panel, 'Submit')?.disabled).toBe(false);
    });
    pressCtrlEnter(code);
    await vi.waitFor(() => {
      expect(sent).toEqual(['first', 'first']);
    });
  });

  it('says so while Codeforces does not answer, and still shows the verdict later', async () => {
    stubSite({});
    await trackSubmission({ id: '77', key: '2294A', cid: 2294, handle: 'tester' });
    const panel = mount('tester', settings);
    await updateLiveState((state) => {
      state.isSilent = true;
    });
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('cannot get the verdict now');
    });
    await updateLiveState((state) => {
      state.isSilent = false;
      Object.assign(state.subs['77'] ?? {}, { verdict: 'OK', testset: 'TESTS', doneAt: Date.now() });
    });
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Accepted');
    });
  });

  it('names the status, links the submit page and drops the old note when Codeforces refuses it', async () => {
    stubSite({
      customTest: refusesRuns,
      submitAnswer: { status: 403, url: 'http://localhost/contest/2294/problem/A', html: '' },
    });
    const panel = mount('tester', settings);
    const code = type(panel, 'int main() {}');
    findButton(panel, 'Run samples')?.click();
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-runs__note')?.textContent).toContain('Could not run');
    });
    pressCtrlEnter(code);
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('did not accept the submission (HTTP 403)');
    });
    expect(panel.querySelector('.oc-result a')?.getAttribute('href')).toBe('/contest/2294/submit/A');
    expect(panel.querySelector('.oc-runs__note')).toBeNull();
  });
});

describe('a submit without a clear answer', () => {
  const settings = { ...DEFAULT_SETTINGS, verdictAnimation: false };
  const MY_PAGE = 'http://localhost/contest/2294/my';
  const arrived = (id: number): Partial<Submission> => ({
    id,
    creationTimeSeconds: Math.floor(Date.now() / 1000) + 1,
    problem: { contestId: 2294, index: 'A', name: 'Domino String', type: 'PROGRAMMING', tags: [] },
    programmingLanguage: 'C++23 (GCC 14-64, msys2)',
    passedTestCount: 0,
  });
  const press = (): HTMLElement => {
    const panel = mount('tester', settings);
    pressCtrlEnter(type(panel, 'int main() {}'));
    return panel;
  };
  const cutConnection = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));

  it.each([
    ['a failing page after the code was taken', { status: 502, url: MY_PAGE, html: '' }, 'an error page (HTTP 502).'],
    ['a first row of another problem', { status: 200, url: MY_PAGE, html: myPage('B') }, 'does not show your code.'],
    ['a cut connection', cutConnection, 'The connection was lost while sending.'],
    [
      'no answer in time',
      () => Promise.reject(new DOMException('timed out', 'TimeoutError')),
      'did not answer for 60 seconds.',
    ],
  ])('says that it is not known, then follows the submission it finds: %s', async (_name, submitAnswer, why) => {
    stubSite({ submitAnswer });
    let answerApi: (submissions: unknown) => void = () => undefined;
    callApi.mockReturnValueOnce(
      new Promise((resolve) => {
        answerApi = resolve;
      }),
    );
    const panel = press();
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain(why);
    });
    expect(resultText(panel)).toContain('Codeforces may already have your code. Looking for it in My submissions');
    expect(panel.querySelector('.oc-result a')?.getAttribute('href')).toBe('/contest/2294/my');
    expect(resultText(panel)).not.toMatch(/fail|did not accept/i);
    answerApi([arrived(88)]);
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-result__link')?.textContent).toBe('#88');
    });
    await vi.waitFor(async () => {
      expect(await storedDraft()).toMatchObject({ code: 'int main() {}', sent: '88' });
    });
  });

  it('gives the submit a time limit', async () => {
    const limit = vi.spyOn(AbortSignal, 'timeout');
    stubSite({});
    press();
    await vi.waitFor(() => {
      expect(limit).toHaveBeenCalledWith(60_000);
    });
    const post = vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === 'POST');
    expect(post?.[1]?.signal).toBe(limit.mock.results.at(-1)?.value);
    limit.mockRestore();
  });

  it('sends nothing on a second press while it looks, and lets the person send again when nothing was found', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      const sent = stubSite({ submitAnswer: cutConnection });
      callApi.mockResolvedValue([]);
      const panel = press();
      await vi.advanceTimersByTimeAsync(1000);
      expect(resultText(panel)).toContain('Looking for it in');
      const code = panel.querySelector<HTMLTextAreaElement>('.oc-editor__text');
      if (code) pressCtrlEnter(code);
      expect(findButton(panel, 'Submit')?.disabled).toBe(true);
      await vi.advanceTimersByTimeAsync(1000);
      expect(sent).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(resultText(panel)).toContain('Your code was not found in My submissions. You can press Submit again.');
      expect(findButton(panel, 'Submit')?.disabled).toBe(false);
      if (code) pressCtrlEnter(code);
      await vi.advanceTimersByTimeAsync(1000);
      expect(sent).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['holds other code, for example from a phone', 'int other() {}', 'holds other code.'],
    ['cannot be read', null, 'can be this code, and Overclock could not check it.'],
  ])('does not take a submission for this code that %s', async (_, storedSource, text) => {
    const sent = stubSite({ submitAnswer: cutConnection, storedSource });
    callApi.mockResolvedValue([arrived(88)]);
    const panel = press();
    await vi.waitFor(() => {
      expect(resultText(panel)).toMatch(/Submit again|#88/);
    });
    await settle();
    expect(resultText(panel)).toContain(text);
    expect(await storedDraft()).not.toHaveProperty('sent');
    expect(Object.keys((await readLiveState()).subs)).toEqual([]);
    const code = panel.querySelector<HTMLTextAreaElement>('.oc-editor__text');
    if (code) pressCtrlEnter(code);
    await vi.waitFor(() => {
      expect(sent).toHaveLength(2);
    });
  });

  it('keeps code that was written while it looked as unsent code', async () => {
    stubSite({ submitAnswer: cutConnection });
    let answerApi: (submissions: unknown) => void = () => undefined;
    callApi.mockReturnValueOnce(new Promise((resolve) => (answerApi = resolve)));
    const panel = press();
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Looking for it');
    });
    type(panel, 'the next idea');
    answerApi([arrived(88)]);
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-result__link')?.textContent).toBe('#88');
    });
    await settle();
    expect(await storedDraft()).toMatchObject({ code: 'the next idea' });
    expect(await storedDraft()).not.toHaveProperty('sent');
  });

  it.each([404, 429, 500])('lets the person send again when no list and no page (%i) can be read', async (status) => {
    const site: Site = { submitAnswer: cutConnection };
    stubSite(site);
    callApi.mockRejectedValue(new OutsideTextError('contestId: not found'));
    const panel = press();
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('could not check it. Look in My submissions before you press Submit again.');
    });
    const again = stubSite({
      ...site,
      freshForm: { status, url: 'http://localhost/contest/2294/problem/A', html: '' },
    });
    expect(findButton(panel, 'Submit')?.disabled).toBe(false);
    findButton(panel, 'Submit')?.click();
    await vi.waitFor(() => {
      expect(again).toEqual(['int main() {}']);
    });
  });

  it('sends the person to My submissions when two fit', async () => {
    stubSite({ submitAnswer: cutConnection });
    callApi.mockResolvedValue([arrived(88), arrived(89)]);
    const panel = press();
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('More than one new submission in My submissions can be this code.');
    });
  });
});

describe('a request that something else answered', () => {
  const settings = DEFAULT_SETTINGS;
  const PAGE = 'http://localhost/contest/2294/problem/A';
  const check: SiteAnswer = { status: 403, url: PAGE, html: '', headers: { 'cf-mitigated': 'challenge' } };

  it.each([
    ['submit', { submitAnswer: check }, 1],
    ['fresh form', { freshForm: check }, 0],
  ])('names the check of Cloudflare on the %s and opens Codeforces', async (_name, site, timesSent) => {
    const sent = stubSite(site);
    const panel = mount('tester', settings);
    const code = type(panel, 'int main() {}');
    pressCtrlEnter(code);
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Cloudflare wants to check your browser, so your code was not submitted.');
    });
    const open = panel.querySelector('.oc-result a.oc-button');
    expect(open?.textContent).toBe('Open Codeforces');
    expect(open?.getAttribute('href')).toBe('/contest/2294/submit/A');
    expect(open?.getAttribute('target')).toBe('_blank');
    expect(code.value).toBe('int main() {}');
    expect(sent).toHaveLength(timesSent);
    expect(callApi).not.toHaveBeenCalled();
  });

  it('names the check on the sample run, and runs the samples again on the next press', async () => {
    const customTest = vi.fn(() => Promise.resolve(pageOf({ ...check, url: 'http://localhost/data/customtest' })));
    const sent = stubSite({ customTest });
    const panel = mount('tester', CHECKED);
    const code = type(panel, 'int main() {}');
    for (const runs of [1, 2]) {
      pressCtrlEnter(code);
      await vi.waitFor(() => {
        expect(customTest).toHaveBeenCalledTimes(runs);
        expect(resultText(panel)).toContain('so the samples did not run and nothing was submitted.');
      });
    }
    expect(panel.querySelector('.oc-result a.oc-button')?.textContent).toBe('Open Codeforces');
    expect(sent).toEqual([]);
  });

  it('says to sign in, and to wait', async () => {
    stubSite({ submitAnswer: { status: 200, url: 'http://localhost/enter?back=x', html: '' } });
    const panel = mount('tester', settings);
    const code = type(panel, 'int main() {}');
    pressCtrlEnter(code);
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('You are signed out of Codeforces');
    });
    expect(panel.querySelector('.oc-result a.oc-button')?.getAttribute('href')).toMatch(/^\/enter\?back=/);
    stubSite({ submitAnswer: { status: 429, url: PAGE, html: '' } });
    pressCtrlEnter(code);
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Wait a minute, then press Submit again.');
    });
  });
});

describe('code that a paste or a file replaces', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-oc-zen');
  });

  it.each([
    ['says so when letters of the file cannot be read', [0x61, 0xc4, 0xc0], 'a\ufffd\ufffd', 'could not be read'],
    ['says nothing about a file that reads well', [0x61, 0xd0, 0x94], 'aД', ''],
  ])('%s', async (_, bytes, text, note) => {
    fakeEditCommands();
    const panel = mount();
    const input = panel.querySelector<HTMLInputElement>('input[type=file]');
    Object.defineProperty(input, 'files', { value: [new File([Uint8Array.from(bytes)], 'a.cpp')] });
    input?.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      expect(panel.querySelector<HTMLTextAreaElement>('.oc-editor__text')?.value).toBe(text);
    });
    await settle();
    expect(resultText(panel)).toEqual(note && expect.stringContaining(note));
  });

  it.each([
    ['the open editor', null, ''],
    ['the closed strip of Zen', 'strip', ''],
    ['the open editor, with an edit between', null, ' and an edit'],
  ])('keeps the own code, and not the wrong text, after two files in %s', async (_, zen, edit) => {
    fakeEditCommands();
    const panel = mount();
    await settle();
    const code = type(panel, 'one hour of work');
    if (zen) document.documentElement.setAttribute('data-oc-zen', zen);
    const open = async (text: string): Promise<void> => {
      const input = panel.querySelector<HTMLInputElement>('input[type=file]');
      Object.defineProperty(input, 'files', { value: [new File([text], 'a.cpp')], configurable: true });
      input?.dispatchEvent(new Event('change'));
      await vi.waitFor(() => {
        expect(code.value).toBe(text);
      });
    };
    await open('the wrong text');
    if (edit) type(panel, `the wrong text${edit}`);
    await open('the right text');
    (await waitForButton(panel, 'Restore my draft')).click();
    expect(code.value).toBe(edit ? `the wrong text${edit}` : 'one hour of work');
  });

  it('comes back with undo after Open file', async () => {
    const undo = fakeEditCommands();
    const panel = mount();
    const code = type(panel, 'my old code');
    const input = panel.querySelector<HTMLInputElement>('input[type=file]');
    Object.defineProperty(input, 'files', { value: [new File(['from\r\na file'], 'a.cpp')] });
    input?.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      expect(code.value).toBe('from\na file');
    });
    undo();
    expect(code.value).toBe('my old code');
  });

  it('takes no paste after it is gone', async () => {
    const panel = mount();
    type(panel, 'old');
    testEnds.abort();
    document.documentElement.setAttribute('data-oc-zen', 'strip');
    document.dispatchEvent(
      Object.assign(new Event('paste', { cancelable: true }), {
        clipboardData: { getData: () => 'pasted', files: [] },
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(await storedDraft()).toMatchObject({ code: 'old' });
  });

  it.each(['paste', 'drop'])('is offered back after a %s on the Zen page, by undo and after a reload', async (way) => {
    const panel = mount();
    await settle();
    const code = type(panel, 'one hour of work');
    window.dispatchEvent(new Event('pagehide'));
    document.documentElement.setAttribute('data-oc-zen', 'strip');
    const data = way === 'paste' ? { getData: () => '5 3', files: [] } : { files: [new File(['5 3'], 'a.txt')] };
    const event = Object.assign(new Event(way, { cancelable: true }), { clipboardData: data, dataTransfer: data });
    document.dispatchEvent(event);
    await vi.waitFor(() => {
      expect(code.value).toBe('5 3');
    });
    window.dispatchEvent(new Event('pagehide'));

    const reloaded = mount();
    const restore = await waitForButton(reloaded, 'Restore my draft');
    restore.click();
    expect(reloaded.querySelector<HTMLTextAreaElement>('.oc-editor__text')?.value).toBe('one hour of work');

    const undo = new KeyboardEvent('keydown', { code: 'KeyZ', key: 'z', ctrlKey: true, cancelable: true });
    (document.activeElement as HTMLElement | null)?.blur();
    document.dispatchEvent(undo);
    expect(code.value).toBe('one hour of work');
  });

  it('comes back with undo after a paste on the Zen page, whose editor stays closed', () => {
    const undo = fakeEditCommands();
    const panel = mount();
    const code = type(panel, 'my old code');
    document.documentElement.setAttribute('data-oc-zen', 'strip');
    const paste = Object.assign(new Event('paste', { cancelable: true }), {
      clipboardData: { getData: () => 'pasted', files: [] },
    });
    document.dispatchEvent(paste);
    expect(code.value).toBe('pasted');
    expect(panel.hasAttribute('data-oc-sheet')).toBe(false);
    undo();
    expect(code.value).toBe('my old code');
  });
});

describe('the submit box', () => {
  it('saves the last typing when the page goes away', async () => {
    type(mount(), 'typed just now');
    window.dispatchEvent(new Event('pagehide'));
    expect(await storedDraft()).toMatchObject({ code: 'typed just now' });
  });

  it('announces its result line', () => {
    expect(mount().querySelector('.oc-result')?.getAttribute('role')).toBe('status');
  });

  it('links to the log in page when signed out', () => {
    const link = mount('').querySelector('a.oc-submit__closed');
    expect(link?.textContent).toBe('Log in to submit from here.');
    expect(link?.getAttribute('href')).toBe(`/enter?back=${encodeURIComponent(location.pathname)}`);
  });

  it('gives back the unsent draft that a submission replaced', async () => {
    await saveDraft('2294A', 'tester', { code: 'half written', t: 5 });
    await saveSubmissionAsDraft('2294A', 'tester', 'rejected code');
    const panel = mount();
    const restore = await waitForButton(panel, 'Restore my draft');
    const code = panel.querySelector<HTMLTextAreaElement>('.oc-editor__text');
    expect(code?.value).toBe('rejected code');
    restore.click();
    expect(code?.value).toBe('half written');
    await vi.waitFor(async () => {
      expect(await storedDraft()).toEqual({ code: 'half written', t: 5 });
    });
  });
});

it('says only that the page has no form, and links the Submit page', () => {
  document.body.innerHTML = '';
  const problem = { contestId: 2294, index: 'A', basePath: '/contest/2294', kind: 'contest', key: '2294A' } as const;
  const panel = submitPanel({ problem, settings: DEFAULT_SETTINGS }, 'tester');
  expect(panel.textContent).toContain('This page has no form to submit with.');
  expect(panel.textContent).not.toMatch(/closed/i);
  expect(panel.querySelector('a')?.getAttribute('href')).toContain('/submit');
});

describe('code that cannot be stored', () => {
  it('says so in the submit box, in place of an older "Draft saved"', async () => {
    stubSite({});
    const panel = mount();
    await settle();
    vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValue(new Error('The disk is full'));
    type(panel, 'int main() {}');
    await vi.waitFor(() => {
      expect(panel.textContent).toContain('This code could not be saved in this browser. Copy it before you leave.');
    }, 3000);
    vi.restoreAllMocks();
  });
});

describe('the language of a draft', () => {
  const PYTHON = { value: '31', name: 'Python 3.13.2' };
  const languageIn = (panel: HTMLElement): HTMLSelectElement =>
    panel.querySelector<HTMLSelectElement>('.oc-lang-select')!;
  const codeIn = (panel: HTMLElement): string | undefined =>
    panel.querySelector<HTMLTextAreaElement>('.oc-editor__text')?.value;
  function mountWithPython(settings = DEFAULT_SETTINGS): HTMLElement {
    mount().remove();
    document
      .querySelector('[name=programTypeId]')
      ?.insertAdjacentHTML('beforeend', `<option value="${PYTHON.value}">${PYTHON.name}</option>`);
    const panel = submitPanel({ ...context, settings }, 'tester', { kind: 'problem', unmounted: testEnds.signal });
    document.body.append(panel);
    return panel;
  }
  function pick(panel: HTMLElement, value: string): void {
    languageIn(panel).value = value;
    languageIn(panel).dispatchEvent(new Event('change', { bubbles: true }));
  }
  const showsCode = (panel: HTMLElement, code: string): Promise<void> =>
    vi.waitFor(() => {
      expect(codeIn(panel)).toBe(code);
    });

  it('comes back with the code, although another language was picked elsewhere since', async () => {
    const panel = mountWithPython();
    pick(panel, '31');
    type(panel, 'print(1)');
    window.dispatchEvent(new Event('pagehide'));
    const again = mountWithPython({ ...DEFAULT_SETTINGS, lastLanguage: '91' });
    await showsCode(again, 'print(1)');
    expect(languageIn(again).value).toBe('31');
    expect(await storedDraft()).toMatchObject({ code: 'print(1)', lang: PYTHON });
    expect(again.querySelector('.oc-lang-trigger')?.getAttribute('title')).toContain('Python');
  });

  it('is stored with the same code when only the picker changes', async () => {
    const panel = mountWithPython();
    type(panel, 'print(1)');
    window.dispatchEvent(new Event('pagehide'));
    pick(panel, '31');
    await vi.waitFor(async () => {
      expect(await storedDraft()).toMatchObject({ code: 'print(1)', lang: PYTHON });
    });
    expect(codeIn(panel)).toBe('print(1)');
  });

  it('comes with the draft of another tab, also when only the language changed there', async () => {
    const panel = mountWithPython();
    await settle();
    await saveDraft('2294A', 'tester', { code: 'print(1)', t: 5, lang: PYTHON });
    await showsCode(panel, 'print(1)');
    expect(languageIn(panel).value).toBe('31');
    await saveDraft('2294A', 'tester', { code: 'print(1)', t: 6, lang: { value: '91', name: 'GNU G++23' } });
    await vi.waitFor(() => {
      expect(languageIn(panel).value).toBe('91');
    });
  });

  it('comes with the code of a submission page and with the draft that it replaced', async () => {
    await saveDraft('2294A', 'tester', { code: 'int x;', t: 5, lang: { value: '91', name: 'GNU G++23' } });
    await saveSubmissionAsDraft('2294A', 'tester', 'print(1)', { name: 'Python 3' });
    const panel = mountWithPython();
    await showsCode(panel, 'print(1)');
    expect(languageIn(panel).value).toBe('31');
    (await waitForButton(panel, 'Restore my draft')).click();
    expect(codeIn(panel)).toBe('int x;');
    expect(languageIn(panel).value).toBe('91');
  });

  it('is named when the page does not offer it, and stays with the draft until the person picks one', async () => {
    const kotlin = { value: '83', name: 'Kotlin 1.7.20' };
    await saveDraft('2294A', 'tester', { code: 'fun main() {}', t: 5, lang: kotlin });
    const panel = mountWithPython();
    await showsCode(panel, 'fun main() {}');
    expect(panel.textContent).toContain('Written in Kotlin 1.7.20, which this page does not offer.');
    expect(languageIn(panel).value).toBe('91');
    type(panel, 'fun main() { }');
    window.dispatchEvent(new Event('pagehide'));
    expect(await storedDraft()).toMatchObject({ lang: kotlin });
    pick(panel, '31');
    expect(await storedDraft()).toMatchObject({ lang: PYTHON });
  });

  it.each([
    ['1', { 'draft:2294A': { code: 'old code', t: 5 } }],
    ['2', { 'draft:2294A': { code: 'old code', t: 5, replaced: { code: 'older', t: 4 } } }],
  ])('is the one picked last for a draft of version %s', async (_, stored) => {
    await fakeBrowser.storage.local.set(stored);
    const panel = mountWithPython({ ...DEFAULT_SETTINGS, lastLanguage: '31' });
    await showsCode(panel, 'old code');
    expect(languageIn(panel).value).toBe('31');
  });

  it('follows an opened file, and the code that the file replaced stays beside it', async () => {
    fakeEditCommands();
    const panel = mountWithPython();
    await settle();
    type(panel, 'int main() { return 0; }');
    const input = panel.querySelector<HTMLInputElement>('input[type=file]');
    Object.defineProperty(input, 'files', { value: [new File(['print(1)'], 'a.py')] });
    input?.dispatchEvent(new Event('change'));
    await showsCode(panel, 'print(1)');
    await vi.waitFor(async () => {
      expect(await storedDraft()).toMatchObject({
        code: 'print(1)',
        lang: PYTHON,
        replaced: { code: 'int main() { return 0; }', lang: { value: '91' } },
      });
    });
    (await waitForButton(panel, 'Restore my draft')).click();
    expect(codeIn(panel)).toBe('int main() { return 0; }');
    expect(languageIn(panel).value).toBe('91');
    (await waitForButton(panel, 'Restore my draft')).click();
    expect(codeIn(panel)).toBe('print(1)');
  });
});

describe('a submit whose page the person leaves', () => {
  const settings = { ...DEFAULT_SETTINGS, verdictAnimation: false };
  const never = (): Promise<Response> => new Promise(() => undefined);
  // Pages of other tests, whose submit never got an answer, share this window.
  let questions: AbortSignal[] = [];
  let spy: { mockRestore(): void } | undefined;
  beforeEach(() => {
    questions = [];
    const add = window.addEventListener.bind(window);
    spy = vi
      .spyOn(window, 'addEventListener')
      .mockImplementation((type: string, listener: unknown, options?: unknown) => {
        const { signal } = (options ?? {}) as AddEventListenerOptions;
        if (type === 'beforeunload' && signal) questions.push(signal);
        add(type, listener as EventListener, options as AddEventListenerOptions);
      });
  });
  afterEach(() => {
    spy?.mockRestore();
  });
  /** Whether the browser would ask before the page goes. */
  const asksBeforeLeaving = (): boolean => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented && questions.some((signal) => !signal.aborted);
  };
  /** Codeforces does not answer: neither the fresh copy of the page nor, with `post`, the submit itself. */
  function stubSlowSite(slow: 'page' | 'post'): { posts: () => number } {
    let posts = 0;
    vi.stubGlobal('fetch', (_url: string, init: RequestInit = {}) => {
      if (init.method !== 'POST')
        return slow === 'page'
          ? never()
          : Promise.resolve(new Response('', { headers: { date: new Date(SERVER_NOW).toUTCString() } }));
      posts++;
      return never();
    });
    return { posts: () => posts };
  }
  const SERVER_NOW = Date.UTC(2026, 11, 25, 12);
  /** Loads the page again while the old one never got its answer. */
  function reload(): HTMLElement {
    testEnds.abort();
    testEnds = new AbortController();
    return mount('tester', settings);
  }
  const pressed = async (panel: HTMLElement): Promise<void> => {
    pressCtrlEnter(type(panel, 'int main() {}'));
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Sending to Codeforces');
    });
  };

  it('asks from the press until the answer, and never else', async () => {
    let answer: (response: Response) => void = () => undefined;
    stubSite({ submitAnswer: () => new Promise((resolve) => (answer = resolve)) });
    const panel = mount('tester', settings);
    await settle();
    const code = type(panel, 'int main() {}');
    expect(asksBeforeLeaving()).toBe(false);
    pressCtrlEnter(code);
    expect(asksBeforeLeaving()).toBe(true);
    await settle();
    expect(asksBeforeLeaving()).toBe(true);
    answer(pageOf({ status: 200, url: 'http://localhost/contest/2294/my', html: myPage('A') }));
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('#77');
    });
    expect(asksBeforeLeaving()).toBe(false);
  });

  it('does not ask once Codeforces refused the code', async () => {
    stubSite({ submitAnswer: { status: 403, url: 'http://localhost/contest/2294/problem/A', html: '' } });
    const panel = mount('tester', settings);
    pressCtrlEnter(type(panel, 'int main() {}'));
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('did not accept');
    });
    expect(asksBeforeLeaving()).toBe(false);
    const again = reload();
    await settle();
    expect(resultText(again)).toBe('');
  });

  it('says once that nothing was sent when the page went before that', async () => {
    const site = stubSlowSite('page');
    await pressed(mount('tester', settings));
    const panel = reload();
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Nothing was submitted. Press Submit to send what is in the box.');
    });
    expect(panel.querySelector<HTMLTextAreaElement>('.oc-editor__text')?.value).toBe('int main() {}');
    expect(site.posts()).toBe(0);
    const again = reload();
    await settle();
    expect(resultText(again)).toBe('');
  });

  it('says that nobody knows when the code was on its way, links the submissions and sends nothing by itself', async () => {
    const site = stubSlowSite('post');
    await pressed(mount('tester', settings));
    await vi.waitFor(() => {
      expect(site.posts()).toBe(1);
    });
    for (const panel of [reload(), reload()]) {
      await vi.waitFor(() => {
        expect(resultText(panel)).toContain('Codeforces may have it. Look in My submissions before you press Submit');
      });
      expect(panel.querySelector('.oc-result a')?.getAttribute('href')).toBe('/contest/2294/my');
      expect(panel.querySelector<HTMLTextAreaElement>('.oc-editor__text')?.value).toBe('int main() {}');
    }
    expect(site.posts()).toBe(1);
    expect(callApi).not.toHaveBeenCalled();
  });

  it.each([
    ['older', -60_000, 'Codeforces may have it.'],
    ['newer', 5000, 'Submission #78 of this problem came after a submit that got no answer'],
  ])('knows the submission from a list whose last one is %s than the press', async (_, later, text) => {
    const site = stubSlowSite('post');
    await pressed(mount('tester', settings));
    await vi.waitFor(() => {
      expect(site.posts()).toBe(1);
    });
    const panel = reload();
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Codeforces may have it.');
    });
    const lastAt = (SERVER_NOW + later) / 1000;
    await noteSeenSubmit({ key: '2294A', lastId: 78, lastAt } as ProblemProgress, 'tester');
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain(text);
    });
  });

  it('claims nothing about code that was written later, and sends it on a press', async () => {
    const site = stubSlowSite('post');
    await pressed(mount('tester', settings));
    await vi.waitFor(() => {
      expect(site.posts()).toBe(1);
    });
    const panel = reload();
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('Codeforces may have');
    });
    const code = type(panel, 'the next idea');
    await noteSeenSubmit(
      { key: '2294A', lastId: 78, lastAt: SERVER_NOW / 1000 + 5, lastVerdict: 'OK' } as ProblemProgress,
      'tester',
    );
    await vi.waitFor(() => {
      expect(resultText(panel)).toContain('#78');
    });
    expect(resultText(panel)).not.toContain('your code');
    expect(resultText(panel)).toContain('did not check');
    window.dispatchEvent(new Event('pagehide'));
    await settle();
    expect(await readDraft('2294A', 'tester')).toMatchObject({ code: 'the next idea' });
    expect((await readDraft('2294A', 'tester'))?.sent).toBeUndefined();
    pressCtrlEnter(code);
    await vi.waitFor(() => {
      expect(site.posts()).toBe(2);
    });
  });

  it('says nothing to another person, or about another problem', async () => {
    stubSlowSite('post');
    await pressed(mount('tester', settings));
    testEnds.abort();
    testEnds = new AbortController();
    const panel = mount('somebody', settings);
    await settle();
    expect(resultText(panel)).toBe('');
  });
});

/** The problem page gives its box no end, as it stays as long as the page. */
describe('a box without an end', () => {
  it('hears the verdict of a submit', async () => {
    await fakeBrowser.storage.local.clear();
    stubSite({});
    testEnds = new AbortController();
    mount();
    const panel = submitPanel(context, 'tester');
    document.body.replaceChildren(document.querySelector('#sidebar')!, panel);
    await trackSubmission({ id: 91, key: '2294A', cid: 2294, name: 'A', handle: 'tester' });
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-result')?.textContent).toContain('#91');
    });
    await updateLiveState((state) => {
      Object.assign(state.subs['91']!, { verdict: 'WRONG_ANSWER', doneAt: Date.now() });
    });
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-result')?.textContent).toContain('Wrong answer');
    });
    testEnds.abort();
    stopLivePoller();
  });
});
