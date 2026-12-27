import { fakeBrowser } from 'wxt/testing/fake-browser';

import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { DEFAULT_SETTINGS } from '@/settings/settings';
import { clickFromPageScript, pageScriptEvent } from '@@/tools/test-setup/page-script-event';

import { submitPanel } from './submit-panel';

// A submit whose connection fails looks for the code through the API.
vi.mock('@/platforms/codeforces/api/client', () => ({ callApi: () => new Promise(() => undefined) }));

function nativeSubmitForm(): HTMLFormElement {
  document.body.innerHTML = `
    <form class="submit-form" action="/contest/2294/submit">
      <select name="submittedProblemIndex"><option value="A" selected>A</option></select>
      <select name="programTypeId"><option value="91" selected>GNU G++23</option><option value="31">Python 3</option></select>
      <textarea name="source"></textarea>
    </form>`;
  const form = document.querySelector('form');
  if (!form) throw new Error('no form');
  return form;
}

function mountOnSubmitPage(form: HTMLFormElement, unmounted = new AbortController().signal): HTMLElement {
  const context = {
    problem: { contestId: 2294, index: '', basePath: '/contest/2294', kind: 'contest' as const, key: '' },
    settings: DEFAULT_SETTINGS,
  };
  const panel = submitPanel(context, 'tester', { kind: 'submit', form, problemKey: () => '2294A', unmounted });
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

function button(panel: HTMLElement, label: string): HTMLButtonElement {
  const found = [...panel.querySelectorAll('button')].find((candidate) => candidate.textContent.startsWith(label));
  if (!found) throw new Error(`no ${label} button`);
  return found;
}

describe('submitPanel on a submit page', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('gives the code and the language to the hidden native form', () => {
    const form = nativeSubmitForm();
    const panel = mountOnSubmitPage(form);
    type(panel, 'int main() {}');
    const language = panel.querySelector<HTMLSelectElement>('.oc-lang-select');
    if (!language) throw new Error('no language select');
    language.value = '31';
    language.dispatchEvent(new Event('change'));
    expect(form.querySelector('textarea')?.value).toBe('int main() {}');
    expect(form.querySelector<HTMLSelectElement>('[name=programTypeId]')?.value).toBe('31');
    expect(panel.querySelector('.oc-editor-card__sub')?.textContent).toBe('2294A');
  });

  it('drops the empty code error once the user types', async () => {
    const panel = mountOnSubmitPage(nativeSubmitForm());
    button(panel, 'Submit').disabled = false;
    button(panel, 'Submit').click();
    await Promise.resolve();
    expect(panel.querySelector('.oc-editor-card')?.classList.contains('is-invalid')).toBe(true);
    type(panel, 'int x;');
    expect(panel.querySelector('.oc-editor-card')?.classList.contains('is-invalid')).toBe(false);
    expect(panel.querySelector('.oc-result')?.textContent).toBe('');
  });

  it('saves the typed code when it goes away, and nothing after that', async () => {
    vi.useFakeTimers();
    try {
      const page = new AbortController();
      type(mountOnSubmitPage(nativeSubmitForm(), page.signal), 'int main() {}');
      page.abort();
      const key = STORAGE_KEYS.draft('2294A@tester');
      expect((await fakeBrowser.storage.local.get(key))[key]).toMatchObject({ code: 'int main() {}' });
      await fakeBrowser.storage.local.set({ [key]: { code: 'of the next card', t: 1 } });
      await vi.advanceTimersByTimeAsync(1000);
      expect((await fakeBrowser.storage.local.get(key))[key]).toEqual({ code: 'of the next card', t: 1 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the Undo note after Clear when the draft save runs', async () => {
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => true });
    const panel = mountOnSubmitPage(nativeSubmitForm());
    type(panel, 'int main() {}');
    button(panel, 'Clear').click();
    type(panel, '');
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(panel.querySelector('.oc-draft-note button')?.textContent).toBe('Undo');
  });
});

describe('submitPanel pressed by a page script', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('sends nothing on a synthetic click or Ctrl Enter', async () => {
    const fetchStub = vi.fn(() => Promise.reject(new Error('stub')));
    vi.stubGlobal('fetch', fetchStub);
    const panel = mountOnSubmitPage(nativeSubmitForm());
    const code = type(panel, 'int main() {}');
    clickFromPageScript(button(panel, 'Submit'));
    code.dispatchEvent(pageScriptEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchStub).not.toHaveBeenCalled();
    button(panel, 'Submit').click();
    await vi.waitFor(() => {
      expect(fetchStub).toHaveBeenCalledOnce();
    });
  });
});

describe('submitPanel with a changed form address', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it.each(['https://evil.example/submit', '//evil.example/submit', 'javascript:alert(1)', 'data:text/html,x'])(
    'keeps the code and the CSRF token from %s',
    async (action) => {
      const fetchStub = vi.fn(() => Promise.reject(new Error('stub')));
      vi.stubGlobal('fetch', fetchStub);
      const form = nativeSubmitForm();
      form.setAttribute('action', action);
      const panel = mountOnSubmitPage(form);
      type(panel, 'int main() {}');
      button(panel, 'Submit').click();
      await vi.waitFor(() => {
        expect(panel.querySelector('.oc-result')?.textContent).toContain('does not lead to Codeforces');
      });
      expect(fetchStub).not.toHaveBeenCalled();
    },
  );
});

