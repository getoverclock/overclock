import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ContentScriptContext } from 'wxt/utils/content-script-context';

import { isExtensionGone, reloadUnlessTextIsLost, watchExtensionContext } from '@/core/features/extension-context';
import { readDraft, saveDraft } from '@/platforms/codeforces/drafts';
import { stopLivePoller } from '@/platforms/codeforces/live-poller';
import { trackSubmission } from '@/platforms/codeforces/live-submissions';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { submitPanel } from './submit-panel';

const { callApi } = vi.hoisted(() => ({ callApi: vi.fn() }));
vi.mock('@/platforms/codeforces/api/client', () => ({ callApi }));

vi.mock('@/platforms/codeforces/live-poller', async (original) => ({
  ...(await original<object>()),
  startLivePoller: () => Promise.resolve(),
}));

const PROBLEM = { contestId: 2294, index: 'A', basePath: '/contest/2294', kind: 'contest' as const, key: '2294A' };
const ACCEPTED = `<table><tr data-submission-id="77">
  <td><span class="format-time">Dec/19/2026 19:26</span></td><td><a href="/profile/tester">tester</a></td>
  <td><a href="/contest/2294/problem/A">A</a></td></tr></table>
  <span class="format-timewithseconds">Dec/19/2026 19:26:16</span>`;
const CODE = 'int main() {\n  return 42;\n}';
const { id } = fakeBrowser.runtime;

const acceptedPage = (): Response => {
  const page = new Response(ACCEPTED);
  Object.defineProperty(page, 'url', { value: 'http://localhost/contest/2294/my' });
  return page;
};

/** As Chrome does it: the old script stays, and every call to the extension throws at once. */
function updateExtension(): void {
  Object.assign(fakeBrowser.runtime, { id: undefined });
  for (const name of ['get', 'set', 'remove'] as const)
    vi.spyOn(fakeBrowser.storage.local, name).mockImplementation(() => {
      throw new Error('Extension context invalidated.');
    });
  isExtensionGone();
}

