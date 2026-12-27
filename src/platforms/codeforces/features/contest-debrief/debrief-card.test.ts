import { fakeBrowser } from 'wxt/testing/fake-browser';

import {
  contestProblemColumns,
  debriefHintKey,
  HAS_ABILITY_KEY,
  PROBLEM_LIST_SETTINGS_KEY,
} from '@/platforms/codeforces/skin/adapters/contest-problem-columns';
import { DEFAULT_SETTINGS, getSettings } from '@/settings/settings';

import {
  type DebriefOptions,
  debriefResultWords,
  type DebriefRow,
  foldOverFooter,
  markNoDebrief,
  mountDebrief,
  reserveDebriefCaption,
  reserveDebriefFoot,
  reserveDebriefResults,
  showDebrief,
  showDebriefInTable,
  showDebriefMessage,
} from './debrief-card';

const START = 1_700_000_000;

function row(index: string, rating: number, extra: Partial<DebriefRow> = {}): DebriefRow {
  return {
    problem: { key: `1${index}`, contestId: 1, index, name: `Problem ${index}`, rating, tags: [], solvedCount: 0 },
    estimate: undefined,
    accepted: undefined,
    tried: false,
    fails: 0,
    chance: 0.5,
    upsolvedAt: null,
    took: 0,
    expect: null,
    ...extra,
  };
}

function options(patch: Partial<DebriefOptions> = {}): DebriefOptions {
  return {
    settings: DEFAULT_SETTINGS,
    contestId: 1,
    run: { pt: 'C', start: START, subs: [] },
    rows: [
      row('A', 800, {
        accepted: { idx: 'A', verdict: 'OK', t: START + 360, rel: 360, pt: 'C' },
        tried: true,
        chance: 0.96,
        took: 6,
        expect: 6,
      }),
      row('B', 1500, { tried: true, fails: 2, chance: 0.31 }),
    ],
    before: { m: 1424, v: 1, tl: START, speed: null },
    duration: 7200,
    ratingMove: { from: 1424, to: 1455 },
    ...patch,
  };
}

function mount(): HTMLElement {
  document.body.innerHTML =
    '<div id="pageContent"><div class="datatable"><table class="problems"></table></div><p>Native</p></div>';
  const card = mountDebrief('under-table', { rows: 4, lines: [1, 2] });
  if (!card) throw new Error('no card');
  return card;
}