describe('submitPanel draft open in two tabs', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  const saveFromOtherTab = (code: string): Promise<void> =>
    fakeBrowser.storage.local.set({ [STORAGE_KEYS.draft('2294A@tester')]: { code, t: Date.now() } });
  const shownCode = (panel: HTMLElement): string | undefined =>
    panel.querySelector<HTMLTextAreaElement>('.oc-editor__text')?.value;

  it('shows the newer draft another tab saved while this tab has not changed its code', async () => {
    const panel = mountOnSubmitPage(nativeSubmitForm());
    await saveFromOtherTab('int main() { return 0; }');
    expect(shownCode(panel)).toBe('int main() { return 0; }');
    expect(panel.textContent).toContain('Draft from another tab');
  });

  it('keeps the code this tab is editing when another tab saves a draft', async () => {
    const panel = mountOnSubmitPage(nativeSubmitForm());
    type(panel, 'int main() {}');
    (document.activeElement as HTMLElement | null)?.blur();
    await saveFromOtherTab('int main() { return 0; }');
    expect(shownCode(panel)).toBe('int main() {}');
    type(panel, 'int main() {}').focus();
    await new Promise((resolve) => setTimeout(resolve, 700));
    await saveFromOtherTab('int main() { return 1; }');
    expect(shownCode(panel)).toBe('int main() {}');
  });
});

describe('submitPanel asked by another feature', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('focuses its code field on oc-focus-editor and says it handled it', () => {
    const panel = mountOnSubmitPage(nativeSubmitForm());
    expect(emitPageEvent('oc-focus-editor')).toBe(false);
    expect(document.activeElement).toBe(panel.querySelector('.oc-editor__text'));
  });

  it('runs the samples on oc-run-samples', async () => {
    const panel = mountOnSubmitPage(nativeSubmitForm());
    emitPageEvent('oc-run-samples');
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-runs__note')?.textContent).toBe('This problem has no samples on the page.');
    });
  });
});

