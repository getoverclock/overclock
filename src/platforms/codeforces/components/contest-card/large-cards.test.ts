import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import type * as MyContests from '@/platforms/codeforces/my-contests';
import { registeredContests, rememberContestPlans } from '@/platforms/codeforces/my-contests';
import { contestRows, contestsToAll } from '@/platforms/codeforces/skin/adapters/contest-rows';

vi.mock('@/platforms/codeforces/my-contests', async (original) => {
  const real = await original<typeof MyContests>();
  return { ...real, registeredContests: vi.fn(() => new Set<number>()) };
});

const ENTER = '<a class="red-link" href="/contest/ID">Enter »</a>';
const OVER = '<a href="/contest/ID">Enter</a>';
const RUNNING =
  '<div><a href="/contest/ID/standings">Current standings</a></div><div>Running</div><div><span class="countdown">01:00:00</span></div>';
const BEFORE = '<div>Before start</div><div><span class="countdown" noredirection="true">16:38:55</span></div>';
/** As the real page of a finished round had it. */
const HACKING =
  '<div><a href="/contest/ID/standings">Preliminary results</a><div class="smaller">open hacking: <span class="countdown" noredirection="true">11:49:10</span></div></div>';
const RESULTS = '<div><a href="/contest/ID/standings">Preliminary results</a></div>';
const REGISTER =
  '<a href="/contestRegistration/ID" class="red-link">Register »</a><div>Until closing <span class="countdown">01:00:00</span></div>';
const CLOSED = 'Registration closed';
const DONE = '<span class="welldone">Registration completed</span>';

interface Row {
  readonly state: string;
  readonly enter?: string;
  readonly action?: string;
  readonly name?: string;
}

const NOTE = `<div class="notice small" style="float: right">* To view the complete list, click <a href="/contests?complete=true">the link</a>.</div>`;

function draw(rows: readonly Row[], layout = 'lineup'): HTMLElement[] {
  document.documentElement.dataset.ocContestsLayout = layout;
  document.documentElement.toggleAttribute('data-oc-contest-cards', layout !== 'table');
  const html = rows.map(({ state, enter = '', action = CLOSED, name = 'Codeforces Round 1138 (Div. 3)' }, at) =>
    `<tr data-contestid="ID"><td>${name}<br>${enter}</td><td><a href="/profile/ada" class="rated-user">ada</a></td><td><span class="format-time">Dec/22/2026 17:35</span></td><td>02:00</td><td class="state">${state}</td><td>${action}<a class="contestParticipantCountLinkMargin" href="/contestRegistrants/ID">x28099</a></td></tr>`.replaceAll(
      'ID',
      String(at + 1),
    ),
  );
  document.body.innerHTML = `<div class="oc-head__tools"><i></i></div><div class="contestList"><div class="contests-table"><div class="datatable"><div><table><tbody><tr><th>Name</th><th>Writers</th><th>Start</th><th>Length</th><th>&nbsp;</th><th>&nbsp;</th></tr>${html.join('')}</tbody></table></div></div>${NOTE}</div></div>`;
  const drawn = [...document.querySelectorAll<HTMLElement>('tr[data-contestid]')];
  for (const row of drawn) contestRows.adapt(row);
  return drawn;
}

const words = (part: Element | null | undefined): string | null =>
  part?.textContent.replace(/\s+/g, ' ').trim() ?? null;
const cards = (): Element[] => [...document.querySelectorAll('.oc-contest-large')];
const all = (selector: string, root: ParentNode = document): (string | null)[] =>
  [...root.querySelectorAll(selector)].map(words);

