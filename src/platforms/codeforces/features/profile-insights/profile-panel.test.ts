import { fakeBrowser } from 'wxt/testing/fake-browser';

import {
  type ContestProblems,
  getContestInfo,
  getProblemset,
  getRatingHistory,
  getUserSummary,
  peekContestProblems,
} from '@/platforms/codeforces/api/queries';
import { getSettings } from '@/settings/settings';

import { panelWidth, type ProfileUiState } from './panel-state';
import { mountProfilePanel } from './profile-panel';

const { SOLVED } = vi.hoisted(() => ({
  SOLVED: {
    key: '4A',
    contestId: 4,
    index: 'A',
    name: 'Watermelon',
    rating: 800,
    tags: [],
    problemsetName: undefined,
    solvedAt: 1,
    tries: 1,
    triesBeforeAc: 0,
    lastAt: 1,
    contestSolve: false,
    lastVerdict: 'OK',
  },
}));

vi.mock('@/platforms/codeforces/api/queries', () => ({
  getUserSummary: vi.fn(() =>
    Promise.resolve({
      value: {
        problems: [SOLVED],
        attemptedInContest: {},
        solveDays: [],
        totalSubmissions: 0,
        verdicts: {},
        languages: {},
        log: [],
      },
      at: Date.now(),
    }),
  ),
  getRatingHistory: vi.fn(() => Promise.resolve({ value: [], at: Date.now() })),
  getProblemset: vi.fn(() => Promise.resolve({ value: [], at: Date.now() })),
  getContestInfo: vi.fn(() =>
    Promise.resolve({
      value: {
        7: [7200, 1000, 'Round 7', 1],
        8: [7200, 2000, 'Round 8 (Div. 2)', 1],
        9: [7200, 2000, 'Round 8 (Div. 1)', 1],
      },
      at: Date.now(),
    }),
  ),
  peekContestInfo: vi.fn(() => Promise.resolve(null)),
  peekContestProblems: vi.fn(() => Promise.resolve(new Map())),
}));

const PAGE = `
<div class="lang-chooser"><a href="/profile/viewer">viewer</a></div>
<div id="pageContent"><div class="_UserActivityFrame_frame"></div></div>`;

const drawnSections = (): string[] =>
  [...document.querySelectorAll<HTMLElement>('#oc-profile [data-sec]')].map((node) => node.dataset.sec ?? '');

describe('panelWidth', () => {
  it('asks the bar when the panel has no box of its own, as in a saved order', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div class="oc-pi-bar"></div>';
    const bar = root.firstElementChild ?? root;
    vi.spyOn(bar, 'clientWidth', 'get').mockReturnValue(1272);
    expect(panelWidth({ root })).toBe(1272);
    vi.spyOn(root, 'clientWidth', 'get').mockReturnValue(936);
    expect(panelWidth({ root })).toBe(936);
  });
});

