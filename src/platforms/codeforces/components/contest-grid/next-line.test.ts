import type { ContestFacts } from '@/platforms/codeforces/components/contest-card/contest-facts';
import { parseContestName } from '@/platforms/codeforces/contest-name';
import { rememberOwnRating } from '@/platforms/codeforces/own-rating';

import { followNextLine } from './next-line';

vi.mock('@/platforms/codeforces/session', () => ({ currentHandle: () => 'me' }));

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 23, 9);

const contest = (change: Partial<ContestFacts> = {}): ContestFacts => ({
  id: 5,
  name: parseContestName('Codeforces Round 1142 (Div. 2)'),
  phase: 'open',
  registered: false,
  day: 'Wed, Dec 23',
  clock: '17:35',
  length: '2h',
  people: '',
  peopleHref: null,
  writers: [],
  registerHref: '/contestRegistration/5',
  ownAction: [],
  startsAt: NOW + 5 * HOUR,
  endsAt: NOW + 7 * HOUR,
  opensAt: null,
  closesAt: null,
  stateWords: '',
  stateEndsAt: null,
  standings: null,
  virtualHref: null,
  extraRegistration: null,
  ...change,
});

let stop: () => void = () => undefined;
function draw(upcoming: readonly ContestFacts[], layout = 'table'): Element | null {
  document.documentElement.dataset.ocContestsLayout = layout;
  document.body.innerHTML = '<div id="list"></div>';
  stop = followNextLine(document.querySelector('#list')!, upcoming);
  return document.querySelector('.oc-contest-next');
}
const words = (line: Element | null, part: string): string | undefined =>
  line?.querySelector(`.oc-contest-next__${part}`)?.textContent;

describe('the line of the next contest', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    delete document.documentElement.dataset.ocContestsLayout;
  });

  it.each(['grid', 'table'])('names the contest over the list in %s', (layout) => {
    const line = draw([contest()], layout);
    expect(line?.nextElementSibling?.id).toBe('list');
    expect(words(line, 'name')).toBe('Codeforces Round 1142 Div. 2');
    expect(words(line, 'total')).toBe('1 upcoming');
  });

  it.each([
    ['lineup', 'lineup'],
    ['board', 'board'],
    ['a look without a layout', ''],
  ])('is not there in %s', (_, layout) => {
    expect(draw([contest()], layout)).toBeNull();
  });

  it('has one primary button while registration is open', () => {
    const line = draw([contest()]);
    expect(words(line, 'time')).toMatch(/until start$/);
    const buttons = [...(line?.querySelectorAll('.oc-button--primary') ?? [])];
    expect(buttons.map((each) => [each.textContent, each.getAttribute('href')])).toEqual([
      ['Register', '/contestRegistration/5'],
    ]);
  });

  it('says Registered in words, with no button', () => {
    const line = draw([contest({ phase: 'registered', registered: true })]);
    expect(words(line, 'action')).toBe('Registered');
    expect(line?.querySelector('.oc-button')).toBeNull();
  });

  it('says how long a running contest of the user lasts, with Enter as the button', () => {
    const line = draw([contest({ phase: 'registered', registered: true, startsAt: NOW - HOUR, endsAt: NOW + HOUR })]);
    expect(words(line, 'time')).toMatch(/^Running, .+ left$/);
    expect(line?.querySelector('.oc-button--primary')?.textContent).toBe('Enter');
  });

  const running = contest({ id: 9, phase: 'running', startsAt: NOW - HOUR, endsAt: NOW + HOUR });

  it('does not count a running contest as upcoming', () => {
    expect(words(draw([running, contest()]), 'total')).toBe('1 upcoming');
  });

  it('names a running contest of others when nothing else is ahead, so the box is never empty', () => {
    const line = draw([running]);
    expect(words(line, 'name')).toBe('Codeforces Round 1142 Div. 2');
    expect(words(line, 'total')).toBe('1 running');
  });

  it('opens the list in Grid when there is no contest to name', () => {
    expect(draw([contest({ startsAt: null, endsAt: null })], 'grid')).toBeNull();
    expect(document.documentElement.hasAttribute('data-oc-contest-upcoming-open')).toBe(true);
  });

  it('has no action once registration is closed', () => {
    const line = draw([contest({ phase: 'closed', registerHref: null, ownAction: [new Text('Registration closed')] })]);
    expect(words(line, 'name')).toBeDefined();
    expect(words(line, 'action')).toBeUndefined();
  });

  it('chooses again when the rating becomes known', () => {
    draw([contest({ id: 4, name: parseContestName('Codeforces Round 1142 (Div. 1)') }), contest()]);
    const names = (): (string | null)[] =>
      [...document.querySelectorAll('.oc-contest-next__name')].map((each) => each.textContent);
    expect(names()).toEqual(['Codeforces Round 1142 Div. 1']);
    rememberOwnRating('me', 1300);
    expect(names()).toEqual(['Codeforces Round 1142 Div. 2']);
  });
});