describe('the short Contests page', () => {
  afterEach(() => {
    delete document.documentElement.dataset.ocContestsLayout;
    document.documentElement.removeAttribute('data-oc-contest-cards');
    document.body.innerHTML = '';
    localStorage.clear();
    vi.mocked(registeredContests).mockReturnValue(new Set());
  });

  it.each([
    ['before the start', { state: BEFORE, action: REGISTER }, 'Before the start', '16h 38m until start', ['Register']],
    ['before the start, registered', { state: BEFORE, action: DONE }, 'Before the start', '16h 38m until start', []],
    ['running', { state: RUNNING, enter: ENTER, action: REGISTER }, 'Running now', '1h left', ['Enter', 'Standings']],
    [
      'open hacking',
      { state: HACKING, enter: OVER },
      'Open hacking',
      '11h 49m left',
      ['Preliminary results', 'Problems'],
    ],
    [
      'system testing',
      { state: `${RESULTS}<div>System testing: 38%</div>`, enter: OVER },
      null,
      'System testing',
      ['Preliminary results', 'Problems'],
    ],
    [
      'preliminary results without a countdown',
      { state: RESULTS, enter: OVER },
      null,
      'Preliminary results',
      ['Standings', 'Problems'],
    ],
    [
      'words that Overclock does not know',
      { state: `${RESULTS}<div>The jury checks the results</div>`, enter: OVER },
      null,
      'The jury checks the results',
      ['Preliminary results', 'Problems'],
    ],
  ])('says %s as the page does', (_, row, state, big, buttons) => {
    draw([row]);
    const [card] = cards();
    expect(words(card?.querySelector('.oc-contest-large__state')) ?? null).toBe(state);
    expect(words(card?.querySelector('.oc-contest-large__big'))?.replace(/([hm])(left|until)/, '$1 $2')).toBe(big);
    expect(all('.oc-contest-large__actions > a', card)).toEqual(buttons);
    expect(card?.querySelectorAll('.oc-button--primary')).toHaveLength(buttons.length ? 1 : 0);
    expect(card?.textContent).not.toContain('Starts in');
  });

  it('says that the person is registered, before the start and during the round', () => {
    vi.mocked(registeredContests).mockReturnValue(new Set([2]));
    draw([
      { state: BEFORE, action: DONE },
      { state: RUNNING, enter: ENTER },
    ]);
    expect(words(cards()[0]?.querySelector('.oc-contest-large__actions'))).toBe('Registered');
    expect(words(cards()[1]?.querySelector('.oc-contest-large__say'))).toBe('You are registered');
  });

  it('offers to register while a round runs only when the page does', () => {
    draw([
      { state: RUNNING, enter: ENTER, action: REGISTER },
      { state: RUNNING, enter: ENTER },
    ]);
    const links = cards().map((card) => card.querySelector('.oc-contest-large__say > a')?.getAttribute('href') ?? null);
    expect(links).toEqual(['/contestRegistration/1', null]);
  });

  it('puts the contest of the person first when there are three', () => {
    draw([
      { state: RUNNING, enter: ENTER },
      { state: RUNNING, enter: ENTER, action: DONE },
      { state: RUNNING, enter: ENTER },
    ]);
    expect(cards().map((card) => card.getAttribute('data-contest'))).toEqual(['2', '1', '3']);
    expect(document.querySelector('.oc-contest-few')?.getAttribute('data-count')).toBe('3');
  });

  it('starts and ends a contest while the page stays open', () => {
    vi.useFakeTimers();
    try {
      draw([{ state: BEFORE.replace('16:38:55', '00:00:05'), action: REGISTER }]);
      vi.advanceTimersByTime(6000);
      expect(words(cards()[0]?.querySelector('.oc-contest-large__state'))).toBe('Running now');
      expect(all('.oc-contest-large__actions > a')).toEqual(['Enter', 'Standings']);
      vi.advanceTimersByTime(2 * 3_600_000);
      expect(words(cards()[0]?.querySelector('.oc-contest-large__big'))).toBe('Finished');
      expect(all('.oc-contest-large__actions > a')).toEqual(['Standings', 'Problems']);
      expect(cards()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops the clock and the words before it when the open hacking phase ends', () => {
    vi.useFakeTimers();
    try {
      draw([{ state: HACKING.replace('11:49:10', '00:00:05'), enter: OVER }]);
      vi.advanceTimersByTime(6000);
      expect(words(cards()[0]?.querySelector('.oc-contest-large__big'))).toBe('Preliminary results');
      expect(cards()[0]?.querySelector('.oc-contest-large__state')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('has the heads and the state of a contest that is over in Table', () => {
    const [row] = draw([{ state: HACKING, enter: OVER }], 'table');
    expect(all('th').slice(-2)).toEqual(['State', 'Actions']);
    expect(words(row?.querySelector('[data-oc-contest-standings="with-state"] .oc-contest-left'))).toBe('11h 49m');
    draw([{ state: `${RESULTS}<div>System testing: 38%</div>`, enter: OVER }], 'table');
    expect(words(document.querySelector('[data-oc-contest-label="over"]'))).toBe('System testing: 38%');
    draw([{ state: RESULTS, enter: OVER }], 'table');
    expect(document.querySelector('table')?.hasAttribute('data-oc-contest-no-state')).toBe(true);
  });

  it('lists the next contests that an earlier page named, and nothing without them', () => {
    draw([{ state: HACKING, enter: OVER }]);
    expect(document.querySelector('.oc-contest-after')).toBeNull();
    const day = 86_400_000;
    const plan = { length: '2h', opensAt: 0, isOpen: true };
    rememberContestPlans(
      new Map([
        [1, { ...plan, name: 'The one on the page', startsAt: Date.now() + day }],
        [7, { ...plan, name: 'Later', startsAt: Date.now() + 2 * day }],
        [8, { ...plan, name: 'Sooner', startsAt: Date.now() + day, isOpen: false, opensAt: Date.now() + day / 2 }],
        [9, { ...plan, name: 'Started', startsAt: Date.now() - day }],
        [10, { length: '3h' }],
      ]),
    );
    draw([{ state: HACKING, enter: OVER }]);
    expect(all('.oc-contest-after__name > a')).toEqual(['Sooner', 'Later']);
    expect(all('.oc-contest-after__action')).toEqual(['Registration opens in 12h', 'Register']);
  });

  it('has the star of a friend beside a writer, as the row has', async () => {
    await friendStore.start('me', ['Ada']);
    draw([{ state: HACKING, enter: OVER }]);
    const link = document.querySelector('.oc-contest-large .oc-contest-person a.rated-user');
    expect(link?.nextElementSibling?.localName).toBe('oc-friend-mark');
  });

  it('takes everything away again', () => {
    const rows = draw([{ state: HACKING, enter: OVER }]);
    for (const row of rows) contestRows.revert?.(row);
    expect(document.querySelector('.oc-contest-few, .oc-contest-after, [data-oc-contest-short]')).toBeNull();
  });

  it.each(['lineup', 'board', 'table'])(
    'has one link to all contests, with the address of the page, in %s',
    (layout) => {
      draw([{ state: HACKING, enter: OVER }], layout);
      const note = document.querySelector<HTMLElement>('.notice.small');
      if (!note) throw new Error('no note');
      contestsToAll.adapt(note);
      contestsToAll.adapt(note);
      expect(all('.oc-head__tools > a.oc-contests-all')).toEqual(['All contests']);
      expect(document.querySelector('.oc-contests-all')?.getAttribute('href')).toBe('/contests?complete=true');
      contestsToAll.revert?.(note);
      expect(document.querySelector('.oc-contests-all, [data-oc-contests-to-all]')).toBeNull();
    },
  );

  it('adds no link when the sentence has none', () => {
    draw([{ state: HACKING, enter: OVER }]);
    const note = document.querySelector<HTMLElement>('.notice.small');
    if (!note) throw new Error('no note');
    note.textContent = 'Nothing to see';
    contestsToAll.adapt(note);
    expect(document.querySelector('.oc-contests-all')).toBeNull();
  });
});
