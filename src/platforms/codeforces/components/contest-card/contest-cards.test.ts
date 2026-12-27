import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseContestName } from '@/platforms/codeforces/contest-name';
import { pickNextContest, type UpcomingContest } from '@/platforms/codeforces/features/command-palette/next-contest';
import { contestRows, contestUnratedAllowed } from '@/platforms/codeforces/skin/adapters/contest-rows';
import { nameTableColumns } from '@/platforms/codeforces/table-columns';

import type { ContestFacts } from './contest-facts';
import { contestHero, nextContests } from './hero';
import { handlesThatFit, showWriterCards, writersLine, writersOnPage } from './writers';

const SAVED_PAGES = join(import.meta.dirname, '../../../../../../../codeforces-extension/.local/lab/fixtures');
const savedPage = (name: string): string => join(SAVED_PAGES, name);

/** The rows alone: a parsed copy of the whole page would try to load its stylesheets. */
const savedRows = (html: string): string[] =>
  [...html.matchAll(/<tr[^>]*data-contestId=[\s\S]*?<\/tr>/gi)].map(([markup]) => markup);

const datatable = (rows: string): string =>
  `<div class="datatable"><div><table><tbody>
<tr><th>Name</th><th>Writers</th><th>Start</th><th>Length</th><th>&nbsp;</th><th>&nbsp;</th></tr>${rows}
</tbody></table></div></div>`;

const table = (kind: 'upcoming' | 'past', rows: string): string =>
  kind === 'past'
    ? `<div class="contests-table">${datatable(rows)}</div>`
    : `<div class="contestList">${datatable(rows)}<div class="contests-table"></div></div>`;

/** The page with one list: chosen contests, and what Codeforces serves during a round. */
const onlyTable = (rows: string, form: 'past' | 'list' = 'past'): string =>
  `<div class="contestList">${form === 'past' ? `<div class="contests-table">${datatable(rows)}</div>` : datatable(rows)}
<div class="notice">* To view the complete list, click <a href="/contests">the link</a>.</div></div>`;

interface RowText {
  readonly id: number;
  readonly name: string;
  readonly writers?: string;
  readonly start?: string;
  readonly state?: string;
  readonly action?: string;
}

const countLink = (id: number, count: number): string =>
  `<a class="contestParticipantCountLinkMargin" title="Registered" href="/contestRegistrants/${String(id)}">x${String(count)}</a>`;

const row = ({ id, name, writers = '', start = 'Dec/22/2026 17:35', state, action = '' }: RowText): string =>
  `<tr data-contestid="${String(id)}"><td>${name}<br></td><td class="small">${writers}</td><td><span class="format-time">${start}</span></td><td>03:00</td>
<td class="state">${state ?? '<div>Before start <span class="countdown"><span title="64:00:00">3 days</span></span></div>'}</td><td>${action}</td></tr>`;

const register = (id: number, count: number): string =>
  `<a href="/contestRegistration/${String(id)}" class="red-link">Register »</a>${countLink(id, count)}`;

const writer = (handle: string): string => `<a href="/profile/${handle}" class="rated-user user-blue">${handle}</a>`;

const div = (id: number, division: number, action: string): string =>
  row({ id, name: `Codeforces Round 1142 (Div. ${String(division)})`, writers: writer('MikeMirzayanov'), action });

const HOUR = 3_600_000;

const facts = (name: string, startsAt: number, phase: ContestFacts['phase'] = 'open'): ContestFacts => ({
  id: startsAt,
  name: parseContestName(name),
  phase,
  registered: phase === 'registered',
  day: `Day ${String(startsAt)}`,
  clock: '17:35',
  length: '2h',
  people: '',
  peopleHref: null,
  writers: [],
  registerHref: null,
  ownAction: [],
  startsAt,
  endsAt: startsAt + 2 * HOUR,
  opensAt: null,
  closesAt: null,
  stateWords: '',
  stateEndsAt: null,
  standings: null,
  virtualHref: null,
  extraRegistration: null,
});

function draw(html: string, layout = 'lineup'): HTMLElement[] {
  document.documentElement.dataset.ocContestsLayout = layout;
  document.body.innerHTML = html;
  const rows = [...document.querySelectorAll<HTMLElement>('tr[data-contestid]')];
  for (const each of rows) contestRows.adapt(each);
  return rows;
}

/** The saved contest list in parts, every row in one of them: the test DOM is slow with the whole list. */
const PAST_ROWS_IN_A_PART = 20;
const savedListParts = (() => {
  if (!existsSync(savedPage('contests.html'))) return [];
  const page = readFileSync(savedPage('contests.html'), 'utf8');
  const pastAt = page.indexOf('contests-table');
  const upcoming = savedRows(page.slice(0, pastAt));
  const past = savedRows(page.slice(pastAt));
  return Array.from({ length: Math.ceil(past.length / PAST_ROWS_IN_A_PART) }, (_, part) => {
    const from = part * PAST_ROWS_IN_A_PART;
    return {
      part: part + 1,
      upcoming: part === 0 ? upcoming : [],
      past: past.slice(from, from + PAST_ROWS_IN_A_PART),
      ofPage: page.match(/<tr[^>]*data-contestId=/gi)?.length ?? 0,
    };
  });
})();

