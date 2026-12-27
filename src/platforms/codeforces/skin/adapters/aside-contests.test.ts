import { rememberContestPlans, rememberRegistrations } from '@/platforms/codeforces/my-contests';
import { rememberOwnRating } from '@/platforms/codeforces/own-rating';

import { asideContests } from './aside-contests';

const NAME = 'Codeforces Round 1142 (Div. 3)';
const REGISTER = '<br><a href="/contestRegistration/2304">Register now</a>';
const EXTRA =
  '<div class="notice">*has extra registration<i class="icon-question-sign clickable-title" title="You can register later."></i></div>';
const HOUR_MS = 3_600_000;

interface Notice {
  readonly words?: string;
  readonly after?: string;
  readonly name?: string;
  readonly time?: string;
  readonly id?: number;
}

const notice = ({ words = 'Before contest', after = '', name = NAME, time = '07:04:31', id = 2304 }: Notice): string =>
  `<div class="row" style="text-align:center;">
    <span class="contest-state-phase">${words}</span><br><a href="/contest/${String(id)}">${name}</a><br><span class="countdown">${time}</span>${after}
  </div>`;

let isSignedIn = true;
function draw(...notices: Notice[]): HTMLElement[] {
  document.body.innerHTML = `<div id="header"><div class="lang-chooser">${isSignedIn ? '<a href="/profile/ada">ada</a>' : ''}</div></div><div id="sidebar"><div class="roundbox sidebox"><div class="caption titled">Pay attention<div class="top-links"></div></div><div style="padding: 0.5em;">${notices.map(notice).join('')}</div></div></div>`;
  for (const phase of document.querySelectorAll<HTMLElement>(asideContests.selector)) asideContests.adapt(phase);
  return [...document.querySelectorAll<HTMLElement>('.row')];
}
function drawOne(one: Notice): HTMLElement {
  const [row] = draw(one);
  if (!row) throw new Error('no row');
  return row;
}

const textOf = (holder: Element | undefined, part: string): string | undefined =>
  holder?.querySelector(`.oc-aside-contest__${part}`)?.textContent;
