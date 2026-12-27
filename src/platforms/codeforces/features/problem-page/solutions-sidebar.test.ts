import { fakeBrowser } from 'wxt/testing/fake-browser';

import { DEFAULT_SETTINGS } from '@/settings/settings';

import { solutionsSidebar } from './solutions-sidebar';

const context = {
  problem: { contestId: 2294, index: 'A', basePath: '/contest/2294', kind: 'contest' as const, key: '2294A' },
  settings: DEFAULT_SETTINGS,
};

function mount(handle: string): void {
  document.body.innerHTML = '<div id="sidebar"></div>';
  solutionsSidebar(context, handle, true);
}

const rowNames = (): string[] =>
  [...document.querySelectorAll('[data-list]')].map((row) => row.getAttribute('data-list') ?? '');
const press = (selector: string): void => {
  const target = document.querySelector<HTMLElement>(selector);
  if (!target) throw new Error(`no ${selector}`);
  target.click();
};
const listText = (): string => document.querySelector('.oc-solutions__items')?.textContent ?? '';

describe('the Solutions box', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stands after the first box that shows, not after one the aside leaves out', () => {
    document.body.innerHTML = `<div id="sidebar">
      <div class="roundbox sidebox" data-oc-aside-off=""></div>
      <div class="roundbox sidebox" data-oc-aside-off="always"></div>
      <div class="roundbox sidebox" id="contest"></div>
      <div class="roundbox sidebox"></div>
    </div>`;
    solutionsSidebar(context, 'tester', true);
    expect(document.querySelector('.oc-solutions')?.previousElementSibling?.id).toBe('contest');
  });

  it('leads to nobody else\u2019s code while the contest runs, also before and after the problem is solved', () => {
    document.body.innerHTML = `<div id="sidebar"><div class="roundbox sidebox"><table class="rtable"><tbody>
      <tr><td><span class="contest-state-phase">Contest is running</span></td></tr>
      <tr><td><span class="countdown before-contest-2294-finish">01:18:47</span></td></tr></tbody></table></div></div>`;
    const showSolved = solutionsSidebar(context, 'tester', false);
    for (const solved of [false, true]) {
      showSolved?.(solved);
      const box = document.querySelector('.oc-solutions');
      const names = [...(box?.querySelectorAll('.oc-solutions__name') ?? [])].map((name) => name.textContent);
      expect(names).toEqual(['Friends standings', 'My submissions']);
      expect(box?.textContent).not.toMatch(/solution|locked|show anyway|top rated/i);
    }
  });

  it('says that the friends list failed on an error page, asks once, and Retry asks again', async () => {
    const fetchStub = vi.fn(() => Promise.resolve(new Response('<h1>Not found</h1>', { status: 404 })));
    vi.stubGlobal('fetch', fetchStub);
    mount('tester');
    press('[data-list="friends"]');
    await vi.waitFor(() => {
      expect(listText()).toContain('Could not load friends’ submissions.');
    });
    expect(listText()).not.toContain('None of your friends');
    expect(fetchStub).toHaveBeenCalledTimes(1);
    press('.oc-empty button');
    await vi.waitFor(() => {
      expect(fetchStub).toHaveBeenCalledTimes(2);
    });
  });

  const storedTopLists = async (): Promise<string[]> =>
    Object.keys(await fakeBrowser.storage.local.get(null)).filter((key) => /top\d/.test(key));
  const standings = (problemIndex: string, cell: string): string =>
    `<table class="standings"><tr><th>#</th><th>Who</th><th><a href="/contest/2294/problem/${problemIndex}">P</a></th></tr>
     <tr participantId="1"><td>1</td><td class="contestant-cell"><a class="rated-user user-red" title="Grandmaster top">top</a></td>${cell}</tr></table>`;

  it.each([
    ['an error page', new Response('busy', { status: 503 })],
    ['a check page sent with 200', new Response('<title>Just a moment...</title>')],
    ['standings of other problems', new Response(standings('Z', '<td acceptedSubmissionId="7"></td>'))],
  ])('says that the top solutions failed on %s, and stores nothing', async (_, response) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(response)),
    );
    mount('tester');
    press('[data-list="top"]');
    await vi.waitFor(() => {
      expect(listText()).toContain('Could not load top solutions.');
    });
    expect(document.querySelector('.oc-empty button')?.textContent).toBe('Retry');
    expect(await storedTopLists()).toEqual([]);
  });

  it('asks again on the next page view when nobody at the top solved the problem yet', async () => {
    const fetchStub = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response(standings('A', '<td></td>')))
      .mockResolvedValue(new Response(standings('A', '<td acceptedSubmissionId="7"></td>')));
    vi.stubGlobal('fetch', fetchStub);
    mount('tester');
    press('[data-list="top"]');
    await vi.waitFor(() => {
      expect(listText()).toContain('no solution to show');
    });
    mount('tester');
    press('[data-list="top"]');
    await vi.waitFor(() => {
      expect(document.querySelectorAll('.oc-solutions__item')).toHaveLength(1);
    });
    expect(fetchStub).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a check page sent with 200', '<title>Just a moment...</title>'],
    ['a signed-out status page', '<table class="status-frame-datatable"><tr><th>#</th></tr></table>'],
  ])('does not say that no friend solved it on %s', async (_, html) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(html))),
    );
    mount('tester');
    press('[data-list="friends"]');
    await vi.waitFor(() => {
      expect(listText()).toContain('Could not load friends’ submissions.');
    });
    expect(listText()).not.toContain('None of your friends');
  });

  it('shows only the lists that need no account when signed out', () => {
    mount('');
    expect(rowNames()).toEqual(['top']);
    mount('tester');
    expect(rowNames()).toEqual(['friends', 'top', 'mine']);
  });
});
