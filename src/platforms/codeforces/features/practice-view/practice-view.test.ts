// @vitest-environment happy-dom
import type { ContestItem, PracticeLog, ProblemItem } from '@/platforms/codeforces/practice/practice-log';
import { PRACTICE_FIXTURE_NOW, PRACTICE_LOG_FIXTURE } from '@/platforms/codeforces/practice/practice-log.fixture';
import type { PracticeLoadOptions, PracticeStatus } from '@/platforms/codeforces/practice/practice-sources';
import { DEFAULT_SETTINGS, saveSettings, type Settings } from '@/settings/settings';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { openPracticeView } from './practice-view';
import type { NoteFacts, PracticeView, PracticeViewHost } from './practice-view-host';
import { retryDays } from './retry';

const FRESH: PracticeStatus = { loadedAt: PRACTICE_FIXTURE_NOW.getTime() - 180_000, stale: false, error: null };
const EMPTY: PracticeLog = {
  ...PRACTICE_LOG_FIXTURE,
  days: [],
  firstDraw: 0,
  open: [],
  openRecent: 0,
  next: null,
  strip: [],
  weekDividers: false,
  lastActiveDay: null,
  notes: { total: 0, notReviewed: 0 },
  anySaved: false,
};

const emitPageEvent = vi.fn<PracticeViewHost['emitPageEvent']>(() => true);
const storeChoice = vi.fn<PracticeViewHost['storeChoice']>(() => Promise.resolve());
const storeUi = vi.fn<PracticeViewHost['storeUi']>(() => Promise.resolve());
const showContests = vi.fn<(ids: readonly number[]) => void>();
const load = vi.fn<PracticeViewHost['load']>();
const count = vi.fn<PracticeViewHost['count']>();
const leave = vi.fn();
let view: PracticeView | null = null;
let changeNotes: (notes: NoteFacts) => void = () => undefined;
let changeSettings: (settings: Settings) => void = () => undefined;

interface OpenOptions extends Partial<PracticeViewHost> {
  readonly log?: PracticeLog | null;
  readonly on?: Partial<Settings>;
}

function open({ log = PRACTICE_LOG_FIXTURE, on = {}, ...host }: OpenOptions = {}): void {
  view = openPracticeView({
    handle: 'someone',
    settings: { ...DEFAULT_SETTINGS, ratingDisplay: 'shown', hideTags: false, ...on },
    snapshot: log && { value: log, at: FRESH.loadedAt ?? 0, stale: false },
    ui: { filter: 'all' },
    choices: {},
    isReturn: false,
    load,
    storeUi,
    storeChoice,
    onChoicesChanged: () => () => undefined,
    onNotesChanged: (listener) => {
      changeNotes = listener;
      return () => undefined;
    },
    onSettingsChanged: (listener) => {
      changeSettings = listener;
      return () => undefined;
    },
    emitPageEvent,
    count,
    openKeys: () => ['x', 'y'],
    leave,
    ...host,
  });
}

/** What the loader reports, after the first frame. */
async function publish(log: PracticeLog, status: PracticeStatus = FRESH): Promise<void> {
  await vi.waitFor(() => {
    expect(load).toHaveBeenCalled();
  });
  const options: PracticeLoadOptions = load.mock.lastCall![1];
  options.onChange(log, status);
}

const root = (): HTMLElement => document.querySelector<HTMLElement>('.oc-practice')!;
const $ = (selector: string): HTMLElement | null => root().querySelector<HTMLElement>(selector);
const $$ = (selector: string): HTMLElement[] => [...root().querySelectorAll<HTMLElement>(selector)];
const isShown = (selector: string): boolean => $(selector)?.closest('[hidden]') === null;
const texts = (selector: string): string[] => $$(selector).map((node) => node.textContent);
const segment = (name: string): HTMLElement =>
  $$('.oc-segmented button').find((button) => button.textContent.startsWith(name))!;
const rowOf = (key: string): HTMLElement =>
  $$('.oc-practice__list .oc-practice__row[data-row="problem"]').find(
    (row) => row.querySelector('.oc-practice__key')?.textContent === key,
  )!;
const mark = (label: string): HTMLElement =>
  $$('.oc-mark').find((node) => node.getAttribute('aria-label')?.startsWith(label))!;
const press = (key: string, options: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
};

beforeAll(() => {
  HTMLElement.prototype.showPopover = () => undefined;
  HTMLElement.prototype.hidePopover = () => undefined;
});

beforeEach(() => {
  vi.useFakeTimers({ now: PRACTICE_FIXTURE_NOW, toFake: ['Date', 'setInterval', 'clearInterval'] });
  load.mockReturnValue({ showContests, loaded: Promise.resolve() });
});

afterEach(() => {
  view?.close();
  view = null;
  vi.clearAllMocks();
  vi.useRealTimers();
  sessionStorage.clear();
  document.body.replaceChildren();
});

