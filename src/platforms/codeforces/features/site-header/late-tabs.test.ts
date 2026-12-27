import { fakeBrowser } from 'wxt/testing/fake-browser';

import { siteHeader } from '.';

const PAGE = `
  <div id="body"><div id="header"><div class="lang-chooser"></div></div>
  <div class="menu-box"><ul class="menu-list main-menu-list"><li class="current"><a href="/problemset">Problemset</a></li></ul></div>
  <div><div id="pageContent"></div></div></div><div id="footer"></div>`;
const tabRow = (links: string): string =>
  `<div class="second-level-menu"><ul class="second-level-menu-list">${links}</ul></div>`;

describe('the head row while the page still arrives', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        readonly observe = vi.fn();
        readonly unobserve = vi.fn();
        readonly disconnect = vi.fn();
      },
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('has every tab of Codeforces, also when they arrive after the content opened', async () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    document.body.innerHTML = PAGE;
    const started = siteHeader.start(new URL('https://codeforces.com/problemset/problem/2296/J'));
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-bar')).not.toBeNull();
    });
    const content = document.querySelector('#pageContent');
    if (!content) throw new Error('no #pageContent');
    const submit = '<li><a href="/problemset/submit">Submit</a></li>';
    content.innerHTML = tabRow(submit);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.querySelector('.oc-head')).toBeNull();

    content.innerHTML = `${tabRow(`${submit}<li><a href="/problemset/status">Status</a></li>`)}<div></div>`;
    await started;
    expect([...document.querySelectorAll('.oc-head .oc-tab')].map((tab) => tab.textContent)).toEqual([
      'Submit',
      'Status',
    ]);
  });
});