describe('contest debrief card', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('mounts under the problem table with the rows and lines it will have', () => {
    const card = mount();
    expect(card.previousElementSibling?.className).toBe('datatable');
    expect(card.getAttribute('aria-busy')).toBe('true');
    expect(card.querySelectorAll('.oc-debrief__row[aria-hidden]')).toHaveLength(4);
    const lines = [...card.querySelectorAll<HTMLElement>('.oc-debrief__foot > p')].map((p) =>
      p.style.getPropertyValue('--oc-debrief-lines'),
    );
    expect(lines).toEqual(['1', '2']);
  });

  it('keeps the height of its loading shape when the content is shorter', () => {
    const card = mount();
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 349));
    showDebrief(card, options());
    expect(card.style.minHeight).toBe('349px');
  });

  it('folds to its head row while the footer is on screen, and opens from its button', () => {
    mount().remove();
    document.body.append(Object.assign(document.createElement('div'), { id: 'footer' }));
    const footer = vi.spyOn(document.querySelector('#footer')!, 'getBoundingClientRect');
    const card = mountDebrief('column-end')!;
    footer.mockReturnValue(new DOMRect(0, innerHeight + 10, 800, 100));
    foldOverFooter(card);
    expect(card.hasAttribute('data-oc-folded')).toBe(false);
    footer.mockReturnValue(new DOMRect(0, innerHeight - 50, 800, 100));
    foldOverFooter(card);
    showDebrief(card, options());
    expect(card.hasAttribute('data-oc-folded')).toBe(true);
    const open = [...card.querySelectorAll('button')].find((button) => button.textContent === 'Show the debrief');
    open?.click();
    expect(card.hasAttribute('data-oc-folded')).toBe(false);
    expect(card.textContent).not.toContain('Show the debrief');
  });

  it('closes the content column when no height is known', () => {
    mount().remove();
    const card = mountDebrief('column-end');
    expect(document.querySelector('#pageContent')?.lastElementChild).toBe(card);
    expect(card?.childElementCount).toBe(0);
  });

  it('shows the rating change, the rows and an upsolve link', () => {
    const card = mount();
    showDebrief(card, options());
    expect(card.hasAttribute('aria-busy')).toBe(false);
    expect(card.querySelector('.oc-debrief__sub')?.textContent).toBe('Rated round · 1 of 2 solved');
    expect(card.querySelector('.oc-badge--ok')?.textContent).toBe('+31');
    expect(card.querySelector('.oc-debrief__move')?.textContent).toBe('1424 to 1455');
    const [first, second] = card.querySelectorAll<HTMLElement>(
      '.oc-debrief__row[role="row"]:not(.oc-debrief__colheads)',
    );
    expect(first?.textContent).toContain('Solved at 0:06');
    expect(first?.textContent).toContain('6 min, on pace');
    expect(first?.querySelector<HTMLElement>('.oc-debrief__rating')?.dataset.rank).toBe('gray');
    expect(second?.querySelector('.oc-debrief__upsolve')?.getAttribute('href')).toBe('/contest/1/problem/B');
  });

  it('shows no rating, chance or reveal control for an unsolved problem while ratings are hidden', () => {
    const card = mount();
    showDebrief(card, options({ settings: { ...DEFAULT_SETTINGS, ratingDisplay: 'hidden', solveChance: true } }));
    const [, solved, unsolved] = card.querySelectorAll<HTMLElement>('.oc-debrief__row[role="row"]');
    expect(unsolved?.textContent).not.toContain('1500');
    expect(unsolved?.textContent).not.toContain('31%');
    expect(unsolved?.querySelector('button')).toBeNull();
    expect(solved?.querySelector('.oc-debrief__rating')?.textContent).toBe('800');
  });

  it('marks a hidden rating, real or estimated, and says nothing about estimates that do not show', () => {
    const card = mount();
    const rows = [row('A', 1500), { ...row('B', 0), estimate: 1700 }];
    showDebrief(card, options({ rows, settings: { ...DEFAULT_SETTINGS, ratingDisplay: 'hidden' } }));
    expect(card.querySelectorAll('.oc-debrief__rating > .oc-rating-hidden')).toHaveLength(2);
    expect(card.innerHTML).not.toMatch(/1500|1700|≈/);
  });

  it('shows the level of an estimated rating with the estimate mark in the color mode', () => {
    const card = mount();
    const unrated = { ...row('B', 0), estimate: 1500 };
    showDebrief(
      card,
      options({ rows: [unrated], settings: { ...DEFAULT_SETTINGS, ratingDisplay: 'color', solveChance: true } }),
    );
    const rating = card.querySelector('.oc-debrief__rating');
    expect(rating?.textContent).toBe('≈');
    expect(rating?.querySelector('.oc-rating-level')?.getAttribute('title')).toBe('Specialist level, estimated');
    expect(card.innerHTML).not.toContain('1500');
  });

  it.each(['color', 'hidden'] as const)('gives no hint at a rating by words or buttons in the %s mode', (mode) => {
    const card = mount();
    const rows = [
      row('A', 1700, {
        accepted: { idx: 'A', verdict: 'OK', t: START + 2400, rel: 2400, pt: 'C' },
        tried: true,
        took: 40,
        expect: 6,
      }),
      row('B', 1500, { tried: true, chance: 0.31 }),
      row('C', 2900, { chance: 0.01 }),
    ];
    const settings = { ...DEFAULT_SETTINGS, ratingDisplay: mode, solveChance: true, revealAfterSolve: false };
    showDebrief(card, options({ rows, settings }));
    expect(card.innerHTML).not.toMatch(/usual|expected|%|1700|1500|2900/);
    expect(card.textContent.match(/Upsolve/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('shows no solve chance while the chance setting is off', () => {
    const card = mount();
    showDebrief(card, options());
    expect(card.textContent).not.toContain('96%');
    expect(card.textContent).not.toContain('31%');
  });

  it('leaves the badge out when the round changed no rating', () => {
    const card = mount();
    showDebrief(card, options({ ratingMove: null, run: { pt: 'V', start: START, subs: [] } }));
    expect(card.querySelector('.oc-badge')).toBeNull();
    expect(card.querySelector('.oc-debrief__sub')?.textContent).toBe('Virtual contest · 1 of 2 solved');
  });

  it('replaces the rows with one sentence on an error', () => {
    const card = mount();
    showDebriefMessage(card, 'Codeforces did not send the problem list.');
    expect(card.querySelector('.oc-debrief__message')?.textContent).toBe('Codeforces did not send the problem list.');
    expect(card.querySelector('.oc-debrief__table')).toBeNull();
  });

  it('hides itself for good from the hide button', async () => {
    const card = mount();
    showDebrief(card, options());
    localStorage.setItem(debriefHintKey(7), '{}');
    const turnOff = card.querySelector<HTMLButtonElement>('.oc-debrief__tools .oc-button');
    expect(turnOff?.textContent).toBe('Turn off debriefs');
    turnOff?.click();
    expect(localStorage.getItem(debriefHintKey(7))).toBeNull();
    expect(document.querySelector('.oc-toast')?.textContent).toContain('Contest debrief in the Overclock settings');
    expect(card.isConnected).toBe(false);
    await vi.waitFor(async () => {
      expect((await getSettings()).debrief).toBe(false);
    });
  });
});

function problemTable(): HTMLTableElement {
  const problemRow = (index: string): string => `
    <tr><td class="id"><a href="/contest/1/problem/${index}">${index}</a></td>
    <td><div><div><a href="/contest/1/problem/${index}">Problem ${index}</a></div>
    <div class="notice"><div>standard input/output</div>1 s, 256 MB</div></div></td>
    <td class="act"></td><td><a title="Participants solved the problem">x12</a></td></tr>`;
  localStorage.setItem(
    PROBLEM_LIST_SETTINGS_KEY,
    JSON.stringify({ ratingDisplay: 'shown', revealAfterSolve: true, solveChance: true }),
  );
  localStorage.setItem(HAS_ABILITY_KEY, '1');
  document.body.innerHTML = `<div class="datatable"><div><table class="problems">
    <tr><th>#</th><th>Name</th><th></th><th></th></tr>${problemRow('A')}${problemRow('B')}</table></div></div>`;
  history.replaceState(null, '', '/contest/1');
  const table = document.querySelector('table')!;
  contestProblemColumns.adapt(table);
  return table;
}

describe('contest debrief in the problem table', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
  });

  it('adds the result column after the chance, the head as the caption and the sentences as the foot', () => {
    const table = problemTable();
    showDebriefInTable(table, options({ settings: { ...DEFAULT_SETTINGS, solveChance: true } }));
    const heads = [...(table.rows[0]?.cells ?? [])].map((cell) => cell.textContent.trim());
    expect(heads.slice(2, 5)).toEqual(['Rating', 'Chance', 'Result']);
    const [, first, second] = table.rows;
    const result = (row: HTMLTableRowElement | undefined): Element | null | undefined =>
      row?.querySelector("td[data-oc-problem-col='result']");
    expect(result(first)?.firstElementChild?.textContent).toContain('Solved at 0:06');
    expect(result(first)?.lastElementChild?.textContent).toBe('6 min, on pace');
    expect(result(second)?.querySelector('.oc-debrief__upsolve')?.getAttribute('href')).toBe('/contest/1/problem/B');
    expect(second?.querySelector("td[data-oc-problem-col='chance'] .oc-dchance")?.textContent).toBe('31%');
    expect(table.rows[0]?.querySelector("th[data-oc-problem-col='chance']")?.getAttribute('title')).toContain(
      'in the contest',
    );
    expect(table.previousElementSibling?.querySelector('.oc-debrief__sub')?.textContent).toBe(
      'Rated round · 1 of 2 solved',
    );
    expect(table.nextElementSibling?.className).toBe('oc oc-debrief-foot');
  });

  it('reserves the caption and the foot, and fills them in place', () => {
    const table = problemTable();
    reserveDebriefCaption(table, 1);
    reserveDebriefFoot(table, { rows: 2, lines: [1, 1] });
    const foot = table.nextElementSibling;
    expect(table.previousElementSibling?.className).toBe('oc oc-debrief-caption');
    expect(foot?.getAttribute('aria-busy')).toBe('true');
    showDebriefInTable(table, options());
    expect(table.nextElementSibling).toBe(foot);
    expect(foot?.hasAttribute('aria-busy')).toBe(false);
    expect(document.querySelectorAll('.oc-debrief-caption, .oc-debrief-foot')).toHaveLength(2);
    expect(table.previousElementSibling?.textContent).toContain('1 of 2 solved');
  });

  it('holds each result cell with the unseen words that will fill it', () => {
    const table = problemTable();
    const filled = options();
    showDebriefInTable(table, filled);
    const cells = [...table.querySelectorAll("td[data-oc-problem-col='result']")];
    const texts = cells.map((cell) => cell.textContent);
    expect(texts.some(Boolean)).toBe(true);
    for (const cell of cells) cell.replaceChildren();
    reserveDebriefResults(table, { rows: 2, lines: [1], results: debriefResultWords(filled) });
    expect(cells.map((cell) => cell.textContent)).toEqual(texts);
    expect(cells.every((cell) => [...cell.children].every((part) => part.getAttribute('aria-hidden') === 'true'))).toBe(
      true,
    );
  });

  it('writes wrong tries before an accept as +N, with the full sentence for the pointer and screen readers', () => {
    const table = problemTable();
    const solvedAfterTries = row('A', 800, {
      accepted: { idx: 'A', verdict: 'OK', t: START + 1680, rel: 1680, pt: 'C' },
      tried: true,
      fails: 2,
    });
    showDebriefInTable(table, options({ rows: [solvedAfterTries, row('B', 1500, { tried: true, fails: 2 })] }));
    const tries = table.rows[1]?.querySelector('.oc-debrief__tries');
    expect(tries?.textContent).toBe('+2');
    expect(tries?.getAttribute('title')).toBe('2 wrong tries before the accepted solution');
    expect(tries?.getAttribute('aria-label')).toBe('2 wrong tries before the accepted solution');
    expect(table.rows[2]?.querySelector("td[data-oc-problem-col='result']")?.textContent).toContain('2 wrong tries');
  });

  it('shows the contest time chance only where the rating shows', () => {
    const table = problemTable();
    showDebriefInTable(
      table,
      options({ settings: { ...DEFAULT_SETTINGS, ratingDisplay: 'hidden', solveChance: true } }),
    );
    expect(table.rows[1]?.querySelector('.oc-dchance')?.textContent).toBe('96%');
    expect(table.rows[2]?.querySelector('.oc-dchance')).toBeNull();
  });

  it('removes the caption, the result and the foot from the hide button, and remembers it', async () => {
    const table = problemTable();
    showDebriefInTable(table, options());
    table.previousElementSibling?.querySelector<HTMLButtonElement>('.oc-button')?.click();
    expect(document.querySelector('.oc-debrief-caption, .oc-debrief-foot, .oc-dchance')).toBeNull();
    expect(table.hasAttribute('data-oc-no-debrief')).toBe(true);
    expect(localStorage.getItem(debriefHintKey(1))).toBeNull();
    await vi.waitFor(async () => {
      expect((await getSettings()).debrief).toBe(false);
    });
  });

  it('gives the reserved result column up when no debrief shows', () => {
    localStorage.setItem(debriefHintKey(1), '1');
    const table = problemTable();
    expect(table.querySelector("th[data-oc-problem-col='result']")).not.toBeNull();
    markNoDebrief(table, 1);
    expect(table.hasAttribute('data-oc-no-debrief')).toBe(true);
    expect(localStorage.getItem(debriefHintKey(1))).toBeNull();
  });
});