const hero = (): Element | null => document.querySelector('.oc-contest-hero');
const text = (root: ParentNode | null | undefined, selector: string): string | null =>
  root?.querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim() ?? null;

describe('contest rows as cards', () => {
  beforeEach(() => {
    // Every row counts as near; which rows wait is tested on its own.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private readonly call: (entries: object[]) => void) {}
        observe(target: Element): void {
          this.call([{ isIntersecting: true, target }]);
        }
        unobserve(): void {
          // Nothing waits here.
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.ocContestsLayout;
    document.body.innerHTML = '';
  });

  it('puts the emblem first, the short title, the chips and the writers in a row', () => {
    const [first] = draw(
      table(
        'upcoming',
        row({
          id: 1,
          name: 'Codeforces Round 1144 (Div. 2, based on School Olympiad)',
          writers: ['Ann', 'bo', 'cy', 'dan', 'eve'].map(writer).join('<br>'),
          action: register(1, 9600),
        }),
      ),
    );
    const name = first?.querySelector('td');
    expect(name?.firstElementChild?.getAttribute('data-emblem')).toBe('div2');
    expect(text(name, '[data-oc-contest-name] > .oc-contest-part')).toBe('Codeforces Round 1144 Div. 2');
    expect(name?.querySelectorAll('.oc-contest-chip').length).toBeGreaterThan(0);
    expect([...(name?.querySelectorAll('.oc-contest-face') ?? [])].map((slot) => slot.textContent)).toEqual([
      'A',
      'B',
      'C',
    ]);
    expect(name?.querySelectorAll('[data-oc-contest-sub] > a')).toHaveLength(5);
    expect(text(name, '.oc-contest-meta')).toMatch(/ · 3h · 9,600 registered$/);
  });

  it.each([1, 3, 4, 7])('shows faces and a count that add up to %i writers', (total) => {
    const line = writersLine(Array.from({ length: total }, (_, i) => `w${String(i)}`));
    const faces = line?.querySelectorAll('.oc-contest-face').length ?? 0;
    expect(faces).toBeLessThanOrEqual(3);
    expect(faces + Number(text(line, '.oc-contest-more') ?? 0)).toBe(total);
  });

  it('names only the handles that fit whole', () => {
    expect(handlesThatFit([80, 60, 50], 3, 200)).toBe(3);
    expect(handlesThatFit([80, 60, 50], 4, 200)).toBe(2);
    expect(handlesThatFit([80, 60, 50], 3, 185)).toBe(2);
    expect(handlesThatFit([300, 60], 2, 200)).toBe(0);
  });

  it('draws a past row further down only when it comes near', () => {
    let near: (entries: object[]) => void = () => undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        constructor(call: (entries: object[]) => void) {
          near = call;
        }
      },
    );
    vi.resetModules();
    const past = Array.from({ length: 12 }, (_, i) => row({ id: i + 1, name: `Hello ${String(i)}`, state: '' }));
    return import('@/platforms/codeforces/skin/adapters/contest-rows').then((fresh) => {
      document.documentElement.dataset.ocContestsLayout = 'lineup';
      document.body.innerHTML = table('past', past.join(''));
      const rows = [...document.querySelectorAll<HTMLElement>('tr[data-contestid]')];
      for (const each of rows) fresh.contestRows.adapt(each);
      const drawn = (): number => document.querySelectorAll('tr .oc-contest-emblem').length;
      const length = rows[11]?.querySelector('[data-oc-contest-cell="length"]');
      expect(text(length, '.oc-contest-words')).toBe('3h');
      expect(rows[11]?.getAttribute('role')).toBe('row');
      expect(drawn()).toBe(8);
      near([{ isIntersecting: false, target: rows[11] }]);
      expect(drawn()).toBe(8);
      near([{ isIntersecting: true, target: rows[11] }]);
      expect(drawn()).toBe(9);
      expect(length?.querySelectorAll('.oc-contest-words')).toHaveLength(1);
    });
  });

  it('says nothing about writers who are not announced', () => {
    const [first] = draw(table('upcoming', row({ id: 1, name: 'Hello 2027' })));
    expect(first?.querySelector('.oc-contest-writers')).toBeNull();
    expect(writersOnPage()).toEqual([]);
  });

  it('picks the next contest by registration, then by rating, then by time', () => {
    const list = [
      facts('ICPC, SWERC (Unrated, Online Mirror)', 1),
      facts('Educational Codeforces Round 190 (Rated for Div. 2)', 2),
      facts('Codeforces Round 1142 (Div. 1)', 3),
      facts('Codeforces Round 1142 (Div. 2)', 3),
    ];
    const next = (contests: ContestFacts[], rating: number | null) => nextContests(contests, rating, 0);
    const picked = (contests: ContestFacts[], rating: number | null): string[] | undefined =>
      next(contests, rating)?.group.map(({ name }) => name.raw);
    expect(picked(list, 2200)).toEqual(['Codeforces Round 1142 (Div. 1)', 'Codeforces Round 1142 (Div. 2)']);
    expect(picked(list, 0)).toEqual(['Educational Codeforces Round 190 (Rated for Div. 2)']);
    expect(picked([...list, facts('Kotlin Heroes 15', 1.5, 'registered')], 2200)).toEqual(['Kotlin Heroes 15']);
    expect(picked(list.slice(0, 1), 1500)).toEqual(['ICPC, SWERC (Unrated, Online Mirror)']);
    expect(picked(list, null)).toEqual(['ICPC, SWERC (Unrated, Online Mirror)']);
    expect([null, 0].map((rating) => next(list, rating)?.reason)).toEqual(['time', 'rated']);
    expect(next([...list, facts('Kotlin Heroes 15', 1.5, 'registered')], null)?.reason).toBe('registered');
    expect(nextContests([{ ...facts('Hello 2027', 1), day: '' }], 0, 0)).toBeNull();
  });

  it('agrees with the g n shortcut for every rating and registration', () => {
    const names = [
      'ICPC, SWERC (Unrated, Online Mirror)',
      'Educational Codeforces Round 190 (Rated for Div. 2)',
      'Codeforces Round 1142 (Div. 1)',
    ];
    const cached = names.map((name, i): UpcomingContest => [i + 1, name, (i + 1) * 100, 7200]);
    for (const mine of [0, 1, 3])
      for (const rating of [null, 0, 1500, 2200])
        for (const now of [0, 150]) {
          const list = names.map((name, i) => ({
            ...facts(name, (i + 1) * 100_000, i + 1 === mine ? 'registered' : 'open'),
            id: i + 1,
          }));
          expect(nextContests(list, rating, now * 1000)?.group[0]?.id).toBe(
            pickNextContest(cached, rating, now, new Set([mine]))?.[0],
          );
        }
  });

  it('leads with the round the user is in, but not with a challenge of two weeks', () => {
    const now = 10 * HOUR;
    const round = facts('Codeforces Round 1142 (Div. 2)', now - HOUR, 'running');
    const later = facts('Codeforces Round 1143 (Div. 2)', now + HOUR);
    const first = (contests: ContestFacts[]): string | undefined =>
      nextContests(contests, 1500, now)?.group[0]?.name.raw;
    expect(first([{ ...round, registered: true }, later])).toBe(round.name.raw);
    expect(first([round, later])).toBe(later.name.raw);
    expect(first([{ ...round, registered: true, endsAt: now + 300 * HOUR }, later])).toBe(later.name.raw);
    const card = contestHero({ group: [{ ...round, registered: true }], reason: 'running' }, 1500, undefined, now);
    expect(text(card, '.oc-contest-hero__eyebrow')).toBe('Running now');
    expect(card?.querySelector('a.oc-button--primary')?.getAttribute('href')).toBe(`/contest/${String(round.id)}`);
    expect(text(card, '.oc-contest-hero__time')).toMatch(/left$/);
    expect(card?.querySelector('a.oc-button--ghost')?.getAttribute('href')).toBe(
      `/contest/${String(round.id)}/standings`,
    );
  });

  it('says when registration opens or closes, and that extra registration follows', () => {
    const now = Date.now();
    const open = { ...facts('Codeforces Round 1142 (Div. 2)', now + 70 * HOUR), closesAt: now + 69.5 * HOUR };
    const card = (contest: ContestFacts): Element | null => contestHero({ group: [contest], reason: 'rated' }, 1500);
    expect(text(card(open), '.oc-contest-deadline')).toBe('Closes in 2d 21h');
    expect(card(open)?.querySelector('.oc-contest-extra')).toBeNull();
    const extra = card({ ...open, extraRegistration: 'You can register later.' });
    expect(extra?.querySelector('.oc-contest-extra i')?.getAttribute('title')).toBe('You can register later.');
    const waiting = card({ ...open, phase: 'waiting', closesAt: null, opensAt: now + 21.5 * HOUR });
    expect(text(waiting, '.oc-contest-deadline')).toMatch(/^Registration opens in 21h (?:30|29)m$/);
    expect(waiting?.querySelectorAll('.oc-contest-deadline')).toHaveLength(1);
    expect(waiting?.querySelector('button')).toBeNull();
  });

  it('names the contests rated for a known rating, and none without one', () => {
    const now = Date.now();
    const group = [1, 2, 3].map((n) => facts(`Codeforces Round 1142 (Div. ${String(n)})`, now + HOUR));
    const named = (rating: number | null): (string | null)[] =>
      [...(contestHero({ group, reason: 'time' }, rating)?.querySelectorAll('.oc-contest-ticket') ?? [])]
        .filter((ticket) => ticket.querySelector('.oc-contest-rated'))
        .map((ticket) => text(ticket, 'b'));
    expect(named(1424)).toEqual(['Div. 2', 'Div. 3']);
    expect(named(2200)).toEqual(['Div. 1']);
    expect(named(null)).toEqual([]);
  });

  it('shows one card with a ticket for every division of the next round', () => {
    draw(
      table(
        'upcoming',
        div(11, 1, `Registration is closed ${countLink(11, 178)}`) +
          div(12, 2, register(12, 841)) +
          div(13, 3, '<span class="welldone">Registration completed</span>') +
          row({
            id: 14,
            name: 'Good Bye 2026',
            start: 'Dec/29/2026 17:35',
            state: '<div>Before start <span class="countdown"><span title="232:00:00">10 days</span></span></div>',
          }),
      ),
    );
    expect(document.querySelectorAll('.oc-contest-hero')).toHaveLength(1);
    expect(text(hero(), '.oc-contest-hero__title')).toBe('Codeforces Round 1142');
    const tickets = [...(hero()?.querySelectorAll('.oc-contest-ticket') ?? [])];
    expect(tickets.map((ticket) => text(ticket, 'b'))).toEqual(['Div. 1', 'Div. 2', 'Div. 3']);
    expect(tickets.map((ticket) => ticket.lastElementChild?.firstElementChild?.textContent)).toEqual([
      'Registration is closed ',
      'Register',
      'Registered',
    ]);
    expect(hero()?.querySelector('.oc-contest-emblem--poster')).toBeNull();
    expect(tickets[1]?.querySelector('a.oc-button')?.getAttribute('href')).toBe('/contestRegistration/12');
    expect(tickets.map((ticket) => ticket.hasAttribute('data-mine'))).toEqual([false, false, true]);
  });

  it('leaves a running contest out of the next contest and says when that one is unrated', () => {
    draw(
      table(
        'upcoming',
        row({
          id: 21,
          name: 'ICPC Challenge<br><a class="red-link" href="/contest/21">Enter »</a>',
          state: '<div>Running</div><div><span class="countdown">3 days</span></div>',
        }) +
          row({ id: 22, name: '2026-2027 ICPC, SWERC (Unrated, Online Mirror, ICPC Rules)', action: register(22, 5) }),
      ),
    );
    expect(text(hero(), '.oc-contest-hero__title')).toBe('2026-2027 ICPC, SWERC');
    expect(text(hero(), '[data-chip="unrated"]')).toBe('Unrated');
    expect(hero()?.querySelector('.oc-contest-emblem--poster')?.hasAttribute('data-hollow')).toBe(true);
  });

  it('takes the rows of the hero out of the list, except while the filter field holds text', async () => {
    const [first, second] = draw(
      table('upcoming', div(12, 2, register(12, 841)) + row({ id: 14, name: 'ICPC Mirror (Unrated)' })),
    );
    const field = document.createElement('input');
    const filter = document.createElement('span');
    filter.className = 'filter';
    filter.append(field);
    document.querySelector('.datatable')?.prepend(filter);
    const hidden = (): boolean[] =>
      [first, second].map((each) => each?.hasAttribute('data-oc-contest-in-hero') === true);
    expect(hidden()).toEqual([true, false]);
    field.value = '1142';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    expect(hidden()).toEqual([false, false]);
    field.value = '';
    if (first) first.style.display = 'grid';
    if (second) second.style.display = 'none';
    await vi.waitFor(() => {
      expect(hidden()).toEqual([true, false]);
    });
    expect([first?.style.display, second?.style.display]).toEqual(['', 'none']);
  });

  it('shows words it does not know as they are, and never guesses a state or loses a link', () => {
    const native = row({ id: 1, name: 'Codeforces Round 1142 (Div. 2)', action: register(1, 5) });
    const variants = [
      native.replace('class="red-link"', 'class="new-link"'),
      native.replace('<td>03:00</td>', ''),
      native.replace(/<span class="countdown">.*?<\/span><\/span>/, ''),
      native.replace('Dec/22/2026 17:35', 'soon'),
      native.replace(/<td class="state">.*?<\/td>/, '<td class="state">Postponed</td>'),
    ];
    for (const variant of variants) {
      const [drawn] = draw(table('upcoming', variant));
      expect(drawn?.querySelector('a[href="/contestRegistration/1"]')).not.toBeNull();
      expect(document.body.textContent).not.toMatch(/registration (?:is )?closed|system testing/i);
    }
    expect(text(document, '.oc-contest-said')).toBe('Postponed');
    for (const variant of variants.slice(1)) {
      draw(table('upcoming', variant));
      expect(hero()).toBeNull();
    }
  });

  it('names each state of a contest', () => {
    const rows = draw(
      table(
        'upcoming',
        row({ id: 1, name: 'A', action: 'Before registration <span class="countdown">3 days</span>' }) +
          row({ id: 2, name: 'B', action: register(2, 1) }) +
          row({ id: 3, name: 'C', action: '<span class="welldone">Registration completed</span>' }) +
          row({ id: 4, name: 'D', action: countLink(4, 7) }) +
          row({ id: 5, name: 'E', state: 'System testing 64%' }) +
          row({ id: 6, name: 'F', action: 'Registration is closed' }),
      ),
    );
    expect(rows.map((each) => each.querySelector('td.state')?.getAttribute('data-oc-contest-phase'))).toEqual([
      'waiting',
      'open',
      'registered',
      'other',
      'testing',
      'closed',
    ]);
    expect(text(rows[0], '[data-oc-contest-opens] .oc-contest-words')).toBe('Registration opens in');
    expect(text(rows[5], '[data-oc-contest-cell="action"]')).toBe('Registration is closed');
    expect(text(rows[4], '.oc-contest-testing')).toBe('System testing64% judged');
  });

  it('fills the photos of the writers without moving the letters away', () => {
    draw(
      table('past', row({ id: 31, name: 'Codeforces Round 1140 (Div. 3)', writers: writer('Friendiks'), state: '' })),
    );
    expect(writersOnPage()).toEqual(['Friendiks']);
    const avatar = 'https://userpic.codeforces.org/1/avatar/x.jpg';
    const cards = new Map([['friendiks', { handle: 'Friendiks', name: 'Ann Lee', rating: 1, avatar }]]);
    showWriterCards(cards);
    showWriterCards(cards);
    const slot = document.querySelector('.oc-contest-face');
    expect(slot?.textContent).toBe('F');
    expect(slot?.querySelectorAll('img')).toHaveLength(1);
    expect(document.querySelector<HTMLElement>('.oc-contest-writers')?.title).toBe('Friendiks (Ann Lee)');
  });

  it('opens the list of all writers, with a link for each', () => {
    const names = ['Ann', 'Bob', 'Cid', 'Dan', 'Eve'];
    draw(
      table(
        'past',
        row({ id: 31, name: 'Codeforces Round 1140 (Div. 3)', writers: names.map(writer).join(''), state: '' }),
      ),
    );
    const buttons = document.querySelectorAll<HTMLButtonElement>('.oc-contest-writers button');
    expect([...buttons].map((button) => button.getAttribute('aria-label'))).toEqual(
      Array(2).fill('Show all 5 writers'),
    );
    buttons[1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const links = document.querySelectorAll('.oc-contest-writerpop a');
    expect([...links].map((link) => link.getAttribute('href'))).toEqual(names.map((name) => `/profile/${name}`));
  });

  it('keeps every link of a row, and says the deadline in the row', () => {
    const [running] = draw(
      table(
        'upcoming',
        row({
          id: 21,
          name: 'ICPC Challenge<br><a class="red-link" href="/contest/21">Enter »</a>',
          state:
            '<div><a href="/contest/21/standings">Current standings</a></div><div>Running</div><div><span class="countdown"><span title="66:34:01">3 days</span></span></div>',
          action: `${register(21, 5)}<div>Until closing <span class="countdown"><span title="66:34:01">3 days</span></span></div><div class="notice">*has extra registration<i title="Later."></i></div>`,
        }),
      ),
    );
    const action = running?.querySelector('[data-oc-contest-cell="action"]');
    expect([...(action?.querySelectorAll('a') ?? [])].map((link) => link.getAttribute('href'))).toEqual([
      '/contest/21',
      '/contestRegistration/21',
      '/contest/21/standings',
    ]);
    expect(text(action, '[data-oc-contest-act="standings"] .oc-contest-words')).toBe('Standings');
    expect(text(action, '.oc-contest-deadline')).toBe('Closes in 2d 18h');
    expect(action?.querySelector('[data-oc-contest-note] i')?.getAttribute('title')).toBe('Later.');
  });

  it('says Started at zero, in the hero and in a row', () => {
    vi.useFakeTimers();
    try {
      const soon = (id: number, name: string): string =>
        row({
          id,
          name,
          state: 'Before start <span class="countdown">00:00:05</span>',
          action: '<span class="welldone">Registration completed</span>',
        });
      const rows = draw(
        table('upcoming', soon(41, 'Codeforces Round 1142 (Div. 2)') + soon(42, 'Kotlin Heroes: Episode 15')),
      );
      expect(text(hero(), '.oc-contest-hero__count')).toBe('00:05');
      vi.advanceTimersByTime(7000);
      expect(text(hero(), '.oc-contest-hero__count')).toBe('Started');
      expect(text(hero(), '.oc-contest-hero__eyebrow')).toBe('Running now');
      expect(hero()?.querySelector('a.oc-button--primary')?.textContent).toBe('Enter');
      expect(text(rows[1], '[data-oc-contest-cell="state"] .oc-contest-words')).toBe('Started');
      vi.advanceTimersByTime(3 * HOUR);
      expect(text(hero(), '.oc-contest-hero__count')).toBe('Finished');
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads the Russian page from its structure', () => {
    const start = '22.12.2026 20:35';
    const before = 'До начала <span noRedirection="true" class="countdown"><span title="64:00:00">3 дня</span></span>';
    const rows = draw(
      table(
        'upcoming',
        row({
          id: 50,
          name: 'ICPC Challenge<br><a class="red-link" href="/contest/50">Войти »</a>',
          start,
          state:
            '<div><a href="/contest/50/standings">Текущее положение</a></div><div>Идёт</div><div><span class="countdown"><span title="66:34:01">3 дня</span></span></div>',
        }) +
          row({
            id: 51,
            name: 'Codeforces Round 1142 (Div. 1)',
            start,
            state: before,
            action:
              '<a href="/contestRegistration/51" class="red-link">Регистрация »</a><div>До окончания <span class="countdown">20:00:00</span></div>',
          }) +
          row({
            id: 52,
            name: 'Codeforces Round 1142 (Div. 2)',
            start,
            state: before,
            action: '<span class="welldone">Вы зарегистрированы</span>',
          }) +
          row({
            id: 53,
            name: 'Codeforces Round 1143 (Div. 3)',
            start: '24.12.2026 20:35',
            state: before.replace('64:', '112:'),
            action: 'До регистрации <span class="countdown">21:14:00</span>',
          }),
      ),
    );
    expect(rows.map((each) => each.querySelector('td.state')?.getAttribute('data-oc-contest-phase'))).toEqual([
      'running',
      'open',
      'registered',
      'waiting',
    ]);
    expect(text(hero(), '.oc-contest-hero__title')).toBe('Codeforces Round 1142');
    expect(text(hero(), '.oc-contest-hero__eyebrow')).toBe('Your next contest');
    expect(hero()?.querySelectorAll('.oc-contest-ticket[data-mine]')).toHaveLength(1);
    expect(text(rows[3], '.oc-contest-deadline')).toMatch(/^Registration opens in 21h 1[34]m$/);
    expect(document.querySelectorAll('.oc-contest-said')).toHaveLength(0);
  });

  describe('the contests after the first five', () => {
    const later = (id: number): string => row({ id, name: `ICPC Mirror ${String(id)} (Unrated)` });
    const running = row({
      id: 21,
      name: 'ICPC Challenge<br><a class="red-link" href="/contest/21">Enter »</a>',
      state: '<div>Running</div><div><span class="countdown"><span title="66:34:01">3 days</span></span></div>',
    });
    const mine = row({
      id: 70,
      name: 'ICPC Mirror 70 (Unrated)',
      action: '<span class="welldone">Registration completed</span>',
    });
    const list = (): string =>
      table('upcoming', running + [61, 62, 63, 64, 65, 66, 67].map(later).join('') + mine + later(71));
    const hidden = (): (string | undefined)[] =>
      [...document.querySelectorAll<HTMLElement>('tr[data-oc-contest-later]')].map((each) => each.dataset.contestid);
    const more = (): HTMLButtonElement | null => document.querySelector('.oc-contest-show-more');

    it.each(['lineup', 'board', 'table'])(
      'stand behind a button in %s, but never a running one or one the user is registered for',
      (layout) => {
        const rows = draw(list(), layout);
        expect(hidden()).toEqual(['66', '67', '71']);
        expect([more()?.textContent, more()?.hidden]).toEqual(['Show 3 more', false]);
        more()?.click();
        expect(hidden()).toEqual([]);
        expect(more()?.hidden).toBe(true);
        for (const each of rows) contestRows.revert?.(each);
        expect(more()).toBeNull();
      },
    );

    it('get the focus of the button that shows them, so a keyboard goes on from there', () => {
      const link = (id: number): string =>
        row({ id, name: `ICPC Mirror ${String(id)}`, writers: writer('Ann'), action: register(id, 1) });
      const rows = draw(table('upcoming', [61, 62, 63, 64, 65, 66].map(link).join('')), 'table');
      more()?.focus();
      more()?.click();
      expect(rows[5]?.contains(document.activeElement)).toBe(true);
      for (const each of rows) contestRows.revert?.(each);
    });

    it('show while the filter field holds text, and all of them in Grid, which folds the whole list', async () => {
      const rows = draw(
        list().replace('<div class="datatable">', '<div class="datatable"><span class="filter"><input></span>'),
      );
      const field = document.querySelector<HTMLInputElement>('.filter input');
      if (!field) throw new Error('no field');
      expect(hidden()).toHaveLength(3);
      field.value = '71';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await vi.waitFor(() => {
        expect(hidden()).toEqual([]);
      });
      for (const each of rows) contestRows.revert?.(each);
      draw(list(), 'grid');
      expect(hidden()).toEqual([]);
    });

    it('leave no button on the page once they show', () => {
      const styles = readFileSync(join(import.meta.dirname, 'contest-card.css'), 'utf8');
      expect(styles).toMatch(/\.oc-contest-show-more\[hidden\] \{\s*display: none;/u);
    });

    it('have no button when there are five or fewer', () => {
      draw(table('upcoming', running + [61, 62, 63, 64, 65].map(later).join('')), 'board');
      expect(hidden()).toEqual([]);
      expect(more()?.hidden).toBe(true);
    });
  });

  it.each(['lineup', 'board', 'table'])('writes every time in the same words in %s', (layout) => {
    const [first] = draw(
      table(
        'upcoming',
        row({
          id: 61,
          name: 'ICPC Mirror (Unrated)',
          state: '<div>Before start <span class="countdown"><span title="70:04:00">3 days</span></span></div>',
          action: 'Before registration <span class="countdown">16:38:55</span>',
        }) + row({ id: 62, name: 'ICPC Mirror 2 (Unrated)' }),
      ),
      layout,
    );
    expect(text(first, '[data-oc-contest-cell="length"] .oc-contest-words')).toBe('3h');
    expect(text(first, '[data-oc-contest-cell="state"] .oc-contest-words')).toBe('2d 22h');
    expect(text(first, '[data-oc-contest-cell="action"] .oc-contest-words')).toBe('Registration opens in 16h 38m');
  });

  it.each(
    ['lineup', 'board', 'grid', 'table'].flatMap((layout) => [
      ['every contest in it', '11,12', true, layout] as const,
      ['less than the box', '11,99', false, layout] as const,
    ]),
  )('marks the side box when the list has %s (%s: %s, %s)', (_, ids, marked, layout) => {
    draw(
      `<div id="sidebar"><div><span class="contest-state-phase">Before contest</span><a href="/contests/${ids}">Rounds</a><a href="/contestRegistration/12">Register now »</a></div></div>${table('upcoming', div(11, 1, register(11, 1)) + div(12, 2, register(12, 1)))}`,
      layout,
    );
    expect(document.querySelector('#sidebar > [data-oc-contest-repeats-list]') !== null).toBe(marked);
  });

  describe('on the page of chosen contests, which Codeforces draws with the table of the past ones', () => {
    const heads = (): string[] =>
      [...document.querySelectorAll('th')].map((_, at) => text(document, `th:nth-child(${String(at + 1)})`) ?? '');
    const done = row({
      id: 9,
      name: 'Codeforces Round 9 (Div. 2)',
      state: '<a href="/contest/9/standings">Final standings</a>',
    });

    it('takes a contest that has not started as upcoming, with no card of the next contest over the list', () => {
      const [first] = draw(onlyTable([1, 2, 3, 4].map((at) => div(at, at, register(at, 5))).join('')));
      expect(first?.dataset.ocContestRow).toBe('upcoming');
      expect(heads().at(-1)).toBe('Registration');
      expect(heads()[4]).toContain('Starts in');
      expect(text(first, '.oc-contest-meta')).toMatch(/5 registered$/);
      expect(hero()).toBeNull();
      expect(document.querySelector('table')?.dataset.ocContestTable).toBe('upcoming');
    });

    describe('while a round runs', () => {
      const running = (id: number, division: number, action: string): string =>
        row({
          id,
          name: `Codeforces Round 1143 (Div. ${String(division)})<br><a class="red-link" href="/contest/${String(id)}">Enter »</a>`,
          state: `<div><a href="/contest/${String(id)}/standings">Current standings</a></div><div>Running</div><div><span class="countdown">01:51:05</span></div>`,
          action,
        });
      const list = (): Element | null => document.querySelector('.datatable');
      const closed = 'Registration closed';

      const four = running(1, 1, closed) + running(3, 3, closed) + running(4, 4, closed);

      it.each(['past', 'list'] as const)('Board draws cards for four rounds and no box over them (%s)', (form) => {
        draw(onlyTable(four + running(2, 2, closed), form), 'board');
        expect(list()?.getAttribute('data-oc-contest-form')).toBe('cards');
        expect(list()?.hasAttribute('data-oc-contest-all-in-hero')).toBe(false);
        expect(document.querySelector('.oc-contest-next')).toBeNull();
        expect(heads().at(-1)).toBe('Actions');
        expect(heads()[4]).toContain('Time left');
      });

      it('puts the round of the person in the card and keeps the three other ones in the list', () => {
        const rows = draw(onlyTable(four + running(2, 2, '<span class="welldone">Registered</span>')));
        expect(text(hero(), '.oc-contest-hero__title')).toBe('Codeforces Round 1143 Div. 2');
        expect(hero()?.querySelector('.oc-button--primary')?.textContent).toBe('Enter');
        expect(rows.map((each) => each.hasAttribute('data-oc-contest-in-hero'))).toEqual([false, false, false, true]);
        expect(list()?.hasAttribute('data-oc-contest-all-in-hero')).toBe(false);
      });
    });

    it('gives heads that hold for both when only some have ended', () => {
      const rows = draw(table('past', div(1, 1, register(1, 5)) + done.repeat(3)));
      expect(rows.map((each) => each.dataset.ocContestRow)).toEqual(['upcoming', 'past', 'past', 'past']);
      expect(heads().slice(-2)).toEqual(['State', 'Actions']);
    });

    it('draws both kinds as rows in Grid, which has past contests only', () => {
      const rows = draw(table('past', div(1, 1, register(1, 5)) + done.repeat(3)), 'grid');
      expect(rows.every((each) => each.querySelector('.oc-contest-emblem'))).toBe(true);
      expect(document.querySelector('.oc-contest-grid')).toBeNull();
    });
  });

  it('says "Unrated allowed" after the number of people, also when Codeforces adds the note later', () => {
    const past = [9, 10, 11, 12].map((id) =>
      row({
        id,
        name: `Codeforces Round ${String(id)} (Div. 4)`,
        state: '<a>Final standings</a>',
        action: countLink(id, 5),
      }),
    );
    const [first] = draw(table('past', past.join('')));
    const people = first?.querySelector('[data-oc-contest-cell="count"]');
    people?.insertAdjacentHTML('beforeend', '<div class="unrated-allowed">Unrated allowed</div>');
    const note = people?.querySelector<HTMLElement>('.unrated-allowed');
    if (note) for (let times = 0; times < 2; times += 1) contestUnratedAllowed.adapt(note);
    expect(text(first, '.oc-contest-meta')).toMatch(/3h · 5 took part · Unrated allowed$/);
    // The result shares the line of the date, so a long line of people cannot push it out.
    expect(first?.querySelector('.oc-contest-meta__when')?.lastElementChild?.className).toBe('oc-contest-meta__rank');
    expect(text(first, '.oc-contest-meta__who')).toBe('· 5 took part · Unrated allowed');
  });

  it('adds no parts of a card to a page that opens as Table, and one line over the rows', () => {
    const rows = draw(table('upcoming', div(12, 2, register(12, 841))), 'table');
    expect(document.querySelector('table .oc-contest-emblem, .oc-contest-part, .oc-contest-hero, [role]')).toBeNull();
    const line = (): Element | null =>
      document.querySelector('.oc-contest-next + .datatable')?.previousElementSibling ?? null;
    expect(text(line(), '.oc-contest-next__name')).toBe('Codeforces Round 1142 Div. 2');
    for (const each of rows) contestRows.revert?.(each);
    expect(line()).toBeNull();
  });

  it.runIf(savedListParts.length)('has every row of the saved contest list in the parts below', () => {
    const rows = savedListParts.flatMap(({ upcoming, past }) => [...upcoming, ...past]);
    expect(rows.length).toBeGreaterThan(100);
    expect(rows).toHaveLength(savedListParts[0]?.ofPage ?? 0);
  });

  it.each(savedListParts)('draws the rows of part $part of the saved contest list and reverts them', (part) => {
    const { upcoming, past } = part;
    const html = (upcoming.length ? table('upcoming', upcoming.join('')) : '') + table('past', past.join(''));
    document.body.innerHTML = html;
    const markup = (): string => document.body.innerHTML.replace(/\s+/g, '');
    for (const each of document.querySelectorAll('table')) nameTableColumns(each);
    const before = markup();
    const rows = draw(html);
    expect(rows).toHaveLength(upcoming.length + past.length);
    expect(document.querySelectorAll('tr .oc-contest-emblem')).toHaveLength(rows.length);
    expect(document.querySelectorAll('.oc-contest-said')).toHaveLength(0);
    expect(document.querySelectorAll('tr [data-emblem="generic"]')).toHaveLength(0);
    expect(document.querySelectorAll('.oc-contest-hero')).toHaveLength(upcoming.length ? 1 : 0);
    expect(rows.every((each) => text(each, '[data-oc-contest-name]'))).toBe(true);
    for (const each of rows) contestRows.revert?.(each);
    for (const shared of document.querySelectorAll('#oc-contest-emblems, .oc-contest-writerpop')) shared.remove();
    expect(markup()).toBe(before);
  });

  it.runIf(existsSync(savedPage('gyms.html')))('leaves the rows of the saved gym list alone', () => {
    const rows = draw(table('past', savedRows(readFileSync(savedPage('gyms.html'), 'utf8')).join('')));
    expect(rows.length).toBeGreaterThan(10);
    expect(document.querySelector('.oc-contest-emblem, .oc-contest-part')).toBeNull();
  });
});
