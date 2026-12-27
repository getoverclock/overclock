import { fakeBrowser } from 'wxt/testing/fake-browser';

import { watchSignedInAccount } from '@/platforms/codeforces/signed-in-account';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { isCheckRefusal } from './site-check';
import { submitPanel } from './submit-panel';

vi.mock('@/platforms/codeforces/api/client', () => ({ callApi: () => new Promise(() => undefined) }));

const PAGE = 'http://localhost/contest/2294/problem/A';
const REFUSAL = '<span class="error for__source">Please complete the anti-bot verification</span>';
const sentence = 'Please complete the anti-bot verification';

/** The box as Codeforces has it (25 Dec 2026), without the closed shadow root of the widget. */
const box = (answer: string): string => `<div style="text-align: center;"><div class="turnstile-container">
  <div class="cf-turnstile" data-cdata="of-this-page" data-response-field-name="turnstileToken" data-size="compact">
  <div><div></div><input type="hidden" name="turnstileToken" id="cf-chl-widget-a_response" value="${answer}"></div>
  </div></div></div>`;
const form = (token: string, inner: string): string => `<div id="sidebar"><form class="submitForm"
  action="/contest/2294/problem/A?a1b2c3=x&csrf_token=${token}">
  <input type="hidden" name="csrf_token" value="${token}"><input type="hidden" name="ftaa" value="">
  <input type="hidden" name="submittedProblemIndex" value="A"><input type="hidden" name="source" value="">
  <select name="programTypeId"><option value="91" selected>GNU G++23</option></select>${inner}
  <input type="hidden" name="_tta" value="123"></form></div>`;

let posts: { address: string; fields: Record<string, unknown> }[];
let testEnds: AbortController;

function open(inner: string, { refuses = 0 } = {}): HTMLElement {
  document.body.innerHTML = `${form('open', inner)}<script type="text/plain">window._ftaa = "from the page";</script>`;
  vi.stubGlobal('fetch', (address: string, init: RequestInit = {}) => {
    if (init.method !== 'POST') return Promise.resolve(new Response(form('fresh', inner && box(''))));
    posts.push({ address, fields: Object.fromEntries(init.body as FormData) });
    const response = new Response(posts.length <= refuses ? REFUSAL : '');
    Object.defineProperty(response, 'url', { value: PAGE });
    return Promise.resolve(response);
  });
  const problem = { contestId: 2294, index: 'A', basePath: '/contest/2294', kind: 'contest', key: '2294A' } as const;
  const panel = submitPanel({ problem, settings: DEFAULT_SETTINGS }, 'tester', {
    kind: 'problem',
    unmounted: testEnds.signal,
  });
  document.body.append(panel);
  const code = panel.querySelector<HTMLTextAreaElement>('.oc-editor__text');
  if (!code) throw new Error('no editor');
  code.value = 'int main() {}';
  code.dispatchEvent(new Event('input'));
  return panel;
}
const button = (panel: HTMLElement, label: string): HTMLButtonElement | undefined =>
  [...panel.querySelectorAll('button')].find(({ textContent }) => textContent.startsWith(label));
const answer = (value: string): void => {
  document.querySelector('[name=turnstileToken]')?.setAttribute('value', value);
};
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  posts = [];
  testEnds = new AbortController();
  fakeBrowser.reset();
  vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValue(true as never);
});
afterEach(() => {
  testEnds.abort();
  vi.unstubAllGlobals();
});

describe('a submit with the check of the site', () => {
  it('sends the answer with every field of the open page, and nothing of the fresh copy', async () => {
    button(open(box('good')), 'Submit')?.click();
    await vi.waitFor(() => {
      expect(posts).toHaveLength(1);
    });
    expect(posts[0]?.address).toBe(`${location.origin}/contest/2294/problem/A?a1b2c3=x&csrf_token=open`);
    expect(posts[0]?.fields).toEqual({
      csrf_token: 'open',
      ftaa: 'from the page',
      submittedProblemIndex: 'A',
      source: 'int main() {}',
      programTypeId: '91',
      turnstileToken: 'good',
      _tta: '123',
    });
  });

  it('waits for the answer and then sends by itself, once', async () => {
    const panel = open(box(''));
    button(panel, 'Submit')?.click();
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-check')?.textContent).toContain('Your code is sent right after it.');
    });
    await pause(300);
    expect(posts).toEqual([]);
    answer('late');
    await vi.waitFor(() => {
      expect(posts.map(({ fields }) => fields.turnstileToken)).toEqual(['late']);
    });
    await pause(300);
    expect(posts).toHaveLength(1);
  });

  it('shows the way out once, and does not pull the check back, when something takes it out of the card', async () => {
    const visibility = vi.spyOn(Element.prototype, 'checkVisibility').mockReturnValue(false);
    const panel = open(box(''));
    await pause(0);
    const place = panel.querySelector('.oc-check__place');
    button(panel, 'Submit')?.click();
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-check__words')?.textContent).toContain('Complete the check');
    });
    const siteForm = document.querySelector('.submitForm');
    expect(place?.contains(siteForm)).toBe(true);
    document.querySelector('#sidebar')?.append(siteForm ?? '');
    await pause(500);
    expect(place?.contains(siteForm)).toBe(false);
    expect(panel.querySelector('.oc-check__words')?.textContent).toContain('The check left this box');
    expect(panel.querySelector('.oc-check__actions a')?.textContent).toBe('Open the Submit page');
    expect(posts).toHaveLength(0);
    visibility.mockRestore();
  });

  it('sends nothing after Cancel', async () => {
    const panel = open(box(''));
    button(panel, 'Submit')?.click();
    await vi.waitFor(() => {
      expect(button(panel, 'Cancel')).toBeDefined();
    });
    button(panel, 'Cancel')?.click();
    await pause(300);
    answer('late');
    await pause(300);
    expect(posts).toEqual([]);
    expect(button(panel, 'Submit')?.disabled).toBe(false);
  });

  it('never sends one answer twice: a refusal gets one more try with a new answer', async () => {
    const panel = open(box('first'), { refuses: 9 });
    button(panel, 'Submit')?.click();
    await vi.waitFor(() => {
      expect(posts).toHaveLength(1);
    });
    await pause(500);
    expect(posts).toHaveLength(1);
    expect(fakeBrowser.runtime.sendMessage).toHaveBeenCalledWith({ type: 'oc-tab-script-load', script: 'renew-check' });
    answer('second');
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-result')?.textContent).toContain(`"${sentence}."`);
    });
    expect(posts.map(({ fields }) => fields.turnstileToken)).toEqual(['first', 'second']);
    expect(button(panel, 'Send with the form of Codeforces')).toBeDefined();
  });
});

