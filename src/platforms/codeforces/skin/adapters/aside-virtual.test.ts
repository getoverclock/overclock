import { asideVirtual, type KnownRuns, resultWords } from './aside-virtual';

const { summary, contests } = vi.hoisted(() => {
  const stored: { current: unknown } = { current: null };
  return { summary: stored, contests: vi.fn() };
});
vi.mock('@/platforms/codeforces/session', () => ({ currentHandle: () => 'me' }));
vi.mock('@/platforms/codeforces/api/queries', () => ({
  peekUserSummary: () => Promise.resolve(summary.current),
  peekContestInfo: contests,
  peekContestProblems: () => Promise.resolve(new Map()),
  peekGymInfo: () => Promise.resolve({}),
  peekProblemset: () => Promise.resolve({ at: 0, value: ['A', 'B', 'C'].map((index) => ({ contestId: 12, index })) }),
}));

const START = Date.UTC(2026, 11, 7, 9, 5) / 1000;
const HOURS = 3600;
type Entry = KnownRuns['submissions'][number];
const entry = (index: string, verdict: string, startAt = START, type: Entry[5] = 'V', contestId = 12): Entry => [
  contestId,
  index,
  verdict,
  startAt + 600,
  600,
  type,
  1,
  0,
  0,
];
const known = (submissions: readonly Entry[], change: Partial<KnownRuns> = {}): KnownRuns => ({
  submissions,
  readAt: START + 3 * HOURS,
  lengthOf: () => 2 * HOURS,
  problemsOf: () => 6,
  ...change,
});
const run = { contestId: 12, startAt: START };

describe('resultWords', () => {
  it('counts each problem solved in this run once', () => {
    const log = [entry('A', 'OK'), entry('A', 'OK'), entry('B', 'WRONG_ANSWER'), entry('C', 'OK', START + 40)];
    expect(resultWords(run, known(log))).toBe('2 of 6 solved');
    expect(resultWords(run, known(log, { problemsOf: () => null }))).toBe('2 solved');
  });

  it('says 0 for a run with tries and no solve, and nothing for one without a submission', () => {
    expect(resultWords(run, known([entry('A', 'WRONG_ANSWER')]))).toBe('0 of 6 solved');
    expect(resultWords(run, known([]))).toBeNull();
  });

  it('takes no submission of another run, of practice or of another contest', () => {
    const others = [
      entry('A', 'OK', START + 24 * HOURS),
      entry('B', 'OK', START, 'P'),
      entry('C', 'OK', START, 'V', 13),
      entry('D', 'WRONG_ANSWER'),
    ];
    expect(resultWords(run, known(others))).toBe('0 of 6 solved');
  });

  it('says nothing while submissions read before the end of the run are all there is', () => {
    expect(resultWords(run, known([entry('A', 'OK')], { readAt: START + HOURS }))).toBeNull();
    expect(resultWords(run, known([entry('A', 'OK')], { lengthOf: () => null }))).toBeNull();
  });
});

const row = (id: number, name: string): string =>
  `<tr><td class="left">${name}<br><a href="/contest/${String(id)}" style="font-size:0.8em">Enter »</a></td><td><a class="change-virtual-contest-start-time" data-contest-id="${String(id)}" data-virtual-start-time="Dec/07/2026 12:05" href="#"><span class="format-time">Dec/07/2026 12:05</span></a></td><td><a class="delete-virtual-contest" data-contest-id="${String(id)}" href="#"><img src="/images/delete.png"></a></td></tr>`;

function draw(count = 1): HTMLElement {
  const rows = Array.from({ length: count }, (_, at) =>
    row(12 + at, 'Educational Codeforces Round 174 (Rated for Div. 2)'),
  );
  document.head.innerHTML = '<meta name="utc_offset" content="+03:00">';
  document.body.innerHTML = `<div id="sidebar"><div class="roundbox sidebox virtual-contests"><div class="caption titled">Recent virt. contests<div class="top-links"></div></div><table class="rtable"><tbody><tr><th>Contest</th><th>Time</th><th></th></tr>${rows.join('')}</tbody></table></div></div>`;
  return document.querySelector<HTMLElement>(asideVirtual.selector)!;
}

describe('asideVirtual', () => {
  beforeEach(() => {
    summary.current = null;
    contests.mockResolvedValue({ at: 0, value: { 12: [2 * HOURS, 5, 'Round', 1] } });
  });

  it('makes the name the one link into the contest and keeps the date link and the cross', () => {
    const box = draw();
    const links = [...box.querySelectorAll('a')];
    asideVirtual.adapt(box);
    expect([...box.querySelectorAll('a')]).toEqual(links);
    const [enter] = links;
    expect(enter?.textContent).toBe('Educational Codeforces Round 174');
    expect(enter?.title).toBe('Educational Codeforces Round 174 (Rated for Div. 2)');
    expect(enter?.getAttribute('aria-label')).toBe(enter?.title);
    expect(links[2]?.getAttribute('aria-label')).toContain('Delete the virtual contest');
    expect(box.querySelector('.caption')?.textContent).toBe('Recent virtual contests');
    expect(box.querySelectorAll('.oc-contest-emblem')).toHaveLength(1);
  });

  it('writes the result once the stored submissions are read, and only the date without them', async () => {
    const box = draw();
    asideVirtual.adapt(box);
    await Promise.resolve();
    expect(box.querySelector('.oc-aside-virtual__result')?.textContent).toBe('');
    asideVirtual.revert?.(box);
    summary.current = { at: (START + 9 * HOURS) * 1000, value: { log: [entry('A', 'OK')], gymLog: [] } };
    asideVirtual.adapt(box);
    await vi.waitFor(() => {
      expect(box.querySelector('.oc-aside-virtual__result')?.textContent).toBe('1 of 3 solved');
    });
  });

  it('leaves the number of problems out for a round that shares problems with one of a lower id', async () => {
    contests.mockResolvedValue({ at: 0, value: { 11: [7200, 5, 'Div. 1', 1], 12: [7200, 5, 'Div. 2', 1] } });
    summary.current = { at: (START + 9 * HOURS) * 1000, value: { log: [entry('A', 'OK')], gymLog: [] } };
    const box = draw();
    asideVirtual.adapt(box);
    await vi.waitFor(() => {
      expect(box.querySelector('.oc-aside-virtual__result')?.textContent).toBe('1 solved');
    });
  });

  it('keeps the rows over five behind a button, which gives the focus to the first of them', () => {
    const box = draw(7);
    asideVirtual.adapt(box);
    const more = box.querySelector<HTMLButtonElement>('.oc-aside-more');
    expect(more?.textContent).toBe('Show 2 more');
    expect(box.querySelectorAll('[data-oc-aside-virtual="later"]')).toHaveLength(2);
    more?.click();
    expect(box.querySelector('table')?.hasAttribute('data-oc-short-list')).toBe(false);
    expect(box.querySelector('.oc-aside-more')).toBeNull();
    expect(document.activeElement?.getAttribute('href')).toBe('/contest/17');
  });

  it('gives the box of Codeforces back', () => {
    const box = draw(7);
    const before = box.outerHTML;
    asideVirtual.adapt(box);
    expect(box.outerHTML).not.toBe(before);
    asideVirtual.revert?.(box);
    expect(box.outerHTML).toBe(before);
  });
});
