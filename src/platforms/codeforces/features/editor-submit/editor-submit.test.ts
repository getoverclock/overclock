import { fakeBrowser } from 'wxt/testing/fake-browser';

import { saveDraft } from '@/platforms/codeforces/drafts';
import type { EditorNews, TakeAnswer, WaitingRequest } from '@/platforms/codeforces/editor-submit/messages';
import { EDITOR_SUBMIT_KEY } from '@/platforms/codeforces/editor-submit/options';
import { drawRequestCard } from '@/platforms/codeforces/editor-submit/request-card';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { DEFAULT_SETTINGS } from '@/settings/settings';

vi.mock('@/platforms/codeforces/api/client', () => ({ callApi: () => new Promise(() => undefined) }));

const CODE = 'int main() { return 0; }';
const DRAFT_KEY = STORAGE_KEYS.draft('2294A@tester');
const settings = { ...DEFAULT_SETTINGS, samplesBeforeSubmit: false };
const checkedSettings = { ...DEFAULT_SETTINGS, samplesBeforeSubmit: true };

describe('code from the editor on its problem page', () => {
  let request: WaitingRequest | null;
  let answer: TakeAnswer | null;
  let asked: string[];
  let sent: { source: string; language: string }[];
  let hear: (news: EditorNews) => void;

  /** Every test gets fresh modules, because a page has one submit box for its whole life. */
  async function openPage({ handle = 'tester', draft = '', on = true, samples = false } = {}): Promise<void> {
    vi.resetModules();
    await fakeBrowser.storage.local.set({ [EDITOR_SUBMIT_KEY]: { on, port: 27121 } });
    if (draft) await saveDraft('2294A', 'tester', { code: draft, t: 5 });
    document.body.innerHTML = `
      <div id="sidebar"><form class="submitForm" action="/contest/2294/problem/A">
        <input name="submittedProblemIndex" value="A">
        <select name="programTypeId"><option value="91" selected>GNU G++23</option><option value="31">Python 3</option></select>
      </form></div>
      <div class="sample-test"><div class="input"><pre>1</pre></div><div class="output"><pre>2</pre></div></div>`;
    window.ocDrawEditorRequestCard = drawRequestCard;
    const { submitPanel } = await import('@/platforms/codeforces/features/problem-page/submit-panel');
    const { editorSubmit } = await import('./index');
    const problem = { contestId: 2294, index: 'A', basePath: '/contest/2294', kind: 'contest', key: '2294A' } as const;
    document.body.append(submitPanel({ problem, settings: samples ? checkedSettings : settings }, handle));
    await editorSubmit.start(new URL('https://codeforces.com/contest/2294/problem/A'));
  }
  const card = (): HTMLElement | null => document.querySelector('.oc-from-editor');
  const box = (): string | undefined => document.querySelector<HTMLTextAreaElement>('.oc-editor__text')?.value;
  const press = (label: string): void => {
    [...(card()?.querySelectorAll('button') ?? [])].find(({ textContent }) => textContent === label)?.click();
  };
  const readyCard = (): Promise<void> =>
    vi.waitFor(
      () => {
        const submit = card()?.querySelector<HTMLButtonElement>('.oc-button--primary');
        expect(submit?.disabled).toBe(false);
      },
      { timeout: 3000 },
    );
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60));

  beforeEach(() => {
    fakeBrowser.reset();
    request = { id: 'one', path: '/contest/2294/problem/A', key: '2294A', code: CODE, expiresAt: Date.now() + 600_000 };
    answer = { taken: true };
    asked = [];
    sent = [];
    hear = () => undefined;
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(((message: { type: string; ask?: string }) => {
      if (message.type !== 'oc-editor-submit') return Promise.resolve();
      asked.push(message.ask ?? '');
      return Promise.resolve(message.ask === 'request' ? request : message.ask === 'take' ? answer : null);
    }) as never);
    vi.spyOn(fakeBrowser.runtime.onMessage, 'addListener').mockImplementation(((listener: (m: unknown) => void) => {
      hear = (news) => {
        listener({ type: 'oc-editor-submit-news', ...news });
      };
    }) as never);
    vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
      if (url === '/data/customtest')
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        });
      if (init.method === 'POST') {
        const form = init.body as FormData;
        sent.push({ source: form.get('source') as string, language: form.get('programTypeId') as string });
      }
      return Promise.resolve(new Response('', { status: 403 }));
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('asks the worker nothing while the switch is off', async () => {
    await openPage({ on: false });
    await settle();
    expect(asked).toEqual([]);
    expect(card()).toBeNull();
  });

  it('goes through the submit box after one press, in the language of the card, and leaves an own draft aside', async () => {
    await openPage({ draft: 'half written' });
    await readyCard();
    expect(box()).toBe('half written');
    expect(sent).toEqual([]);
    const select = card()?.querySelector('select');
    if (select) select.value = '31';
    press('Submit');
    press('Submit');
    await vi.waitFor(() => {
      expect(sent).toEqual([{ source: CODE, language: '31' }]);
    });
    await settle();
    expect(sent).toHaveLength(1);
    expect(card()).toBeNull();
    expect(box()).toBe(CODE);
    expect((await fakeBrowser.storage.local.get(DRAFT_KEY))[DRAFT_KEY]).toMatchObject({
      code: CODE,
      replaced: { code: 'half written' },
    });
  });

  it('sends the code of the card when another tab saves other code after the press, and sets that aside', async () => {
    await openPage();
    await readyCard();
    let isSwapped = false;
    fakeBrowser.storage.onChanged.addListener(async (changes) => {
      if (isSwapped || !(DRAFT_KEY in changes)) return;
      isSwapped = true;
      await saveDraft('2294A', 'tester', { code: 'of another tab', t: 9 });
    });
    press('Submit');
    await vi.waitFor(() => {
      expect(sent).toEqual([{ source: CODE, language: '91' }]);
    });
    expect(isSwapped).toBe(true);
    expect(box()).toBe(CODE);
    [...document.querySelectorAll('button')].find(({ textContent }) => textContent === 'Restore my draft')?.click();
    expect(box()).toBe('of another tab');
  });

  it('sends the code of the card when another tab changes the box while the samples run', async () => {
    await openPage({ samples: true });
    await readyCard();
    press('Submit');
    const submitNow = await vi.waitFor(() => {
      const found = [...document.querySelectorAll('button')].find(({ textContent }) =>
        textContent.startsWith('Submit now'),
      );
      if (!found) throw new Error('no way past the samples');
      return found;
    });
    await saveDraft('2294A', 'tester', { code: 'of another tab', t: 9 });
    await vi.waitFor(() => {
      expect(box()).toBe('of another tab');
    });
    submitNow.click();
    await vi.waitFor(() => {
      expect(sent).toEqual([{ source: CODE, language: '91' }]);
    });
  });

  it('names a dropped submission for another problem on the card, without drawing it again', async () => {
    await openPage();
    await readyCard();
    const before = card();
    request = { ...request!, passedOver: '1850B' };
    hear({ news: 'changed' });
    await vi.waitFor(() => {
      expect(card()?.textContent).toContain('Your editor also sent 1850B');
    });
    expect(card()).toBe(before);
  });

  it('changes nothing with Cancel', async () => {
    await openPage({ draft: 'half written' });
    await readyCard();
    press('Cancel');
    await settle();
    expect(card()).toBeNull();
    expect(asked).toEqual(['request', 'cancel']);
    expect(box()).toBe('half written');
    expect(sent).toEqual([]);
  });

  it.each([
    [{ taken: false, waitMs: 4200 }, 'Submit again in 5 seconds.'],
    [{ taken: false, gone: true }, 'no longer waits'],
    [null, 'Overclock did not answer.'],
  ] as const)('sends nothing when the worker answers %o', async (given, text) => {
    answer = given;
    await openPage();
    await readyCard();
    press('Submit');
    await vi.waitFor(() => {
      expect(card()?.textContent).toContain(text);
    });
    expect(sent).toEqual([]);
  });

  it('sends nothing when the draft cannot be set aside', async () => {
    await openPage({ draft: 'half written' });
    await readyCard();
    vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValue(new Error('full'));
    press('Submit');
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-result')?.textContent).toContain('nothing was submitted');
    });
    expect(sent).toEqual([]);
    expect(box()).toBe('half written');
  });

  it('shows newer code in place of the card, and no card once nothing waits', async () => {
    await openPage();
    await readyCard();
    request = { ...request!, id: 'two', code: 'newer' };
    hear({ news: 'changed' });
    await vi.waitFor(() => {
      expect(card()?.querySelector('.oc-from-editor__code')?.textContent).toBe('newer');
    });
    expect(document.querySelectorAll('.oc-from-editor')).toHaveLength(1);
    expect(card()?.textContent).toContain('Newer code from your editor.');
    request = null;
    hear({ news: 'changed' });
    await vi.waitFor(() => {
      expect(card()).toBeNull();
    });
  });

  it('says why when the page has no box to submit from', async () => {
    await openPage({ handle: '' });
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-toast')?.textContent).toContain('Log in to Codeforces');
    });
    expect(asked).toContain('no-box');
    expect(asked).not.toContain('cancel');
    expect(card()).toBeNull();
  });

  it('shows the reason of a refused submission as text', async () => {
    request = null;
    await openPage();
    hear({ news: 'refused', text: 'The code for <b>2294A</b> is empty.' });
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-toast')?.textContent).toContain('<b>2294A</b> is empty.');
    });
    expect(document.querySelector('.oc-toast b')).toBeNull();
  });
});