describe('submitPanel when the person picks another problem', () => {
  let page: AbortController;
  beforeEach(() => {
    fakeBrowser.reset();
    page = new AbortController();
  });
  afterEach(async () => {
    page.abort();
    await settle();
    vi.unstubAllGlobals();
  });

  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));
  const saved = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 500));
  const shownCode = (panel: HTMLElement): string | undefined =>
    panel.querySelector<HTMLTextAreaElement>('.oc-editor__text')?.value;
  const note = (panel: HTMLElement): string => panel.querySelector('.oc-editor-card__status')?.textContent ?? '';

  /** The Submit page of a contest with problems A to C, or `/problemset/submit` with a field for the problem code. */
  function open(chosen: string, contestId = 2294): HTMLElement {
    page.abort();
    page = new AbortController();
    document.body.innerHTML = `
      <form class="submit-form" action="/contest/${contestId}/submit">
        ${
          contestId
            ? `<select name="submittedProblemIndex"><option value="">Choose problem</option>${['A', 'B', 'C']
                .map((index) => `<option value="${index}">${index}</option>`)
                .join('')}</select>`
            : '<input name="submittedProblemCode">'
        }
        <select name="programTypeId"><option value="91" selected>GNU G++23</option></select>
        <textarea name="source"></textarea>
      </form>`;
    const field = problemField();
    field.value = chosen;
    const problemKey = (): string =>
      contestId ? field.value && `${contestId}${field.value}` : field.value.trim().toUpperCase();
    const context = {
      problem: { contestId, index: '', basePath: '', kind: 'contest' as const, key: '' },
      settings: DEFAULT_SETTINGS,
    };
    const form = document.querySelector('form')!;
    const panel = submitPanel(context, 'tester', { kind: 'submit', form, problemKey, unmounted: page.signal });
    document.body.append(panel);
    return panel;
  }
  const problemField = (): HTMLSelectElement | HTMLInputElement =>
    document.querySelector('[name=submittedProblemIndex], [name=submittedProblemCode]')!;
  async function choose(problem: string): Promise<void> {
    problemField().value = problem;
    problemField().dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
  }
  /** What a new visit of the page shows for a problem. */
  async function reopen(problem: string, contestId?: number): Promise<string | undefined> {
    const panel = open(problem, contestId);
    await settle();
    return shownCode(panel);
  }

  it('keeps the draft of the problem that was left when code for the other one is typed', async () => {
    const panel = open('A');
    await settle();
    type(panel, 'solution of A');
    await choose('B');
    expect(shownCode(panel)).toBe('solution of A');
    expect(note(panel)).toContain('Still your code of 2294A');
    type(panel, 'code for B');
    await saved();
    expect(await reopen('A')).toBe('solution of A');
    expect(await reopen('B')).toBe('code for B');
  });

  it('stores nothing for a problem that was only looked at', async () => {
    const panel = open('A');
    await settle();
    type(panel, 'solution of A');
    await choose('B');
    await choose('C');
    expect(await reopen('B')).toBe('');
    expect(await reopen('C')).toBe('');
    expect(await reopen('A')).toBe('solution of A');
  });

  it('shows the draft that the other problem has, and brings the code here on a press', async () => {
    let panel = open('B');
    await settle();
    type(panel, 'draft of B');
    await saved();
    panel = open('A');
    await settle();
    type(panel, 'solution of A');
    await choose('B');
    expect(shownCode(panel)).toBe('draft of B');
    expect(note(panel)).toContain('Your code of 2294A is kept there.');
    button(panel, 'Use it here').click();
    expect(shownCode(panel)).toBe('solution of A');
    await saved();
    button(panel, 'Restore my draft').click();
    expect(shownCode(panel)).toBe('draft of B');
    expect(await reopen('A')).toBe('solution of A');
  });

  it('gives code that was typed before the choice to the chosen problem, with its older draft beside it', async () => {
    let panel = open('B');
    await settle();
    type(panel, 'draft of B');
    await saved();
    panel = open('');
    await settle();
    type(panel, 'pasted first');
    await choose('B');
    expect(shownCode(panel)).toBe('pasted first');
    await saved();
    expect(await reopen('')).toBe('');
    panel = open('B');
    await settle();
    expect(shownCode(panel)).toBe('pasted first');
    button(panel, 'Restore my draft').click();
    expect(shownCode(panel)).toBe('draft of B');
  });

  it('does not show code without a chosen problem in another contest', async () => {
    const panel = open('');
    await settle();
    type(panel, 'of contest 2294');
    await saved();
    expect(await reopen('', 1000)).toBe('');
    expect(await reopen('', 0)).toBe('');
    expect(await reopen('')).toBe('of contest 2294');
  });

  it('takes a problem code only once it is written to its end', async () => {
    const panel = open('4A', 0);
    await settle();
    type(panel, 'code of 4A');
    await saved();
    for (const part of ['', '7', '71', '71A']) {
      problemField().value = part;
      problemField().dispatchEvent(new Event('input', { bubbles: true }));
    }
    await settle();
    expect(shownCode(panel)).toBe('code of 4A');
    await choose('71A');
    type(panel, 'code of 71A');
    await saved();
    expect(await reopen('4A', 0)).toBe('code of 4A');
    expect(await reopen('71A', 0)).toBe('code of 71A');
  });

  it('notices a change that came without an event before the next letter is stored', async () => {
    const panel = open('A');
    await settle();
    type(panel, 'solution of A');
    await saved();
    problemField().value = 'B';
    type(panel, 'solution of A, changed for B');
    await saved();
    expect(await reopen('A')).toBe('solution of A');
    expect(await reopen('B')).toBe('solution of A, changed for B');
  });

  it('keeps the code in the box when it cannot be stored for the problem that is left', async () => {
    let panel = open('B');
    await settle();
    type(panel, 'draft of B');
    await saved();
    panel = open('A');
    await settle();
    type(panel, 'solution of A');
    const full = vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValue(new Error('full'));
    await choose('B');
    expect(shownCode(panel)).toBe('solution of A');
    full.mockRestore();
    button(panel, 'Restore my draft').click();
    expect(shownCode(panel)).toBe('draft of B');
  });

  it('sends nothing at a press that follows an unseen change of the problem', async () => {
    const fetchStub = vi.fn(() => Promise.reject(new Error('stub')));
    vi.stubGlobal('fetch', fetchStub);
    const panel = open('A');
    await settle();
    type(panel, 'solution of A');
    problemField().value = 'B';
    button(panel, 'Submit').click();
    await settle();
    expect(fetchStub).not.toHaveBeenCalled();
    expect(panel.querySelector('.oc-result')?.textContent).toContain('You picked another problem.');
    button(panel, 'Submit').click();
    await vi.waitFor(() => {
      expect(fetchStub).toHaveBeenCalledOnce();
    });
  });

  it('keeps the sent code with its own problem when another one is picked before the answer', async () => {
    let answer: (response: Response) => void = () => undefined;
    const response = new Response(
      `<table><tr data-submission-id="77"><td><span class="format-time">Dec/19/2026 19:26</span></td>
        <td><a href="/profile/tester">tester</a></td><td><a href="/contest/2294/problem/A">A</a></td></tr></table>
        <span class="format-timewithseconds">Dec/19/2026 19:26:16</span>`,
    );
    Object.defineProperty(response, 'url', { value: 'http://localhost/contest/2294/my' });
    vi.stubGlobal('fetch', () => new Promise((resolve) => (answer = resolve)));
    const assign = vi.spyOn(location, 'assign').mockImplementation(() => undefined);
    let panel = open('B');
    await settle();
    type(panel, 'draft of B');
    await saved();
    panel = open('A');
    await settle();
    type(panel, 'solution of A');
    button(panel, 'Submit').click();
    await settle();
    await choose('B');
    expect(shownCode(panel)).toBe('draft of B');
    answer(response);
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalled();
    });
    assign.mockRestore();
    expect(await reopen('B')).toBe('draft of B');
    expect(await reopen('A')).toBe('solution of A');
  });
});