describe('the log', () => {
  it('draws the contests of a day in one card and the problems solved on their own in a second one', () => {
    open();
    expect(texts('.oc-practice__day h2')).toEqual([
      'Today',
      'Yesterday',
      'Sat 19 Dec',
      'Wed 16 Dec',
      'Fri 11 Dec',
      'Thu 19 Nov',
    ]);
    expect(texts('.oc-practice__day-head .oc-practice__sum')[0]).toBe('6 solved · 2 left open');
    const kinds = [...$('.oc-practice__day')!.querySelectorAll('.oc-practice__card')].map((card) =>
      [...card.children].map((row) => (row as HTMLElement).dataset.row),
    );
    expect(kinds.map((rows) => [...new Set(rows.map((row) => row === 'problem'))])).toEqual([[false], [true]]);
    expect($('.oc-practice__end')?.firstElementChild?.textContent).toBe('3/6');
  });

  it('counts what was solved in the contest and apart from it what was solved later', async () => {
    open();
    const fresh = structuredClone(PRACTICE_LOG_FIXTURE);
    const run = fresh.days[0]!.items[0] as ContestItem;
    const inRun = run.marks.filter((item) => item.state === 'in').length;
    const marks = run.marks.map((item) => (item.index === 'D' ? { ...item, state: 'later' as const } : item));
    const later = marks.filter((item) => item.state === 'later').length;
    Object.assign(run, { marks, solvedNow: inRun + later });
    await publish(fresh);
    const cell = $('[data-row="run"] .oc-practice__end')!;
    expect([...cell.children].map((part) => part.textContent)).toEqual([`${String(inRun)}/6`, `+${String(later)}`]);
    expect(cell.dataset.tip).toBe(`${String(inRun)} in contest, ${String(later)} later`);
  });

  it('names every mark in words and links it to its problem', () => {
    open();
    expect(mark('D.')).toMatchObject({ dataset: { state: 'failed' } });
    expect(mark('D.').getAttribute('aria-label')).toBe('D. Made-up problem D: tried, not solved, 2 tries, rating 1700');
    expect(mark('E. Made-up problem E: solved later, 22 Dec')).toBeDefined();
    expect(mark('D. Made-up problem D: solved before this run, 3 Dec')).toBeDefined();
    expect(mark('D.').getAttribute('href')).toBe('/contest/2190/problem/D');
    expect($('.oc-mark[href^="/gym/106012/"]')).not.toBeNull();
  });

  it('dims nothing', () => {
    open();
    expect($$('[style*="opacity"], [class*="dim"], [class*="faded"]')).toEqual([]);
  });

  it('keeps an upsolve row to the problems of that day, with nothing in the right column', () => {
    open();
    const row = $('[data-row="upsolve"]')!;
    expect([...row.querySelectorAll('.oc-mark')].map((node) => node.textContent)).toEqual(['E', 'F']);
    expect(row.querySelector('.oc-practice__end')).toBeNull();
    expect(row.querySelector('.oc-practice__when')?.textContent).toBe('contest was Fri 11 Dec');
  });

  it('writes the facts of a problem in words', () => {
    open();
    const facts = (key: string): string[] =>
      [...rowOf(key).querySelectorAll('.oc-practice__facts > span:not(.oc-practice__saved)')].map((f) => f.textContent);
    expect(facts('2161C')).toEqual(['first try', '18 min']);
    expect(facts('2157D')).toEqual(['3 tries', '41 min']);
    expect(facts('2152E')).toEqual(['no submission', '35 min']);
    expect(facts('2140D')).toEqual(['4 tries', '1 h 12 min']);
  });

  it('draws a problem that was only looked at as a quiet row, without a word of being left open', () => {
    const [today, ...earlier] = PRACTICE_LOG_FIXTURE.days;
    const known = PRACTICE_LOG_FIXTURE.days.flatMap((day) => day.items).find((item) => item.type === 'problem')!;
    const looked: ProblemItem = {
      ...known,
      ...{ id: '2100B:x', key: '2100B', contestId: 2100, index: 'B', state: 'looked', triesThatDay: 0 },
      ...{ firstTry: false, solvedDaysLater: 0, timeMs: 540_000, hasNote: false },
    };
    open({ log: { ...PRACTICE_LOG_FIXTURE, days: [{ ...today!, items: [looked], open: 0 }, ...earlier] } });
    const row = rowOf('2100B');
    expect([...row.querySelectorAll('.oc-practice__facts > span')].map((f) => f.textContent)).toEqual([
      'looked at',
      '9 min',
    ]);
    expect(row.querySelector('.oc-practice__glyph')?.getAttribute('data-state')).toBe('looked');
    expect($('.oc-practice__day-head')?.textContent).not.toContain('left open');
  });

  it('explains the dot of a note in the legend only while a mark has a note', () => {
    open();
    const items = (): string[] => texts('.oc-practice__tools .oc-mark-legend__item');
    const four = ['Solved in contest', 'Solved later', 'Tried, not solved', 'Not tried'];
    const [first] = $$('.oc-mark[data-note]');
    expect(items()).toEqual(first ? [...four, 'Note'] : four);
    const flip = (hasNote: boolean) => ({
      ...PRACTICE_LOG_FIXTURE,
      days: PRACTICE_LOG_FIXTURE.days.map((day) => ({
        ...day,
        items: day.items.map((item) =>
          item.type === 'contest' ? { ...item, marks: item.marks.map((one) => ({ ...one, hasNote })) } : item,
        ),
      })),
    });
    view?.close();
    open({ log: flip(true) });
    expect(items()).toEqual([...four, 'Note']);
    view?.close();
    open({ log: flip(false) });
    expect(items()).toEqual(four);
  });

  it('draws a gap line for 14 idle days or more, without a word or a count', () => {
    open();
    expect(texts('[data-gap]')).toEqual(['20 Nov to 10 Dec']);
    expect($('.oc-practice__list')?.firstElementChild?.className).toContain('oc-practice__day');
  });

  it('counts the time left of a running contest down without a new row', () => {
    const now = PRACTICE_FIXTURE_NOW.getTime() / 1000;
    const [today, ...earlier] = PRACTICE_LOG_FIXTURE.days;
    const [run, ...rest] = today!.items;
    const running = { ...run!, phase: 'running' as const, startAt: now - 1800, durationSeconds: 7200 } as typeof run;
    open({ log: { ...PRACTICE_LOG_FIXTURE, days: [{ ...today!, items: [running!, ...rest] }, ...earlier] } });
    const row = $('[data-row="run"]');
    expect(row?.querySelector('.oc-practice__meta')?.textContent).toBe('Running · 1 h 30 min left · Official');
    vi.advanceTimersByTime(60_000);
    expect($('[data-row="run"]')).toBe(row);
    expect(row?.querySelector('.oc-practice__meta')?.textContent).toContain('1 h 29 min left');
    // The round wins the Continue line, which keeps the time as the row does and has nothing to skip.
    expect($('.oc-practice__next')?.textContent).toBe('Round 1142 (Div. 2) is running, 1 h 29 min leftOpen contest');
    expect($('.oc-practice__next a')?.getAttribute('href')).toBe('/contest/2190');
  });
});