const primary = (): Element[] => [...document.querySelectorAll('.oc-aside-contest__action > a')];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2031, 0, 8, 12, 0, 0) });
  localStorage.clear();
  isSignedIn = true;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('asideContests', () => {
  it('draws the first contest as the lead and the others as rows of two lines', () => {
    const [lead, later] = draw({ after: REGISTER }, { id: 2305, name: 'Codeforces Round 1143 (Div. 1)' });
    expect(lead?.hasAttribute('data-oc-aside-contest-lead')).toBe(true);
    expect(textOf(lead, 'count')).toBe('7h 4m');
    expect(textOf(lead, 'caption')).toBe('Today, 19:05');
    expect(textOf(lead, 'facts')).toBe('Div. 3');
    expect(later?.hasAttribute('data-oc-aside-contest-lead')).toBe(false);
    expect(textOf(later, 'time')).toBe('Today, 19:05 · in 7h 4m');
    expect(later?.querySelector('.oc-aside-contest__count')).toBeNull();
  });

  it('has one button in the box, and a word in the later rows', () => {
    const [, later] = draw(
      { after: REGISTER },
      { id: 2305, after: '<br><a href="/contestRegistration/2305">Register now</a>' },
    );
    expect(primary().map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Register', '/contestRegistration/2304'],
    ]);
    expect(later?.querySelector('.oc-aside-contest__state > a')?.textContent).toBe('Register');
  });

  it('says that the user is registered', () => {
    draw({});
    rememberRegistrations(new Map([[2304, true]]));
    expect(drawOne({}).querySelector('.oc-contest-registered')?.textContent).toBe('Registered');
    expect(primary()).toHaveLength(0);
  });

  it('leads into a running contest and says when it ends', () => {
    const lead = drawOne({ words: 'Contest is running' });
    expect(textOf(lead, 'live')).toBe('Running, ends 19:05');
    expect(primary().map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Enter', '/contest/2304'],
    ]);
  });

  it('turns the button off while registration is not open, and says when it opens', () => {
    const opensAt = Date.now() + 21 * HOUR_MS;
    rememberContestPlans(
      new Map([
        [2304, { length: '2h', opensAt }],
        [2305, { length: '2h', opensAt }],
      ]),
    );
    const [lead, later] = draw({ time: '3 days' }, { id: 2305, time: '3 days' });
    expect(lead?.querySelector('button')).toBeNull();
    expect(textOf(lead, 'caption')).toBe('Registration opens in 21h');
    expect(textOf(lead, 'facts')).toBe('Div. 3 · 2h');
    expect(textOf(later, 'state')).toBe('Opens in 21h');
  });

  it('says closed in the last five minutes, and nothing when no page told the state', () => {
    expect(textOf(drawOne({ time: '00:04:00' }), 'action')).toBe('Closed');
    expect(textOf(drawOne({}), 'action')).toBe('');
  });

  it('turns to Enter when the time is up', () => {
    const lead = drawOne({ after: REGISTER, time: '00:00:03' });
    vi.advanceTimersByTime(5000);
    expect(textOf(lead, 'count')).toBe('Started');
    expect(primary().map((link) => link.textContent)).toEqual(['Enter']);
  });

  it('tells the phase in another language by the page the name leads to', () => {
    const phaseAt = (href: string): string | null | undefined => {
      document.body.innerHTML = `<div id="sidebar"><div class="roundbox sidebox"><div>${notice({ words: 'Слова' }).replace('/contest/2304', href)}</div></div></div>`;
      for (const phase of document.querySelectorAll<HTMLElement>(asideContests.selector)) asideContests.adapt(phase);
      return document.querySelector('.row')?.getAttribute('data-oc-aside-contest');
    };
    expect(phaseAt('/contest/2304/standings')).toBe('running');
    expect(phaseAt('/contests/2304')).toBe('before');
    expect(phaseAt('/blog/entry/1')).toBe('other');
  });

  it('writes the name as the contest list does and keeps the whole name', () => {
    const row = drawOne({ name: '2030-2031 ICPC, Harbor Cup (Unrated, ICPC Rules)' });
    const link = row.querySelector(':scope > a');
    expect(link?.textContent).toBe('2030-2031 ICPC, Harbor Cup');
    expect(link?.getAttribute('title')).toBe('2030-2031 ICPC, Harbor Cup (Unrated, ICPC Rules)');
    expect(textOf(row, 'facts')).toContain('Unrated');
    expect(drawOne({}).querySelector('.oc-contest-emblem')?.getAttribute('data-emblem')).toBe('div3');
  });

  it("keeps the site's help mark beside the note", () => {
    const note = drawOne({ after: EXTRA }).querySelector('.oc-aside-contest__note');
    expect(note?.textContent).toBe('Extra registration');
    expect(note?.querySelector('i.clickable-title')?.getAttribute('title')).toBe('You can register later.');
  });

  it('leaves only the help mark in a later row, which has no room for the words', () => {
    const note = draw({}, { id: 2305, after: EXTRA })[1]?.querySelector('.oc-aside-contest__note');
    expect(note?.textContent).toBe('');
    expect(note?.querySelector('i.clickable-title')?.getAttribute('title')).toBe('You can register later.');
  });

  it('names the box after the page it leads to', () => {
    draw({});
    const caption = document.querySelector('.caption');
    expect(caption?.firstChild?.textContent).toBe('Contests');
    expect(caption?.querySelector('.top-links > a')?.getAttribute('href')).toBe('/contests');
  });

  it("moves the site's own nodes and puts every one back", () => {
    draw({ after: REGISTER + EXTRA }, { id: 2305, after: EXTRA });
    const phases = [...document.querySelectorAll<HTMLElement>('.contest-state-phase')];
    for (const phase of phases) asideContests.revert?.(phase);
    const native = document.body.innerHTML;
    const nodes = [...document.querySelectorAll('.row *')];
    for (const phase of phases) asideContests.adapt(phase);
    expect(nodes.every((node) => node.isConnected || node.localName === 'br')).toBe(true);
    expect(document.body.innerHTML).not.toBe(native);
    for (const phase of phases) asideContests.revert?.(phase);
    expect(document.body.innerHTML).toBe(native);
    expect(document.querySelector('.caption')?.textContent).toBe('Pay attention');
    expect(document.querySelector('.row')?.textContent.replace(/\s+/g, ' ').trim()).toBe(
      `Before contest${NAME}07:04:31Register now*has extra registration`,
    );
  });
});