describe('the submit box once the extension was updated', () => {
  const reload = vi.fn();
  let testEnds: AbortController;

  function mount(settings = DEFAULT_SETTINGS, handle = 'tester'): HTMLElement {
    document.body.innerHTML = `
      <div id="sidebar"><form class="submitForm" action="/contest/2294/problem/A">
        <input name="submittedProblemIndex" value="A"><input type="hidden" name="source">
        <select name="programTypeId"><option value="91" selected>GNU G++23</option><option value="70">PyPy 3</option></select>
      </form></div>
      <div class="sample-test"><div class="input"><pre>1</pre></div><div class="output"><pre>2</pre></div></div>`;
    testEnds = new AbortController();
    const panel = submitPanel({ problem: PROBLEM, settings }, handle, {
      kind: 'problem',
      unmounted: testEnds.signal,
    });
    document.body.append(panel);
    return panel;
  }
  const box = (panel: HTMLElement): HTMLTextAreaElement => panel.querySelector('.oc-editor__text')!;
  const type = (panel: HTMLElement, text = CODE): void => {
    box(panel).value = text;
    box(panel).dispatchEvent(new Event('input', { bubbles: true }));
  };
  const button = (panel: HTMLElement, label: string): HTMLButtonElement =>
    [...panel.querySelectorAll('button')].find(({ textContent }) => textContent.startsWith(label))!;
  const result = (panel: HTMLElement): string => panel.querySelector('.oc-result')!.textContent;
  const settled = async (panel: HTMLElement): Promise<void> => {
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-result .oc-spinner')).toBeNull();
      expect(result(panel)).not.toBe('');
    });
  };
  /** Codeforces answers the fresh form at once and a submit with `answer`. */
  const stubSite = (
    answer: () => Promise<Response>,
    form = (): Promise<Response> => Promise.resolve(new Response()),
  ) => {
    const sent = vi.fn();
    vi.stubGlobal('fetch', (_url: string, init: RequestInit = {}) => {
      if (init.method !== 'POST') return form();
      sent();
      return answer();
    });
    return sent;
  };

  beforeEach(async () => {
    await fakeBrowser.storage.local.clear();
    sessionStorage.clear();
    callApi.mockReset().mockRejectedValue(new Error('no answer'));
    vi.spyOn(location, 'reload').mockImplementation(reload);
    reload.mockClear();
    watchExtensionContext(new ContentScriptContext('test'), 'form[data-written]');
  });

  afterEach(() => {
    testEnds.abort();
    stopLivePoller();
    document.querySelector<HTMLElement>('.oc-reload-notice-close')?.click();
    document.documentElement.removeAttribute('data-oc-unkept-text');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Object.assign(fakeBrowser.runtime, { id });
  });

  it('gives the code of one account to no other after the reload, and back to its writer', async () => {
    const old = mount();
    updateExtension();
    type(old);
    window.dispatchEvent(new Event('pagehide'));
    testEnds.abort();
    vi.restoreAllMocks();
    Object.assign(fakeBrowser.runtime, { id });
    watchExtensionContext(new ContentScriptContext('test'), 'form[data-written]');
    const ofNext = mount(DEFAULT_SETTINGS, 'next');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(box(ofNext).value).toBe('');
    expect(Object.keys(await fakeBrowser.storage.local.get(null)).filter((key) => key.includes('@next'))).toEqual([]);
    testEnds.abort();
    const again = mount(DEFAULT_SETTINGS, 'Tester');
    await vi.waitFor(() => {
      expect(box(again).value).toBe(CODE);
    });
  });

  describe('with other code from another tab', () => {
    const NEWER = 'int main() { return 43; }';
    const EARLIEST = 'int main() { return 1; }';
    const restore = 'Restore';
    const later = () => new Promise((resolve) => setTimeout(resolve, 5));
    /** The old tab goes away, and the page loads with the new script. */
    function load(): HTMLElement {
      testEnds.abort();
      vi.restoreAllMocks();
      Object.assign(fakeBrowser.runtime, { id });
      watchExtensionContext(new ContentScriptContext('test'), 'form[data-written]');
      return mount();
    }
    const shows = (panel: HTMLElement, text: string) =>
      vi.waitFor(() => {
        expect(box(panel).value).toBe(text);
      });
    /** The update came, so the old tab hears of no change any more, but it has not looked yet. */
    const cutOff = (): void => {
      fakeBrowser.storage.onChanged.removeAllListeners();
    };
    async function typeAfterUpdate(): Promise<void> {
      const old = mount();
      updateExtension();
      type(old);
      window.dispatchEvent(new Event('pagehide'));
      await later();
    }

    it('shows the newer code after a late reload, and each code comes back in turn', async () => {
      await typeAfterUpdate();
      vi.restoreAllMocks();
      const replaced = { code: EARLIEST, t: 1 };
      await saveDraft('2294A', 'tester', { code: NEWER, t: Date.now(), replaced });
      const panel = load();
      await shows(panel, NEWER);
      button(panel, restore).click();
      await shows(panel, CODE);
      button(panel, restore).click();
      await shows(panel, EARLIEST);
      button(panel, restore).click();
      await shows(panel, NEWER);
    });

    it('shows the code that Codeforces has when it is newer, and offers the kept one', async () => {
      await typeAfterUpdate();
      vi.restoreAllMocks();
      await saveDraft('2294A', 'tester', { code: NEWER, t: Date.now(), sent: '77' });
      const panel = load();
      await shows(panel, NEWER);
      button(panel, restore).click();
      await shows(panel, CODE);
    });

    it('goes by the time of writing in a tab that hears of the update late', async () => {
      const old = mount();
      type(old);
      window.dispatchEvent(new Event('pagehide'));
      await vi.waitFor(async () => {
        expect((await readDraft('2294A', 'tester'))?.code).toBe(CODE);
      });
      await later();
      cutOff();
      await saveDraft('2294A', 'tester', { code: NEWER, t: Date.now() });
      await later();
      updateExtension();
      button(old, 'Reload to submit').click();
      const panel = load();
      await shows(panel, NEWER);
      expect(button(panel, restore)).toBeDefined();
    });

    it('offers the older code of the other tab at once when the kept code is newer', async () => {
      await saveDraft('2294A', 'tester', { code: EARLIEST, t: 1 });
      const old = mount();
      await shows(old, EARLIEST);
      cutOff();
      await saveDraft('2294A', 'tester', { code: NEWER, t: Date.now() });
      updateExtension();
      await later();
      type(old);
      window.dispatchEvent(new Event('pagehide'));
      const panel = load();
      await shows(panel, CODE);
      button(panel, restore).click();
      await shows(panel, NEWER);
      button(panel, restore).click();
      await shows(panel, CODE);
    });

    it('says nothing of the draft that the kept code goes on from', async () => {
      await saveDraft('2294A', 'tester', { code: EARLIEST, t: 1 });
      const old = mount();
      await shows(old, EARLIEST);
      updateExtension();
      type(old);
      window.dispatchEvent(new Event('pagehide'));
      const panel = load();
      await shows(panel, CODE);
      expect(button(panel, restore)).toBeUndefined();
    });

    it('keeps the older code when the tab with the newer one saves again', async () => {
      await typeAfterUpdate();
      const kept = Object.entries(sessionStorage) as [string, string][];
      sessionStorage.clear();
      const writer = load();
      type(writer, NEWER);
      window.dispatchEvent(new Event('pagehide'));
      await vi.waitFor(async () => {
        expect((await readDraft('2294A', 'tester'))?.code).toBe(NEWER);
      });
      for (const [key, text] of kept) sessionStorage.setItem(key, text);
      const [writerPage, writerEnds] = [document.body.firstElementChild!, testEnds];
      const late = mount();
      await shows(late, NEWER);
      await vi.waitFor(async () => {
        expect((await readDraft('2294A', 'tester'))?.replaced?.code).toBe(CODE);
      });
      document.body.append(writerPage);
      type(writer, `${NEWER} // more`);
      window.dispatchEvent(new Event('pagehide'));
      await vi.waitFor(async () => {
        expect(await readDraft('2294A', 'tester')).toMatchObject({
          code: `${NEWER} // more`,
          replaced: { code: CODE },
        });
      });
      writerEnds.abort();
    });
  });

  it('says that nothing was sent when the update came before the request left', async () => {
    const sent = stubSite(
      () => Promise.resolve(acceptedPage()),
      () => {
        updateExtension();
        return Promise.resolve(new Response());
      },
    );
    const panel = mount();
    type(panel);
    button(panel, 'Submit').click();
    await settled(panel);
    expect(result(panel)).toContain('Nothing was submitted');
    expect(sent).not.toHaveBeenCalled();
    expect(button(panel, 'Reload to submit').disabled).toBe(false);
  });

  it('says that Codeforces has the code when the update came while it was sent', async () => {
    stubSite(() => {
      updateExtension();
      return Promise.resolve(acceptedPage());
    });
    const panel = mount();
    type(panel);
    button(panel, 'Submit').click();
    await settled(panel);
    expect(result(panel)).toContain('Codeforces has your code');
  });

  it('sends the person to My submissions when nobody knows', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubSite(() => {
      updateExtension();
      return Promise.reject(new TypeError('Failed to fetch'));
    });
    const panel = mount();
    type(panel);
    button(panel, 'Submit').click();
    await vi.advanceTimersByTimeAsync(60_000);
    vi.useRealTimers();
    await settled(panel);
    expect(result(panel)).toContain('may already have your code');
    expect(result(panel)).not.toMatch(/Nothing was|not sent/);
    expect(panel.querySelector('.oc-result a')?.getAttribute('href')).toContain('/my');
  });

  it('does not wait for samples that nobody runs any more', async () => {
    const sent = stubSite(() => Promise.resolve(acceptedPage()));
    const panel = mount({ ...DEFAULT_SETTINGS, samplesBeforeSubmit: true });
    type(panel);
    const key = STORAGE_KEYS.keptTests('2294A');
    vi.spyOn(fakeBrowser.storage.local, 'get').mockImplementation((asked?: unknown) => {
      if (!JSON.stringify(asked).includes(key)) return Promise.resolve({});
      updateExtension();
      throw new Error('Extension context invalidated.');
    });
    button(panel, 'Submit').click();
    await settled(panel);
    expect(result(panel)).toMatch(/Nothing was submitted/);
    expect(sent).not.toHaveBeenCalled();
  });

  it('asks for a reload where a verdict was still awaited', async () => {
    await trackSubmission({ id: '77', key: '2294A', handle: 'tester', name: 'A', cid: 2294 });
    const panel = mount();
    await vi.waitFor(() => {
      expect(result(panel)).toContain('#77');
    });
    updateExtension();
    expect(result(panel)).toContain('Codeforces has your code. Reload the page to see the verdict');
    expect(panel.querySelector('.oc-spinner')).toBeNull();
  });

  describe('Reload to submit', () => {
    it('brings back the code, its language and the caret, and sends nothing', async () => {
      const sent = stubSite(() => Promise.resolve(acceptedPage()));
      const panel = mount();
      type(panel);
      const language = panel.querySelector('select')!;
      language.value = '70';
      language.dispatchEvent(new Event('change', { bubbles: true }));
      await vi.waitFor(() => {
        expect(panel.querySelector('.oc-editor-card__status')!.textContent).not.toBe('');
      });
      updateExtension();
      box(panel).setSelectionRange(5, 9);
      button(panel, 'Reload to submit').click();
      expect(reload).toHaveBeenCalledOnce();

      testEnds.abort();
      vi.restoreAllMocks();
      Object.assign(fakeBrowser.runtime, { id });
      watchExtensionContext(new ContentScriptContext('test'), 'form[data-written]');
      const next = mount();
      await vi.waitFor(() => {
        expect(box(next).value).toBe(CODE);
      });
      expect([box(next).selectionStart, box(next).selectionEnd]).toEqual([5, 9]);
      expect(next.querySelector('select')!.value).toBe('70');
      expect(next.querySelector('.oc-editor-card__status')!.textContent).toContain('Your code is still here');
      expect(button(next, 'Submit').disabled).toBe(false);
      expect(sent).not.toHaveBeenCalled();
    });

    const failing: [string, Partial<Storage>][] = [
      [
        'refuses',
        {
          setItem: () => {
            throw new DOMException('denied', 'SecurityError');
          },
        },
      ],
      [
        'is full',
        {
          setItem: () => {
            throw new DOMException('full', 'QuotaExceededError');
          },
        },
      ],
      ['gives back another text', { setItem: () => undefined, getItem: () => 'int main() {' }],
    ];
    it.each(failing)('keeps the page and offers a copy when the storage %s', async (_, storage) => {
      const panel = mount();
      type(panel);
      await new Promise((resolve) => setTimeout(resolve));
      updateExtension();
      vi.stubGlobal('sessionStorage', { removeItem: () => undefined, getItem: () => null, ...storage });
      button(panel, 'Reload to submit').click();
      expect(reload).not.toHaveBeenCalled();
      expect(button(panel, 'Send with the form of Codeforces')).toBeDefined();

      const copied = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'));
      button(panel, 'Copy the code').click();
      await vi.waitFor(() => {
        expect(result(panel)).toContain('It is selected');
      });
      expect([box(panel).selectionStart, box(panel).selectionEnd]).toEqual([0, CODE.length]);
      expect(reload).not.toHaveBeenCalled();

      copied.mockResolvedValue();
      button(panel, 'Reload to submit').click();
      button(panel, 'Copy the code').click();
      await vi.waitFor(() => {
        expect(result(panel)).toContain('Your code is copied');
      });
      expect(copied).toHaveBeenLastCalledWith(CODE);
      expect(reload).not.toHaveBeenCalled();
    });

    it('offers the copy also when the person presses Reload in the notice', async () => {
      const panel = mount();
      type(panel);
      await new Promise((resolve) => setTimeout(resolve));
      updateExtension();
      vi.stubGlobal('sessionStorage', { ...failing[1]![1], removeItem: () => undefined, getItem: () => null });
      const inNotice = (): HTMLElement => document.querySelector<HTMLElement>('.oc-reload-notice .oc-btn-primary')!;
      inNotice().click();
      expect(reload).not.toHaveBeenCalled();
      expect(inNotice().textContent).toBe('Reload anyway');
      const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
      button(panel, 'Copy the code').click();
      await vi.waitFor(() => {
        expect(result(panel)).toContain('Your code is copied');
      });
      expect(copied).toHaveBeenCalledWith(CODE);
      button(panel, 'Reload the page').click();
      expect(reload).toHaveBeenCalledOnce();
    });

    it('says that nothing was copied where the browser has no clipboard', async () => {
      const panel = mount();
      type(panel);
      await new Promise((resolve) => setTimeout(resolve));
      updateExtension();
      vi.stubGlobal('sessionStorage', { ...failing[1]![1], removeItem: () => undefined, getItem: () => null });
      button(panel, 'Reload to submit').click();
      vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue(undefined as unknown as Clipboard);
      button(panel, 'Copy the code').click();
      await vi.waitFor(() => {
        expect(result(panel)).toContain('It is selected');
      });
      expect(result(panel)).not.toContain('is copied');
      expect([box(panel).selectionStart, box(panel).selectionEnd]).toEqual([0, CODE.length]);
      expect(reload).not.toHaveBeenCalled();
    });

    it('is the one way of Ctrl + Enter too', () => {
      const sent = stubSite(() => Promise.resolve(acceptedPage()));
      const panel = mount();
      type(panel);
      updateExtension();
      box(panel).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }),
      );
      expect(reload).toHaveBeenCalledOnce();
      expect(sent).not.toHaveBeenCalled();
    });
  });

  it('brings back the input of a custom test too', async () => {
    const open = (): HTMLTextAreaElement => {
      document.body.innerHTML = `<form class="customtest" action="/problemset/customtest">
        <select name="programTypeId"><option value="91" selected>GNU G++23</option></select>
        <textarea name="source"></textarea><textarea name="input"></textarea><textarea name="output"></textarea></form>`;
      testEnds = new AbortController();
      const form = document.querySelector('form')!;
      const page = { kind: 'customtest' as const, form, unmounted: testEnds.signal };
      const panel = submitPanel({ problem: PROBLEM, settings: DEFAULT_SETTINGS }, 'tester', page);
      form.append(panel);
      type(panel);
      return form.querySelector<HTMLTextAreaElement>('textarea[name=input]')!;
    };
    const input = open();
    input.value = '3\n1 2 3';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    updateExtension();
    reloadUnlessTextIsLost();
    expect(reload).toHaveBeenCalledOnce();
    testEnds.abort();
    vi.restoreAllMocks();
    Object.assign(fakeBrowser.runtime, { id });
    const next = open();
    await vi.waitFor(() => {
      expect(next.value).toBe('3\n1 2 3');
    });
  });
});