describe('ratings', () => {
  const RATING = /\b(800|1100|1200|1300|1400|1700|1800|1900|2000|2100|2300|2600)\b/;

  it('shows the number in the shown mode', () => {
    open({ on: { ratingDisplay: 'shown' } });
    expect(rowOf('2157D').querySelector('.oc-practice__end')?.textContent).toBe('1800');
    expect($('.oc-practice__aside .oc-practice__end')?.textContent).toBe('1700');
  });

  it('shows only the level in the colour mode, also in the words of a mark', () => {
    open({ on: { ratingDisplay: 'color', revealAfterSolve: false } });
    expect(rowOf('2157D').querySelector('.oc-rating-level')).not.toBeNull();
    expect(root().innerHTML).not.toMatch(RATING);
    expect(mark('D.').getAttribute('aria-label')).toMatch(/level$/);
  });

  it('gives nothing away in the hidden mode: no number, no colour, no level, the same order', () => {
    open({ on: { ratingDisplay: 'hidden', revealAfterSolve: false, hideTags: true } });
    expect(root().innerHTML).not.toMatch(RATING);
    expect($$('.oc-practice__rating, .oc-rating-level')).toEqual([]);
    expect(root().innerHTML).not.toMatch(/--rank-|level/);
    for (const cell of $$('[data-row="problem"] .oc-practice__end')) expect(cell.textContent).toBe('');
    segment('Left open').click();
    expect(root().innerHTML).not.toMatch(RATING);
    expect($('.oc-practice__end-rating, [data-ratings]')).toBeNull();
    segment('All').click();
    const order = texts('.oc-practice__key');
    const flat = (item: ProblemItem): ProblemItem => ({ ...item, rating: 0 });
    view?.close();
    open({
      log: {
        ...PRACTICE_LOG_FIXTURE,
        days: PRACTICE_LOG_FIXTURE.days.map((day) => ({
          ...day,
          items: day.items.map((item) => (item.type === 'problem' ? flat(item) : item)),
        })),
        open: PRACTICE_LOG_FIXTURE.open.map((item) => ({ ...item, rating: 0 })),
      },
    });
    expect(texts('.oc-practice__key')).toEqual(order);
  });

  it('shows the rating of a solved problem when the reveal setting is on', () => {
    open({ on: { ratingDisplay: 'hidden', revealAfterSolve: true } });
    expect(rowOf('2161C').querySelector('.oc-practice__end')?.textContent).toBe('1400');
    expect(rowOf('2157D').querySelector('.oc-practice__end')?.childNodes).toHaveLength(0);
  });

  it('draws the rows again when the mode changes', () => {
    open();
    changeSettings({ ...DEFAULT_SETTINGS, ratingDisplay: 'hidden', revealAfterSolve: false });
    expect($$('.oc-practice__rating')).toEqual([]);
  });

  it('names no tag, since a tag is a hint to a problem left open', () => {
    open({ on: { hideTags: false } });
    expect(root().textContent).not.toContain('constructive algorithms');
  });
});