describe('profile panel', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.clearAllMocks();
    document.body.innerHTML = PAGE;
    document.documentElement.dataset.ocDs = '1';
  });

  it('loads only what the default sections need and draws no section that is off', async () => {
    const ui: ProfileUiState = { selectedBucket: null, seed: 1, expanded: {} };
    await mountProfilePanel('someone', ui);
    await vi.waitFor(() => {
      expect(document.querySelector('[data-sec="solved"] .oc-bars')).not.toBeNull();
    });
    expect(drawnSections()).toEqual(['contests', 'solved', 'strengths']);
    expect(vi.mocked(getUserSummary).mock.calls.map(([handle]) => handle)).toEqual(['someone']);
    expect(
      vi
        .mocked(getRatingHistory)
        .mock.calls.map(([handle]) => handle)
        .toSorted(),
    ).toEqual(['someone', 'viewer']);
    expect(getProblemset).toHaveBeenCalledTimes(1);

    document.querySelector<HTMLButtonElement>('.oc-pi-bar__more')?.click();
    expect(drawnSections()).toEqual(['contests', 'solved', 'strengths', 'compare']);
    await vi.waitFor(() => {
      expect(vi.mocked(getUserSummary).mock.calls.map(([handle]) => handle)).toEqual(['someone', 'viewer']);
    });
    // Opening More changes no section that stands on the page.
    expect(document.querySelector('[data-sec="solved"] .oc-legend__key--me')).toBeNull();
    expect(document.querySelector<HTMLInputElement>('[data-focus-key="show-mine"]')?.checked).toBe(false);

    document.querySelector<HTMLButtonElement>('[data-focus-key="show-compare"]')?.click();
    await vi.waitFor(async () => {
      expect((await getSettings()).profileSections).toEqual({ compare: true });
    });
    expect((await getSettings()).profileSectionOrder.at(-1)).toBe('compare');
    expect(drawnSections()).toEqual(['contests', 'solved', 'strengths', 'compare']);
  });

  it('tells a person without a submission what each section waits for, and draws no empty chart', async () => {
    const { value, at } = await getUserSummary('someone');
    const empty = { value: { ...value, problems: [] }, at };
    const text = (id: string): string | null | undefined =>
      document.querySelector(`[data-sec="${id}"] > .oc-blocknote`)?.textContent;
    vi.mocked(getUserSummary).mockResolvedValueOnce(empty);
    document.body.innerHTML = PAGE.replace('/profile/viewer', '/profile/someone').replace('>viewer<', '>someone<');
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {} });
    await vi.waitFor(() => {
      expect(text('solved')).toContain('The problems you solve stand here');
    });
    expect(text('upsolve')).toBe('A problem you try and do not solve waits here.');
    expect(text('contests')).toContain('Upcoming contests');
    expect(document.querySelector('.oc-bars, [data-sec="solved"] .oc-segmented')).toBeNull();

    vi.mocked(getUserSummary).mockResolvedValueOnce(empty);
    document.body.innerHTML = PAGE;
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {} });
    await vi.waitFor(() => {
      expect(text('solved')).toBe('someone has not submitted a solution yet.');
    });
    expect(text('contests')).toBe('No rated contests yet.');
  });

  it('draws the sections in the saved order and the ones that are off in the default order', async () => {
    document.body.innerHTML = PAGE.replace('/profile/viewer', '/profile/someone').replace('>viewer<', '>someone<');
    await fakeBrowser.storage.sync.set({
      settings: {
        profileSectionOrder: ['labs', 'strengths', 'rating', 'findings', 'contests'],
        profileSections: { solved: false, labs: true, findings: true, habits: true, progress: true },
      },
    });
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {}, moreOpen: true });
    expect(drawnSections()).toEqual(['strengths', 'contests', 'upsolve', 'solved', 'practice', 'topics']);
    expect(document.querySelector('.oc-pi-pair')?.children).toHaveLength(2);
  });

  it('marks the solves of the signed-in user only after Show mine, and saves no choice', async () => {
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {} });
    const mine = await vi.waitUntil(() => document.querySelector<HTMLInputElement>('[data-focus-key="show-mine"]'));
    expect(vi.mocked(getUserSummary).mock.calls.map(([handle]) => handle)).not.toContain('viewer');
    mine.click();
    await vi.waitFor(() => {
      expect(document.querySelector('[data-sec="solved"] .oc-legend__key--me')).not.toBeNull();
    });
    expect(vi.mocked(getUserSummary).mock.calls.map(([handle]) => handle)).toContain('viewer');
    expect((await fakeBrowser.storage.sync.get('settings')).settings).toBeUndefined();
  });

  it('keeps a section switch on screen and logs, without a rejection, when the settings write fails', async () => {
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {} });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(fakeBrowser.storage.sync, 'set').mockRejectedValueOnce(new Error('QUOTA_BYTES_PER_ITEM quota exceeded'));
    document.querySelector<HTMLButtonElement>('.oc-pi-bar__more')?.click();
    document.querySelector<HTMLButtonElement>('[data-focus-key="show-compare"]')?.click();
    await vi.waitFor(() => {
      expect(logged).toHaveBeenCalledWith('[Overclock] profile settings were not saved', expect.any(Error));
    });
    expect(drawnSections()).toContain('compare');
  });

  it.each(['#oc-pc=player', '#a=b', '#%E0', '#oc-%E0'])(
    'mounts with the hash %s, which names no section',
    async (hash) => {
      location.hash = hash;
      await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {} });
      location.hash = '';
      expect(drawnSections()).toEqual(['contests', 'solved', 'strengths']);
      // The panel follows the settings only after it handled the hash.
      await fakeBrowser.storage.sync.set({ settings: { profileSections: { solved: false } } });
      await vi.waitFor(() => {
        expect(drawnSections()).toEqual(['contests', 'strengths']);
      });
    },
  );

  it('scrolls to the section the address links to', async () => {
    const scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    location.hash = '#oc-sec-solved';
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {} });
    location.hash = '';
    expect(scrolled.mock.contexts).toEqual([document.querySelector('#oc-sec-solved')]);
    scrolled.mockRestore();
  });

  it.each([
    ['someone', 'last rated contests of someone', 'A. Sums, 1900: not tried by someone'],
    ['viewer', 'last rated contests', 'A. Sums, 1900: not tried by you'],
  ])('names whose contests and whose status the tracker of %s shows, with one pop-up', async (handle, note, name) => {
    vi.mocked(getRatingHistory).mockResolvedValue({
      value: [
        {
          contestId: 7,
          contestName: 'Round 7',
          handle,
          rank: 1,
          ratingUpdateTimeSeconds: 1,
          oldRating: 1,
          newRating: 2,
        },
      ],
      at: Date.now(),
    });
    vi.mocked(getProblemset).mockResolvedValue({
      value: [{ key: '7A', contestId: 7, index: 'A', name: 'Sums', rating: 1900, tags: [], solvedCount: 1 }],
      at: Date.now(),
    });
    await mountProfilePanel(handle, { selectedBucket: null, seed: 1, expanded: {} });
    const cell = await vi.waitUntil(() => document.querySelector('.oc-upsolve .oc-cell'));
    expect(document.querySelector('[data-sec="contests"] .oc-toolbar__sub')?.textContent).toBe(note);
    expect(cell.getAttribute('aria-label')).toBe(name);
    // The hover card opens on these links, so they have no tooltip.
    expect(document.querySelectorAll('.oc-upsolve :is(.oc-cell, .oc-table__name a)[title]')).toHaveLength(0);

    await fakeBrowser.storage.sync.set({ settings: { hoverCards: false } });
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-upsolve .oc-cell')?.getAttribute('title')).toBe(name);
    });
  });

  it('keeps the room of a section after its data came, so nothing below it moves', async () => {
    const rooms = (): Record<string, string> =>
      Object.fromEntries(
        [...document.querySelectorAll<HTMLElement>('#oc-profile [data-held]')].map((node) => [
          node.dataset.sec ?? '',
          node.style.cssText,
        ]),
      );
    let answer = (): void => undefined;
    vi.mocked(getRatingHistory).mockReturnValueOnce(
      new Promise((resolve) => {
        answer = () => {
          resolve({ value: [], at: Date.now() });
        };
      }),
    );
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {} });
    await vi.waitFor(() => {
      expect(document.querySelector('#oc-profile [data-sec="strengths"][data-loading]')).not.toBeNull();
    });
    const loading = rooms();
    answer();
    await vi.waitFor(() => {
      expect(document.querySelector('#oc-profile [data-loading]')).toBeNull();
    });
    expect(Object.keys(loading)).toContain('strengths');
    expect(rooms()).toEqual(loading);
  });

  const section = (id: string): HTMLElement | null => document.querySelector(`#oc-profile [data-sec="${id}"]`);
  const settled = (): Promise<void> =>
    vi.waitFor(() => {
      expect(section('contests')).not.toBeNull();
      expect(document.querySelector('#oc-profile :is([data-loading], .oc-skeleton)')).toBeNull();
    });
  const tryAgain = (id: string): void => {
    const button = [...(section(id)?.querySelectorAll('button') ?? [])].find(
      (candidate) => candidate.textContent === 'Try again',
    );
    expect(button).toBeDefined();
    button?.click();
  };
  const ROUND = {
    contestId: 7,
    contestName: 'Round 7',
    handle: 'someone',
    rank: 1,
    ratingUpdateTimeSeconds: 1,
    oldRating: 1400,
    newRating: 1500,
  };
  const BUSY = new Error('Codeforces API is busy.');

  it('says that the rated contests did not load, and asks once more for them alone', async () => {
    vi.mocked(getRatingHistory).mockImplementation((handle) =>
      handle === 'someone' ? Promise.reject(BUSY) : Promise.resolve({ value: [ROUND], at: 1 }),
    );
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {} });
    await settled();
    for (const id of ['contests', 'strengths']) {
      expect(section(id)?.querySelector('[role="alert"]')?.textContent).toBe(
        'The rated contests did not loadCodeforces API is busy.Try again',
      );
    }
    expect(section('contests')?.textContent).not.toContain('loading');

    vi.clearAllMocks();
    vi.mocked(getRatingHistory).mockResolvedValue({ value: [ROUND], at: 1 });
    tryAgain('contests');
    await settled();
    expect(section('contests')?.querySelector('tbody')?.textContent).toContain('Round 7');
    expect(document.querySelector('#oc-profile [role="alert"]')).toBeNull();
    expect(vi.mocked(getRatingHistory).mock.calls.map(([handle]) => handle)).toEqual(['someone']);
    expect(getUserSummary).not.toHaveBeenCalled();
    expect(getProblemset).not.toHaveBeenCalled();
  });

  it('never shows the tried problems alone as the whole contest', async () => {
    const { value, at } = await getUserSummary('someone');
    vi.mocked(getUserSummary).mockResolvedValue({
      value: { ...value, problems: [{ ...SOLVED, key: '7A', contestId: 7 }] as never },
      at,
    });
    vi.mocked(getRatingHistory).mockResolvedValue({ value: [ROUND], at });
    vi.mocked(getProblemset).mockRejectedValue(BUSY);
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {} });
    await settled();
    const cells = (): (string | null)[] =>
      [...(section('contests')?.querySelectorAll('tbody .oc-cells > *') ?? [])].map((cell) => cell.textContent);
    expect(cells()).toEqual(['A', '…']);
    expect(section('contests')?.querySelector('[role="alert"]')?.textContent).toContain('only tried problems show');
    expect(section('strengths')?.querySelector('[role="alert"]')?.textContent).toContain(
      'The problem list did not load',
    );

    const listed = (index: string) => ({
      key: `7${index}`,
      contestId: 7,
      index,
      name: index,
      rating: 1900,
      tags: [],
      solvedCount: 1,
    });
    vi.mocked(getProblemset).mockResolvedValue({ value: [listed('A'), listed('B')], at });
    tryAgain('contests');
    await settled();
    expect(cells()).toEqual(['A', 'B']);
    expect(document.querySelector('#oc-profile [role="alert"]')).toBeNull();
    expect(getContestInfo).toHaveBeenCalledTimes(1);
  });

  describe('in a round that shares problems with a round beside it', () => {
    const DIV2 = { ...ROUND, contestId: 8, contestName: 'Round 8 (Div. 2)' };
    const listed = (contestId: number, index: string, name: string) => ({
      key: `${contestId}${index}`,
      contestId,
      index,
      name,
      rating: 1900,
      tags: [],
      solvedCount: 1,
    });
    const mount = async (page?: ContestProblems): Promise<Element[]> => {
      const { value, at } = await getUserSummary('someone');
      const problems = [
        { ...SOLVED, key: '8C', contestId: 8, index: 'C', name: 'Shared' },
        { ...SOLVED, key: '9B', contestId: 9, index: 'B', name: 'Also shared' },
      ];
      vi.mocked(getUserSummary).mockResolvedValue({ value: { ...value, problems }, at });
      vi.mocked(getRatingHistory).mockResolvedValue({ value: [DIV2], at });
      // Codeforces lists a shared problem under Div. 1 only.
      const list = [listed(8, 'A', 'First'), listed(9, 'A', 'Shared'), listed(9, 'B', 'Also shared')];
      vi.mocked(getProblemset).mockResolvedValue({ value: list, at });
      vi.mocked(peekContestProblems).mockResolvedValue(new Map(page ? [[8, page]] : []));
      await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {} });
      await settled();
      return [...(section('contests')?.querySelectorAll('tbody .oc-cells > *') ?? [])];
    };

    it('shows the shared problems the person tried, and that there can be more', async () => {
      const cells = await mount();
      expect(cells.map((cell) => cell.textContent)).toEqual(['A', 'C', '…']);
      expect(cells[1]?.classList.contains('oc-cell--later')).toBe(true);
    });

    it('shows the whole list when a page of the contest left it, with a solve in the other round', async () => {
      const entry = (index: string, name: string) => ({ index, name, rating: 0, tags: [] });
      const cells = await mount({
        name: '',
        problems: [entry('A', 'First'), entry('C', 'Shared'), entry('D', 'Also shared')],
        isWhole: true,
        askedAtMs: 0,
      });
      expect(cells.map((cell) => cell.textContent)).toEqual(['A', 'C', 'D']);
      expect(cells[2]?.classList.contains('oc-cell--later')).toBe(true);
    });
  });

  it('marks a contest that a loaded problem list does not know yet', async () => {
    const { value, at } = await getUserSummary('someone');
    vi.mocked(getUserSummary).mockResolvedValue({
      value: { ...value, problems: [{ ...SOLVED, key: '7A', contestId: 7 }] as never },
      at,
    });
    vi.mocked(getRatingHistory).mockResolvedValue({ value: [ROUND], at });
    vi.mocked(getProblemset).mockResolvedValue({ value: [], at });
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {} });
    await settled();
    expect(section('contests')?.querySelector('tbody .oc-cells')?.textContent).toBe('A…');
    expect(document.querySelector('#oc-profile [role="alert"]')).toBeNull();
  });

  it('does not take a rating that did not load for no rating', async () => {
    vi.mocked(getProblemset).mockResolvedValue({ value: [], at: 1 });
    vi.mocked(getRatingHistory).mockImplementation((handle) =>
      handle === 'viewer' ? Promise.reject(BUSY) : Promise.resolve({ value: [], at: 1 }),
    );
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {}, moreOpen: true });
    await settled();
    expect(section('compare')?.textContent).toContain('Your rating did not load');
    expect(section('compare')?.textContent).not.toContain('no rating for you');
    vi.mocked(getRatingHistory).mockResolvedValue({ value: [ROUND], at: 1 });
    tryAgain('compare');
    await settled();
    expect(section('compare')?.textContent).toContain('solved fewer than');
  });

  it('says on Show mine that the own submissions did not load', async () => {
    const theirs = await getUserSummary('someone');
    vi.mocked(getUserSummary).mockImplementation((handle) =>
      handle === 'viewer' ? Promise.reject(BUSY) : Promise.resolve(theirs),
    );
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {}, showMine: true });
    await settled();
    expect(section('solved')?.querySelector('.oc-bars')).not.toBeNull();
    expect(section('solved')?.querySelector('[role="alert"]')?.textContent).toContain('Your submissions did not load');
    vi.mocked(getUserSummary).mockResolvedValue(theirs);
    tryAgain('solved');
    await vi.waitFor(() => {
      expect(section('solved')?.querySelector('.oc-legend__key--me')).not.toBeNull();
    });
  });

  it('requests nothing when every Overclock section is off', async () => {
    await fakeBrowser.storage.sync.set({
      settings: { profileSections: { contests: false, solved: false, strengths: false } },
    });
    await mountProfilePanel('someone', { selectedBucket: null, seed: 1, expanded: {} });
    expect(drawnSections()).toEqual([]);
    expect(getUserSummary).not.toHaveBeenCalled();
    expect(getRatingHistory).not.toHaveBeenCalled();
    expect(getProblemset).not.toHaveBeenCalled();
  });
});
