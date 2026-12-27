import * as queries from '@/platforms/codeforces/api/queries';
import { DEFAULT_SETTINGS, getSettings } from '@/settings/settings';

import type { ProblemListsContext } from './context';
import { rankNameFor, startProblemsetToolbar } from './problemset-toolbar';

describe('Hide solved', () => {
  const isHiding = (): boolean => document.documentElement.classList.contains('oc-ps-hide-solved');
  const start = async (context: ProblemListsContext): Promise<HTMLInputElement> => {
    document.body.innerHTML = '<table class="problems"><tr class="accepted-problem"><td>1A</td></tr></table>';
    await startProblemsetToolbar(context);
    const box = document.querySelector<HTMLInputElement>('.oc-psbar .oc-switch input');
    if (!box) throw new Error('no switch');
    return box;
  };

  it('acts on the open page, without a second load of it', async () => {
    vi.spyOn(Event.prototype, 'isTrusted', 'get').mockReturnValue(true);
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => undefined);
    const box = await start({ settings: DEFAULT_SETTINGS });
    box.click();
    expect(isHiding()).toBe(true);
    await vi.waitFor(async () => {
      expect((await getSettings()).psHideSolved).toBe(true);
    });
    box.click();
    expect(isHiding()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('follows a change from another tab', async () => {
    const context: ProblemListsContext = { settings: DEFAULT_SETTINGS };
    const box = await start(context);
    context.settings = { ...DEFAULT_SETTINGS, psHideSolved: true };
    box.dispatchEvent(new Event('oc-refresh'));
    expect(box.checked).toBe(true);
    expect(isHiding()).toBe(true);
  });
});

describe('the problemset with a filter', () => {
  const named = (words: string): HTMLButtonElement => {
    const button = [...document.querySelectorAll<HTMLButtonElement>('.oc-psbar button')].find((candidate) =>
      candidate.textContent.includes(words),
    );
    if (!button) throw new Error(`no button ${words}`);
    return button;
  };
  const open = async (search: string): Promise<void> => {
    window.history.replaceState(null, '', `/problemset${search}`);
    document.body.innerHTML =
      '<div class="lang-chooser"><a href="/profile/viewer">viewer</a></div><table class="problems"></table>';
    await startProblemsetToolbar({ settings: DEFAULT_SETTINGS });
  };
  const listed = (contestId: number, index: string, name: string, rating: number) => ({
    key: `${contestId}${index}`,
    contestId,
    index,
    name,
    rating,
    tags: [],
    solvedCount: 1,
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('clears a range with an open end, and never adds a second one', async () => {
    const assign = vi.spyOn(location, 'assign').mockImplementation(() => undefined);
    await open('?tags=dp,1900-');
    expect(named('All').getAttribute('aria-pressed')).toBe('false');
    named('All').click();
    named('1200').click();
    expect(assign.mock.calls.map(([address]) => decodeURIComponent(address.toString()))).toEqual([
      '/problemset?tags=dp',
      '/problemset?tags=dp,800-1200',
    ]);
  });

  it('draws no problem that was solved under the number of the other round', async () => {
    vi.spyOn(queries, 'getProblemset').mockResolvedValue({ value: [listed(1817, 'B', 'Fish Graph', 1900)], at: 1 });
    vi.spyOn(queries, 'getUserSummary').mockResolvedValue({
      value: { problems: [{ ...listed(1818, 'D', 'Fish Graph', 1900), solvedAt: 5 }] } as never,
      at: 1,
    });
    vi.spyOn(queries, 'peekContestInfo').mockResolvedValue({
      value: { 1817: [7200, 1000, 'Div. 1', 1], 1818: [7200, 1000, 'Div. 2', 1] },
      at: 1,
    });
    await open('?tags=1900-');
    named('Random unsolved').click();
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-psbar-label')?.textContent).toBe('Nothing left here');
    });
  });
});

describe('rankNameFor', () => {
  it('names the rank whose rating range holds the rating, for the rating chip dots', () => {
    expect([0, 800, 1199, 1200, 1424, 1600, 1900, 2100, 2399, 2400, 3500].map(rankNameFor)).toEqual([
      'gray',
      'gray',
      'gray',
      'green',
      'cyan',
      'blue',
      'violet',
      'orange',
      'orange',
      'red',
      'red',
    ]);
  });
});