describe('the head and the Continue line', () => {
  it('says what this week holds', () => {
    open();
    expect($('.oc-practice__sentence')?.textContent).toMatch(/^This week: \d+ solved, \d+ contests?$/);
  });

  it('names the last practice when the stored log is from an earlier week', () => {
    vi.setSystemTime(new Date(2027, 0, 12, 10));
    open();
    expect($('.oc-practice__sentence')?.textContent).toBe('Last practice: Tue 22 Dec 2026');
    expect(texts('.oc-practice__day h2')[0]).toBe('Tue 22 Dec 2026');
  });

  it('names on Close the keys that open the view, and none while they do nothing', () => {
    let keys = ['x', 'y'];
    open({ openKeys: () => keys });
    const close = $('.oc-practice__window-close button')!;
    expect(close.dataset.tip).toBe('Close. Press x then y to open My practice again');
    keys = [];
    close.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(close.dataset.tip).toBe('Close');
  });

  it('keeps the line under the title when there is nothing to say, so the title stays where it is', () => {
    open({ log: { ...PRACTICE_LOG_FIXTURE, days: [], open: [], next: null, lastActiveDay: null } });
    vi.setSystemTime(new Date(2027, 0, 12, 10));
    view?.close();
    open({ log: { ...PRACTICE_LOG_FIXTURE, days: [], open: [], next: null, lastActiveDay: null } });
    expect($('.oc-practice__sentence')?.textContent).toBe('');
    expect(isShown('.oc-practice__sentence')).toBe(true);
  });

  it('leaves the strip out below 8 active days', () => {
    open();
    expect($$('.oc-practice__strip > [data-day]')).toHaveLength(28);
    view?.close();
    const strip = PRACTICE_LOG_FIXTURE.strip.map((day, i) => ({ ...day, active: i > 20 }));
    open({ log: { ...PRACTICE_LOG_FIXTURE, strip } });
    expect($('.oc-practice__strip')).toBeNull();
  });

  it('makes the active days of the strip one tab stop with arrow keys, and says which had a contest', () => {
    open();
    const days = $$('.oc-practice__strip button');
    expect(days.filter((day) => day.tabIndex === 0)).toEqual(days.slice(-1));
    days.at(-1)?.focus();
    press('ArrowLeft');
    expect(document.activeElement).toBe(days.at(-2));
    expect(days.map((day) => day.dataset.tip)).toContain('Sat 19 Dec, with a contest');
  });

  it('continues a tried problem and opens one that was never tried', () => {
    const next = { key: '2190E', name: 'E', tries: 0, timeMs: null, lastAt: 0, tried: false };
    const stored = { ...PRACTICE_LOG_FIXTURE, complete: false };
    open({ log: { ...stored, next: { ...next, contestName: 'Codeforces Round 1142 (Div. 2)' } } });
    expect($('.oc-practice__next')?.textContent).toBe(
      'Round 1142 (Div. 2): E is your first unsolved problemSkipOpen 2190E',
    );
    expect($('.oc-practice__next a')?.getAttribute('href')).toBe('/contest/2190/problem/E');
    view?.close();
    const lastAt = new Date(2026, 10, 30, 18).getTime() / 1000;
    const left = {
      key: '2098F',
      name: 'Glass Marbles',
      contestName: null,
      tried: true,
      tries: 2,
      timeMs: 2_040_000,
      lastAt,
    };
    open({ log: { ...stored, next: left } });
    expect($('.oc-practice__next')?.textContent).toBe(
      'You left 2098F Glass Marbles open on 30 Nov, after 2 tries and 34 minutesSkipContinue 2098F',
    );
  });

  it('has no Continue line without a problem to continue, nor in the Left open filter', () => {
    open({ log: { ...PRACTICE_LOG_FIXTURE, days: [], open: [], next: null } });
    expect(isShown('.oc-practice__next')).toBe(false);
    view?.close();
    open();
    expect(isShown('.oc-practice__next')).toBe(true);
    segment('Left open').click();
    expect(isShown('.oc-practice__next')).toBe(false);
  });

  it('skips to another problem and stores that, for the person only', () => {
    open();
    const first = $('.oc-practice__next')?.textContent;
    const skip = (): HTMLElement => $('.oc-practice__next button')!;
    clickFromPageScript(skip());
    expect(storeChoice).not.toHaveBeenCalled();
    skip().click();
    expect($('.oc-practice__next')?.textContent).not.toBe(first);
    expect(storeChoice.mock.calls).toEqual([['2190D', { at: PRACTICE_FIXTURE_NOW.getTime() }]]);
    expect(count.mock.calls).toEqual([['practice.skip']]);
  });

  it('names a problem planned for today before any other', () => {
    open({ choices: { '2098F': { at: 1, retryOn: '2026-12-22' } } });
    expect($('.oc-practice__next')?.textContent).toMatch(/^You planned 2098F .* for today/);
  });
});

describe('filters', () => {
  it('keeps only contests or only lone problems, with sums of what shows', () => {
    open();
    segment('Contests').click();
    expect($$('[data-row="problem"]')).toEqual([]);
    expect(texts('.oc-practice__day-head .oc-practice__sum')[0]).toBe('5 solved · 1 left open');
    expect($('.oc-practice__all-contests')?.getAttribute('href')).toBe('/contests');
    segment('Problems').click();
    expect($$('[data-row="run"], [data-row="upsolve"]')).toEqual([]);
    expect(texts('.oc-practice__day-head .oc-practice__sum')[0]).toBe('1 solved · 1 left open');
  });

  it('stores the first three filters and never Left open', () => {
    open();
    segment('Contests').click();
    segment('Left open').click();
    expect(storeUi.mock.calls).toEqual([[{ filter: 'contests' }]]);
  });

  it('ignores a filter button that a page script presses', () => {
    open();
    clickFromPageScript(segment('Contests'));
    expect(storeUi).not.toHaveBeenCalled();
    expect(segment('All').getAttribute('aria-pressed')).toBe('true');
  });

  it('lists every open problem newest first, with a divider at 30 days', () => {
    open();
    segment('Left open').click();
    expect(texts('.oc-practice__list .oc-practice__key').slice(0, 3)).toEqual(['2190D', '2157D', '2168E']);
    expect(texts('.oc-practice__divider:not([hidden])')).toEqual(['Older than 30 days']);
    expect(rowOf('2190D').querySelector('.oc-practice__facts')?.textContent).toContain('Round 1142 (Div. 2)');
  });

  it('counts a use of a filter and nothing about it', () => {
    open();
    segment('Problems').click();
    expect(count.mock.calls).toEqual([['practice.filter']]);
  });
});

