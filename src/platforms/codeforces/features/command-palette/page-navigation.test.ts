import { fakeBrowser } from 'wxt/testing/fake-browser';

import { stepProblem } from './page-navigation';
import { type PageContext, parsePageContext } from './palette-query';

const CONTEST_PAGE = `<table class="problems">
  <tr><td class="id"><a>A</a></td><td><a>First</a></td></tr>
  <tr><td class="id"><a>B</a></td><td><a>Second</a></td></tr>
</table>`;

const problemPage = (path: string): Extract<PageContext, { kind: 'problem' }> => {
  const page = parsePageContext(path);
  if (page.kind !== 'problem') throw new Error(`${path} is no problem page`);
  return page;
};

const toasts = (): (string | null)[] =>
  [...document.querySelectorAll('.oc-toast__title')].map((title) => title.textContent);

describe('the ] and [ keys with an empty problemset cache', () => {
  const address = { href: '' };

  beforeEach(() => {
    fakeBrowser.reset();
    address.href = '';
    vi.stubGlobal('location', address);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(CONTEST_PAGE))),
    );
    document.body.innerHTML =
      '<div id="sidebar"><table class="rtable"><tr><th><a href="https://codeforces.com/contest/2294">Round</a></th></tr></table></div>';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens B from the contest page, in the contest and in the problemset', async () => {
    await stepProblem(problemPage('/contest/2294/problem/A'), 1);
    expect(address.href).toBe('/contest/2294/problem/B');
    await stepProblem(problemPage('/problemset/problem/2294/A'), 1);
    expect(address.href).toBe('/problemset/problem/2294/B');
  });

  it('says once that there is no further problem', async () => {
    await stepProblem(problemPage('/contest/2294/problem/B'), 1);
    await stepProblem(problemPage('/contest/2294/problem/B'), 1);
    expect(toasts()).toEqual(['B is the last problem of this contest']);
    await stepProblem(problemPage('/contest/2294/problem/A'), -1);
    expect(toasts()).toContain('A is the first problem of this contest');
    expect(address.href).toBe('');
  });

  it('says that the list did not load when no source has it', async () => {
    document.body.innerHTML = '';
    await stepProblem(problemPage('/contest/2294/problem/A'), 1);
    expect(toasts()).toEqual(['The problem list of this contest did not load']);
  });
});