describe('a submit without a check', () => {
  it('takes the session of the fresh copy, because the page can be open for long', async () => {
    button(open(''), 'Submit')?.click();
    await vi.waitFor(() => {
      expect(posts).toHaveLength(1);
    });
    expect(posts[0]?.address).toBe(`${location.origin}/contest/2294/problem/A?a1b2c3=x&csrf_token=fresh`);
    expect(posts[0]?.fields).toMatchObject({ csrf_token: 'fresh', _tta: '123' });
  });

  it('sends nothing when the fresh copy is the page of another account', async () => {
    const panel = open('');
    vi.stubGlobal('fetch', (address: string, init: RequestInit = {}) => {
      if (init.method === 'POST') posts.push({ address, fields: {} });
      const header = '<div class="lang-chooser"><a href="/profile/bob">bob</a></div>';
      return Promise.resolve(new Response(header + form('fresh', '')));
    });
    button(panel, 'Submit')?.click();
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-result')?.textContent).toContain('another account is signed in now');
    });
    expect(posts).toEqual([]);
  });

  it('hands the code to the form of the site when Codeforces wants a check that the page does not have', async () => {
    const panel = open('', { refuses: 1 });
    button(panel, 'Submit')?.click();
    const native = await vi.waitFor(() => {
      const found = button(panel, 'Send with the form of Codeforces');
      if (!found) throw new Error('no button');
      return found;
    });
    const siteForm = document.querySelector('form');
    const requestSubmit = vi.fn();
    Object.assign(siteForm ?? {}, { requestSubmit });
    native.click();
    expect(requestSubmit).toHaveBeenCalledOnce();
    expect(siteForm?.querySelector<HTMLInputElement>('[name=source]')?.value).toBe('int main() {}');
  });
});

describe('a submit after another tab showed another account', () => {
  /** The other tab leaves its handle in the storage of the site. */
  const otherTabShows = (handle: string): void => {
    localStorage.setItem('oc-bar-handle', handle);
    window.dispatchEvent(new StorageEvent('storage', { key: 'oc-bar-handle', newValue: handle }));
  };
  const addHeader = (): void => {
    document.body.insertAdjacentHTML(
      'afterbegin',
      '<div id="header"><div class="lang-chooser"><a href="/profile/tester">tester</a></div></div>',
    );
  };
  beforeAll(() => watchSignedInAccount());
  afterEach(() => {
    otherTabShows('tester');
  });

  it('says so when the fresh copy cannot be read, and sends nothing with the form of the page', async () => {
    const panel = open('');
    addHeader();
    otherTabShows('bob');
    button(panel, 'Submit')?.click();
    await vi.waitFor(() => {
      expect(panel.querySelector('.oc-result')?.textContent).toContain('another account is signed in now');
    });
    expect(posts).toEqual([]);
  });

  it('does not hand the code to the form of the site', async () => {
    const panel = open('', { refuses: 1 });
    addHeader();
    button(panel, 'Submit')?.click();
    const native = await vi.waitFor(() => {
      const found = button(panel, 'Send with the form of Codeforces');
      if (!found) throw new Error('no button');
      return found;
    });
    const requestSubmit = vi.fn();
    Object.assign(document.querySelector('form') ?? {}, { requestSubmit });
    otherTabShows('bob');
    native.click();
    expect(requestSubmit).not.toHaveBeenCalled();
    expect(panel.querySelector('.oc-result')?.textContent).toContain('another account is signed in now');
  });
});

describe('isCheckRefusal', () => {
  it('knows the sentence of Codeforces, and leaves other refusals alone', () => {
    expect(isCheckRefusal(sentence)).toBe(true);
    expect(isCheckRefusal('You have submitted exactly the same code before')).toBe(false);
  });
});