describe('retry on a day', () => {
  /** Opens the menu of a row as the popover does, and returns its rows. */
  const menuOf = (key: string): HTMLElement[] => {
    const menu = rowOf(key).querySelector<HTMLElement>('.oc-practice__retry-menu')!;
    menu.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState: 'open' }));
    return [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  };

  it('offers tomorrow, Saturday and a week, stores the day and names it on the row', () => {
    open();
    segment('Left open').click();
    const rows = menuOf('2157D');
    expect(rows.map((row) => row.textContent)).toEqual([
      'TomorrowWed 23 Dec',
      'SaturdaySat 26 Dec',
      'In a weekTue 29 Dec',
    ]);
    rows[1]?.click();
    expect(storeChoice.mock.calls).toEqual([['2157D', { at: PRACTICE_FIXTURE_NOW.getTime(), retryOn: '2026-12-26' }]]);
    expect(rowOf('2157D').textContent).toContain('Retry on Sat 26 Dec');
    menuOf('2157D').at(-1)?.click();
    expect(storeChoice.mock.lastCall).toEqual(['2157D', null]);
    expect(rowOf('2157D').textContent).not.toContain('Retry on');
  });

  it('stores nothing for a page script', () => {
    open();
    segment('Left open').click();
    clickFromPageScript(menuOf('2157D')[0]);
    expect(storeChoice).not.toHaveBeenCalled();
  });

  it('offers a Saturday that is tomorrow or a week away once', () => {
    expect(retryDays('2026-12-25').map(([label]) => label)).toEqual(['Tomorrow', 'In a week']);
    expect(retryDays('2026-12-26').map(([label]) => label)).toEqual(['Tomorrow', 'In a week']);
  });
});

describe('the parts the user chose', () => {
  it('leaves out the strip, the column, or tries and time', () => {
    open({ on: { practiceStrip: false } });
    expect($('.oc-practice__strip')).toBeNull();
    changeSettings({ ...DEFAULT_SETTINGS, practiceLeftOpen: false });
    expect(isShown('.oc-practice__aside')).toBe(false);
    expect($('.oc-practice__strip')).not.toBeNull();
    changeSettings({ ...DEFAULT_SETTINGS, practiceFacts: false });
    expect(isShown('.oc-practice__aside')).toBe(true);
    expect(texts('.oc-practice__facts, .oc-practice__open-facts').join(' ')).not.toMatch(/tries|\d min/);
  });
});

describe('the aside', () => {
  it('shows at most 5 open problems and sets the fourth filter from "Show all"', () => {
    open();
    expect($$('.oc-practice__aside .oc-practice__open')).toHaveLength(5);
    const all = $('.oc-practice__aside-foot button')!;
    expect(all.textContent).toBe('Show all');
    all.click();
    expect(segment('Left open').getAttribute('aria-pressed')).toBe('true');
  });

  it('opens the Notes view from two separate controls', () => {
    open({ log: { ...PRACTICE_LOG_FIXTURE, notes: { total: 14, notReviewed: 5 } } });
    const notes = $('[data-focus="notes"]')!;
    const revise = $('[data-focus="revise"]')!;
    expect(notes.contains(revise)).toBe(false);
    expect(notes.textContent).toBe('Notes14');
    notes.click();
    revise.click();
    expect(emitPageEvent.mock.calls).toEqual([
      ['oc-open-notes', null],
      ['oc-open-notes', { mode: 'revise' }],
    ]);
  });

  it('opens no note for a page script', () => {
    open({ log: { ...PRACTICE_LOG_FIXTURE, notes: { total: 14, notReviewed: 5 } } });
    clickFromPageScript($('[data-focus="notes"]'));
    clickFromPageScript($('[data-focus="revise"]'));
    clickFromPageScript($('.oc-practice__note'));
    expect(emitPageEvent).not.toHaveBeenCalled();
  });

  it('draws no way to a note while a remote flag keeps the view of all notes off', () => {
    open();
    expect($$('.oc-practice__note, [data-note]').length).toBeGreaterThan(0);
    view?.close();
    vi.stubEnv('OC_FLAGS_ADDRESS', 'https://flags.example/flags.json');
    localStorage.setItem('oc-flags', 'feature:notes-view');
    open();
    expect($$('.oc-practice__note, [data-note]')).toHaveLength(0);
    expect(texts('.oc-practice__tools .oc-mark-legend__item')).not.toContain('Note');
    localStorage.removeItem('oc-flags');
    vi.unstubAllEnvs();
  });

  it('draws each block only with content, and no aside when all are empty', () => {
    const bare = { ...PRACTICE_LOG_FIXTURE, open: [], openRecent: 0, notes: { total: 0, notReviewed: 0 } };
    open({ log: { ...bare, anySaved: true } });
    expect(texts('.oc-practice__aside b')).toEqual(['Saved']);
    expect($('.oc-practice__link-row')?.getAttribute('href')).toBe('/favourite/problems');
    view?.close();
    // Favourites live on Codeforces, so a signed in person always has the way to them.
    open({ log: { ...bare, anySaved: false } });
    expect(texts('.oc-practice__aside b')).toEqual(['Saved']);
    view?.close();
    open({ log: { ...bare, anySaved: false }, handle: '' });
    expect(isShown('.oc-practice__aside')).toBe(false);
    expect($('.oc-practice__columns')?.hasAttribute('data-single')).toBe(true);
  });

  it('lists only the last 30 days, as its count does, and leads to the older ones', () => {
    const { open: items } = PRACTICE_LOG_FIXTURE;
    const old = items.map((item) => ({ ...item, lastAt: item.lastAt - 90 * 86_400 }));
    open({ log: { ...PRACTICE_LOG_FIXTURE, open: old, openRecent: 0 } });
    expect($$('.oc-practice__open')).toEqual([]);
    $('[data-focus="older"]')?.click();
    expect(segment('Left open').getAttribute('aria-pressed')).toBe('true');
    expect($$('.oc-practice__list [data-row="problem"]')).toHaveLength(items.length);
  });

  it('follows notes written while it is open', () => {
    open();
    expect($('[data-note="2161C"]')).toBeNull();
    changeNotes({ keys: new Set(['2161C']), notReviewed: 1 });
    expect(rowOf('2161C').dataset.note).toBe('2161C');
    expect(rowOf('2157D').dataset.note).toBeUndefined();
    expect($('[data-focus="notes"]')?.textContent).toBe('Notes1');
  });
});