describe('the first contest of the box', () => {
  const CHALLENGE = { id: 2300, name: 'Harbor Lights Challenge', words: 'Contest is running', time: '30:00:00' };
  const DIV_1 = { id: 2304, name: 'Codeforces Round 1143 (Div. 1)', time: '05:00:00' };
  const DIV_2 = { id: 2305, name: 'Codeforces Round 1144 (Div. 2)', time: '53:00:00' };
  const order = (): (string | undefined)[] =>
    [...document.querySelectorAll('.row')].map(
      (row) => /\d+$/.exec(row.querySelector('a')?.getAttribute('href') ?? '')?.[0],
    );
  const leads = (): number => document.querySelectorAll('[data-oc-aside-contest-lead]').length;

  it('is the next round while a challenge of several days runs, even one the user takes part in', () => {
    draw(CHALLENGE, DIV_1);
    expect(order()).toEqual(['2304', '2300']);
    expect(leads()).toBe(1);
    expect(textOf(document.querySelector('.row') ?? undefined, 'count')).toBe('5h');

    rememberRegistrations(new Map([[2300, true]]));
    rememberContestPlans(new Map([[2300, { length: '5d 2h', opensAt: 0 }]]));
    draw({ ...CHALLENGE, time: '03:00:00' }, DIV_1);
    expect(order()).toEqual(['2304', '2300']);
  });

  it('is the round the user is in now', () => {
    rememberRegistrations(new Map([[2301, true]]));
    rememberContestPlans(new Map([[2301, { length: '2h', opensAt: 0 }]]));
    draw(CHALLENGE, { id: 2301, words: 'Contest is running', time: '01:00:00' }, DIV_1);
    expect(order()).toEqual(['2301', '2300', '2304']);
  });

  it('is a later contest that the user registered for, or that is rated for the user', () => {
    rememberRegistrations(new Map([[2305, true]]));
    draw(CHALLENGE, DIV_1, DIV_2);
    expect(order()).toEqual(['2305', '2300', '2304']);

    localStorage.clear();
    rememberOwnRating('ada', 1500);
    draw(CHALLENGE, DIV_1, DIV_2);
    expect(order()).toEqual(['2305', '2300', '2304']);
  });

  it('is the next one to start when nobody is signed in', () => {
    rememberRegistrations(new Map([[2305, true]]));
    rememberOwnRating('ada', 1500);
    isSignedIn = false;
    draw(CHALLENGE, DIV_1, DIV_2);
    expect(order()).toEqual(['2304', '2300', '2305']);
  });

  it('stays when a contest list tells more later, and goes back to the place Codeforces gave it', () => {
    draw(CHALLENGE, DIV_1, DIV_2);
    rememberRegistrations(new Map([[2305, true]]));
    const phases = [...document.querySelectorAll<HTMLElement>('.contest-state-phase')];
    for (const phase of phases) asideContests.adapt(phase);
    expect(order()).toEqual(['2304', '2300', '2305']);
    for (const phase of phases) asideContests.revert?.(phase);
    expect(order()).toEqual(['2300', '2304', '2305']);
  });

  it('is the only contest of a box with one, whatever it is', () => {
    draw(CHALLENGE);
    expect(order()).toEqual(['2300']);
    expect(leads()).toBe(1);
  });
});