describe('fresh data', () => {
  it('touches no row that did not change', async () => {
    open();
    const rows = $$('.oc-practice__row');
    await publish(structuredClone(PRACTICE_LOG_FIXTURE));
    expect($$('.oc-practice__row')).toEqual(rows);
    expect($$('.oc-practice__row').every((row, i) => row === rows[i])).toBe(true);
    expect($('.is-new')).toBeNull();
  });

  it('keeps the focus on the same problem when its row changes', async () => {
    open();
    mark('D.').focus();
    const fresh = structuredClone(PRACTICE_LOG_FIXTURE);
    Object.assign(fresh.days[0]!.items[0]!, { name: 'Another name' });
    await publish(fresh);
    expect(document.activeElement?.textContent).toBe('D');
    expect(document.activeElement?.closest('.oc-practice__row')?.textContent).toContain('Another name');
  });

  it('loads after the first frame, and again only for the person', async () => {
    open();
    expect(load).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(load).toHaveBeenCalledOnce();
    });
    expect(load.mock.lastCall?.[1].force).toBe(false);
    clickFromPageScript($('[aria-label="Reload from Codeforces"]'));
    expect(load).toHaveBeenCalledOnce();
    $('[aria-label="Reload from Codeforces"]')?.click();
    expect(load.mock.lastCall?.[1].force).toBe(true);
    expect(load.mock.calls[0]?.[1].signal.aborted).toBe(true);
    expect(load.mock.lastCall?.[1].full).toBe(false);
    // The button rests while a reload runs.
    await vi.waitFor(() => {
      expect($('[aria-label="Reload from Codeforces"]')?.matches(':disabled, [aria-disabled="true"]')).toBe(false);
    });
    $('[aria-label="Reload from Codeforces"]')?.dispatchEvent(
      Object.defineProperty(new MouseEvent('click', { shiftKey: true }), 'isTrusted', { value: true }),
    );
    expect(load.mock.lastCall?.[1].full).toBe(true);
  });

  it('stops the loader when it closes', async () => {
    open();
    await publish(PRACTICE_LOG_FIXTURE);
    view?.close();
    expect(load.mock.lastCall?.[1].signal.aborted).toBe(true);
  });
});

describe('states', () => {
  it('shows the shape of the page on a first visit, then the log', async () => {
    open({ log: null });
    expect(isShown('.oc-practice__loading')).toBe(true);
    expect($('[role="status"]')?.textContent).toBe('Loading your submissions from Codeforces. This happens once.');
    await publish(PRACTICE_LOG_FIXTURE);
    expect($('.oc-practice__loading')).toBeNull();
    expect(isShown('.oc-practice__list')).toBe(true);
  });

  it('keeps the row of filters of the first paint when the log arrives', async () => {
    open({ log: null });
    const tools = $('.oc-practice__loading .oc-practice__tools');
    expect(tools?.inert).toBe(true);
    await publish(PRACTICE_LOG_FIXTURE);
    expect($('.oc-practice__log .oc-practice__tools')).toBe(tools);
    expect(document.querySelectorAll('.oc-practice__tools')).toHaveLength(1);
    expect(tools?.inert).toBe(false);
    expect(isShown('.oc-practice__tools')).toBe(true);
  });

  it('says what will show here when there is nothing, without tools or an aside', async () => {
    open({ log: null });
    await publish(EMPTY);
    expect($('.oc-practice__state h2')?.textContent).toBe('Your practice shows here');
    expect(isShown('.oc-practice__tools')).toBe(false);
    expect(isShown('.oc-practice__aside')).toBe(false);
  });

  it('asks a signed out person to sign in and still lists local work', async () => {
    open({ log: null, handle: '' });
    await publish(PRACTICE_LOG_FIXTURE, { ...FRESH, loadedAt: null });
    expect($('.oc-practice__state h2')?.textContent).toBe('Sign in to Codeforces');
    expect($$('.oc-practice__list .oc-practice__row').length).toBeGreaterThan(0);
    expect($('.oc-practice__state .oc-empty__text')?.textContent).toContain('still show below');
    await publish(EMPTY, { ...FRESH, loadedAt: null });
    expect($('.oc-practice__state .oc-empty__text')?.textContent).toBe('My practice reads your own submissions.');
  });

  it('gives the reason when nothing could be read, and tries again', async () => {
    open({ log: null });
    await publish(EMPTY, { loadedAt: null, stale: false, error: 'Codeforces is busy' });
    expect($('.oc-practice__state')?.textContent).toContain('Submissions did not loadCodeforces is busy');
    $('.oc-practice__state button')?.click();
    expect(load.mock.lastCall?.[1].force).toBe(true);
  });

  it('keeps the snapshot and says how old it is when a reload fails', async () => {
    open();
    await publish(EMPTY, { loadedAt: null, stale: false, error: 'Codeforces is busy' });
    expect($$('.oc-practice__day')).toHaveLength(6);
    expect($('.oc-practice__notice span')?.textContent).toMatch(
      /^Codeforces did not answer\. Showing what was loaded 3 min/,
    );
  });

  it('shows the id of a contest until its name is in, also after a refusal, and only the known marks', async () => {
    const [today, ...earlier] = PRACTICE_LOG_FIXTURE.days;
    const [run, ...rest] = today!.items;
    const pending = { ...run!, name: null, listComplete: false } as typeof run;
    open({ log: { ...PRACTICE_LOG_FIXTURE, days: [{ ...today!, items: [pending!, ...rest] }, ...earlier] } });
    const row = $('[data-row="run"]');
    const name = (): string | undefined => $('[data-row="run"] .oc-practice__name')?.textContent;
    expect(name()).toBe('Contest 2190');
    expect(root().querySelector('.oc-skeleton')).toBeNull();
    expect(row?.querySelector('.oc-practice__end')?.textContent).toBe('3');
    // The contest list was refused: every read is over and the name is still missing.
    await publish({ ...PRACTICE_LOG_FIXTURE, days: [{ ...today!, items: [pending!, ...rest] }, ...earlier] });
    expect(name()).toBe('Contest 2190');
    await publish(PRACTICE_LOG_FIXTURE);
    expect(name()).toBe('Codeforces Round 1142 (Div. 2)');
    // It keeps the one line of the id, so the rows under it stay where they are.
    expect($$('[data-late] .oc-practice__name').map((node) => node.textContent)).toContain(name());
    view?.close();
    open();
    expect($('[data-late] .oc-practice__name')).toBeNull();
  });

  it('lays a row out the same before and after its problem list is in', async () => {
    const row = (): HTMLElement => $('[data-row="run"]')!;
    const [today, ...earlier] = PRACTICE_LOG_FIXTURE.days;
    const [run, ...rest] = today!.items as ContestItem[];
    const partial = { ...run!, listComplete: false, marks: run!.marks.slice(0, 2) };
    open({ log: { ...PRACTICE_LOG_FIXTURE, days: [{ ...today!, items: [partial, ...rest] }, ...earlier] } });
    const form = (): unknown[] => [row().dataset.late, row().dataset.width];
    const before = form();
    expect(before).toEqual(['', 'l']);
    await publish(PRACTICE_LOG_FIXTURE);
    expect(row().querySelectorAll('.oc-mark')).toHaveLength(run!.marks.length);
    expect(form()).toEqual(before);
  });
});

describe('more days', () => {
  const many = (days: number): PracticeLog => {
    const [item] = PRACTICE_LOG_FIXTURE.days[3]!.items;
    return {
      ...PRACTICE_LOG_FIXTURE,
      weekDividers: true,
      firstDraw: 14,
      days: Array.from({ length: days }, (_, i) => {
        const date = new Date(2026, 11, 22 - i);
        const day = `${String(date.getFullYear())}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        return { day, items: [{ ...item!, id: `row:${day}` } as ProblemItem], solved: 1, open: 0 };
      }),
    };
  };

  it('adds whole days in steps of 14 and then has no button', () => {
    open({ log: many(30) });
    expect($$('.oc-practice__day')).toHaveLength(14);
    $('.oc-practice__more')?.click();
    expect($$('.oc-practice__day')).toHaveLength(28);
    $('.oc-practice__more')?.click();
    expect($$('.oc-practice__day')).toHaveLength(30);
    expect(isShown('.oc-practice__more')).toBe(false);
    expect(texts('.oc-practice__log-end:not([hidden])')).toEqual(['First day in your log']);
  });

  it('puts a divider with a sum before every week but this one', () => {
    open({ log: many(30) });
    expect(texts('.oc-practice__divider:not([hidden])')).toEqual(['Week of 14 Dec7 solved', 'Week of 7 Dec7 solved']);
  });

  it('loads the days up to one that the strip names', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const log = many(30);
    open({ log: { ...log, strip: log.days.slice(0, 28).map(({ day }) => ({ day, active: true, run: false })) } });
    $('.oc-practice__strip [data-day="2026-12-01"]')?.click();
    expect($$('.oc-practice__day')).toHaveLength(22);
    expect(scroll).toHaveBeenCalledOnce();
  });
});

describe('the page under it', () => {
  it('is inert while open in Classic, header included, and as before after', () => {
    document.body.innerHTML = '<div id="header"></div><div id="body"></div><div id="kept" inert></div>';
    open();
    expect([...document.body.children].filter((child) => !child.hasAttribute('inert'))).toEqual([
      root(),
      ...document.querySelectorAll('body > [popover]'),
    ]);
    expect(isShown('.oc-practice__window-bar')).toBe(true);
    expect($('.oc-practice__window-bar h1')?.textContent).toBe('My practice');
    expect($$('.oc-practice__window-close')).toHaveLength(1);
    expect(document.documentElement.dataset.ocView).toBe('practice');
    view?.close();
    expect([...document.querySelectorAll('[inert]')].map((node) => node.id)).toEqual(['kept']);
    expect(document.documentElement.className).toBe('');
    expect(document.documentElement.dataset.ocView).toBeUndefined();
  });

  it('moves the focus to the title and gives it back', () => {
    document.body.innerHTML = '<button id="opener"></button>';
    document.querySelector<HTMLElement>('#opener')?.focus();
    open();
    expect(document.activeElement?.tagName).toBe('H1');
    view?.close();
    expect(document.activeElement?.id).toBe('opener');
  });
});

describe('keys', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = () => undefined;
  });

  it('moves over the rows across days', () => {
    open();
    const names = $$('.oc-practice__list [data-focus="name"]');
    for (let i = 0; i < 6; i++) press('j');
    expect(document.activeElement).toBe(names[5]);
    press('k');
    expect(document.activeElement).toBe(names[4]);
  });

  it('moves between unsolved problems, marks included', () => {
    open();
    press('u');
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^D\. .*tried, not solved/);
    press('u');
    expect(document.activeElement?.closest('.oc-practice__row')).toBe(rowOf('2157D'));
    press('U', { shiftKey: true });
    expect(document.activeElement?.textContent).toBe('D');
  });

  it('moves between the marks of a row, one of which is a tab stop', () => {
    open();
    press('j');
    press('ArrowRight');
    press('ArrowRight');
    expect(document.activeElement?.textContent).toBe('B');
    const marks = [...document.activeElement!.parentElement!.children] as HTMLElement[];
    expect(marks.map((node) => node.tabIndex)).toEqual([-1, 0, -1, -1, -1, -1]);
    press('ArrowLeft');
    press('ArrowLeft');
    expect(document.activeElement?.className).toContain('oc-practice__name');
  });

  it('sets the filter with 1 to 4, opens a note with n, reloads with r and closes with Escape', () => {
    open();
    press('4');
    expect(segment('Left open').getAttribute('aria-pressed')).toBe('true');
    press('1');
    rowOf('2157D').querySelector<HTMLElement>('a')?.focus();
    press('n');
    expect(emitPageEvent).toHaveBeenLastCalledWith('oc-open-notes', { key: '2157D' });
    press('r');
    expect(load.mock.lastCall?.[1].force).toBe(true);
    press('Escape');
    expect(leave).toHaveBeenCalledOnce();
  });

  it('keeps the keys of the page under it from that page, and leaves the second key of a g shortcut alone', () => {
    const page = vi.fn();
    document.addEventListener('keydown', page);
    open();
    for (const key of [']', '[', 's', 'z', ' ']) expect(press(key).defaultPrevented).toBe(false);
    expect(page).not.toHaveBeenCalled();
    press('g');
    press('s');
    expect(page).toHaveBeenCalledTimes(2);
    document.removeEventListener('keydown', page);
  });

  it('keeps only the arrows and Escape while the single-key shortcuts are off', async () => {
    await saveSettings({ singleKeyShortcuts: false });
    open();
    await vi.waitFor(() => {
      expect(document.documentElement.dataset.ocSingleKeys).toBe('off');
    });
    const start = document.activeElement;
    for (const key of ['j', 'k', 'u', 'r', 'n', '4']) expect(press(key).defaultPrevented, key).toBe(false);
    expect(document.activeElement).toBe(start);
    expect(segment('Left open').getAttribute('aria-pressed')).toBe('false');
    press('ArrowDown');
    expect(document.activeElement?.matches('[data-focus="name"]')).toBe(true);
    press('Escape');
    expect(leave).toHaveBeenCalledOnce();
    await saveSettings({ singleKeyShortcuts: true });
    await vi.waitFor(() => {
      expect(document.documentElement.dataset.ocSingleKeys).toBeUndefined();
    });
  });

  it('does nothing while a menu or a sheet is open', () => {
    open();
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    dialog.checkVisibility = () => true;
    document.body.append(dialog);
    press('Escape');
    expect(leave).not.toHaveBeenCalled();
  });
});

describe('problem IDs as letter tiles', () => {
  const page = document.documentElement;
  const [today, ...earlier] = PRACTICE_LOG_FIXTURE.days;
  const known = PRACTICE_LOG_FIXTURE.days.flatMap((day) => day.items).find((item) => item.type === 'problem')!;
  const item = (key: string, state: ProblemItem['state']): ProblemItem => ({
    ...known,
    ...{ id: `${key}:x`, key, contestId: Number.parseInt(key), index: key.replace(/^\d+/, ''), state },
  });
  const withItems = (...items: ProblemItem[]): PracticeLog => ({
    ...PRACTICE_LOG_FIXTURE,
    days: [{ ...today!, items }, ...earlier],
  });
  const states = withItems(item('4A', 'solved'), item('5B', 'open'), item('6C1', 'none'), item('7D', 'looked'));
  const formOf = (key: string): (string | undefined | null)[] => {
    const row = rowOf(key);
    const tile = row.querySelector<HTMLElement>('.oc-problem-tile');
    return [
      tile?.textContent,
      tile?.dataset.state,
      row.querySelector('.oc-practice__key')?.getAttribute('aria-label'),
      row.querySelector('.oc-practice__looked')?.getAttribute('aria-label'),
    ];
  };

  beforeEach(() => {
    page.dataset.ocProblemId = 'tile';
  });

  afterEach(() => {
    delete page.dataset.ocProblemId;
  });

  it('give each state a form of its own, with its words', () => {
    open({ log: states });
    const forms = ['4A', '5B', '6C1', '7D'].map(formOf);
    expect(forms).toEqual([
      ['A', 'solved', '4A, solved', undefined],
      ['B', 'tried', '5B, tried, not solved', undefined],
      ['C1', 'unsent', '6C1, no submission yet', undefined],
      ['D', 'untried', '7D', 'Looked at'],
    ]);
    expect(new Set(forms.map((form) => form[1])).size).toBe(4);
    expect($$('.oc-practice__list .oc-practice__glyph')).toHaveLength(0);
  });

  it('keep a card plain that holds an ID without a letter, and draw the others', () => {
    open({ log: withItems(item('4A', 'solved'), item('100', 'open')) });
    expect(formOf('4A')[0]).toBeUndefined();
    expect(rowOf('4A').querySelector('.oc-practice__glyph')?.getAttribute('data-state')).toBe('solved');
    expect($$('.oc-practice__list .oc-problem-tile').length).toBeGreaterThan(0);
  });

  it('follow a change of the setting on the open view', async () => {
    open({ log: states });
    delete page.dataset.ocProblemId;
    await vi.waitFor(() => {
      expect($$('.oc-problem-tile')).toHaveLength(0);
    });
    expect($$('.oc-practice__list .oc-practice__glyph').length).toBeGreaterThan(3);
    page.dataset.ocProblemId = 'tile';
    await vi.waitFor(() => {
      expect(formOf('5B')[1]).toBe('tried');
    });
  });
});
