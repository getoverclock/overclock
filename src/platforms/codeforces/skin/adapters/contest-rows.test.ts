import { nameTableColumns } from '@/platforms/codeforces/table-columns';

import { contestListDrawn, contestListWaits, contestRows, contestSolvedMark } from './contest-rows';

const UPCOMING = `<div class="contestList"><div class="datatable"><table><tbody>
<tr><th>Name</th><th>Writers</th><th>Start</th><th>Length</th><th>&nbsp;</th><th>&nbsp;</th></tr>
<tr data-contestid="2291">
  <td>ICPC Challenge (Div. 2)<br><a class="red-link" href="/contest/2291">Enter »</a><br></td>
  <td class="small"><a href="/profile/a">a</a><br><a href="/profile/b">b</a></td>
  <td>Dec/08/2026 14:00</td>
  <td>14:00:00</td>
  <td class="state"><div><a href="/contest/2291/standings">Current standings</a></div><div>Running</div><div><span class="countdown">3 days</span></div></td>
  <td><a href="/contestRegistration/2291" class="red-link">Register »</a><a class="contestParticipantCountLinkMargin" title="Registered" href="/contestRegistrants/2291">x22361</a><div>Until closing <span class="countdown">3 days</span></div></td>
</tr></tbody></table></div></div>`;

const futureRow = (
  id: number,
  action: string,
): string => `<div class="contestList"><div class="datatable"><table><tbody>
<tr><th>Name</th><th>Writers</th><th>Start</th><th>Length</th><th>&nbsp;</th><th>&nbsp;</th></tr>
<tr data-contestid="${String(id)}">
  <td>Codeforces Round (Div. 2)<br></td>
  <td class="small"></td>
  <td>Dec/29/2026 17:35</td>
  <td>02:00</td>
  <td class="state"><div>Before start <span class="countdown">10 days</span></div></td>
  <td>${action}</td>
</tr></tbody></table></div></div>`;

describe('contestRows', () => {
  it('runs on the contest and gym lists only', () => {
    const runs = (path: string) => contestRows.matches?.(new URL(`https://codeforces.com${path}`));
    expect(runs('/contests')).toBe(true);
    expect(runs('/gyms')).toBe(true);
    expect(runs('/contest/2294')).toBe(false);
  });

  it('moves the parts of a row into the mock anatomy and reverts it', () => {
    document.body.innerHTML = UPCOMING;
    for (const table of document.querySelectorAll('table')) nameTableColumns(table);
    const before = document.body.innerHTML;
    const row = document.querySelector<HTMLElement>('tr[data-contestid]');
    if (!row) throw new Error('no row');
    contestRows.adapt(row);
    contestRows.adapt(row);
    const name = row.querySelector('a[data-oc-contest-name]');
    expect(name?.getAttribute('href')).toBe('/contest/2291');
    expect(name?.textContent).toBe('ICPC Challenge (Div. 2)');
    expect(row.querySelector('[data-oc-contest-division]')?.textContent).toBe('(Div. 2)');
    expect(row.querySelectorAll('[data-oc-contest-sub] a')).toHaveLength(2);
    const cells = [...row.querySelectorAll(':scope > td')].map((cell) => cell.getAttribute('data-oc-contest-cell'));
    expect(cells).toEqual(['name', 'start', 'length', 'count', 'state', 'action']);
    expect(row.querySelector('[data-oc-contest-cell="count"] a')?.textContent).toBe('22,361');
    const actions = [...row.querySelectorAll('[data-oc-contest-actions] > a')].map((link) => link.textContent);
    expect(actions).toEqual(['Enter', 'Register', 'Current standings']);
    expect(row.querySelector('[data-oc-contest-act="hidden"]')?.textContent).toBe('Register');
    expect(row.querySelector('[data-oc-contest-act="enter-primary"]')).not.toBeNull();
    const head = [...document.querySelectorAll('th')].map((cell) => cell.textContent);
    expect(head[3]).toBe('Registered');
    expect(head.slice(4)).toEqual(['Countdown', 'Actions']);
    contestRows.revert?.(row);
    expect(document.body.innerHTML).toBe(before);
  });

  it('says when registration opens in place of a button that nobody can press, and reverts it', () => {
    document.body.innerHTML = futureRow(2300, 'Before registration <span class="countdown">3 days</span>');
    for (const table of document.querySelectorAll('table')) nameTableColumns(table);
    const before = document.body.innerHTML;
    const row = document.querySelector<HTMLElement>('tr[data-contestid]');
    if (!row) throw new Error('no row');
    contestRows.adapt(row);
    expect(row.querySelector('button, [disabled]')).toBeNull();
    expect(row.querySelector('[data-oc-contest-actions] > [data-oc-contest-waits]')?.textContent).toContain('3 days');
    contestRows.revert?.(row);
    expect(document.body.innerHTML).toBe(before);
  });

  it('marks a contest the user registered for, without a Register button', () => {
    document.body.innerHTML = futureRow(2301, '<span class="welldone">Registration completed</span>');
    const row = document.querySelector<HTMLElement>('tr[data-contestid]');
    if (!row) throw new Error('no row');
    contestRows.adapt(row);
    expect(row.querySelector('[data-oc-contest-actions] > [data-oc-contest-registered]')?.textContent).toBe(
      'Registration completed',
    );
    expect(row.querySelector('button, a[data-oc-contest-act="register"]')).toBeNull();
  });

  it('hides only the words that name a countdown, never other words of the state', () => {
    document.body.innerHTML = UPCOMING.replace(
      '<div>Running</div>',
      '<div>Running</div>Moved to 18:00<div>Paused</div>',
    )
      .replace('<div>Running</div>Moved', '<div>Moved')
      .replace('Moved to 18:00<div>Paused</div>', 'Moved to 18:00</div>Running');
    for (const table of document.querySelectorAll('table')) nameTableColumns(table);
    contestRows.adapt(document.querySelector<HTMLElement>('tr[data-contestid]')!);
    const labels = [...document.querySelectorAll('[data-oc-contest-label]')].map((label) => [
      label.textContent.trim(),
      label.getAttribute('data-oc-contest-label'),
    ]);
    expect(labels).toContainEqual(['Moved to 18:00', 'over']);
    expect(labels).toContainEqual(['Running', '']);
  });

  it('turns the solved line Codeforces adds after load into a short mark and reverts it', () => {
    document.body.innerHTML =
      '<table><tr data-contestid="2297"><td class="state"><div class="notice small">Solved: 1 out of 6</div></td></tr></table>';
    for (const table of document.querySelectorAll('table')) nameTableColumns(table);
    const before = document.body.innerHTML;
    const note = document.querySelector<HTMLElement>('td.state > div.notice');
    if (!note) throw new Error('no note');
    contestSolvedMark.adapt(note);
    contestSolvedMark.adapt(note);
    expect(note.textContent).toBe('1/6');
    expect(note.getAttribute('title')).toBe('Solved: 1 out of 6');
    expect(note.getAttribute('data-oc-contest-solved')).toBe('some');
    contestSolvedMark.revert?.(note);
    expect(document.body.innerHTML).toBe(before);
  });
});

describe('the list of upcoming contests while the page is parsed', () => {
  const waits = (): boolean =>
    document.querySelector('.contestList > .datatable')?.hasAttribute('data-oc-contest-list-waits') === true;
  const list = (): HTMLElement => {
    document.body.innerHTML = UPCOMING;
    return document.querySelector<HTMLElement>('.contestList > .datatable')!;
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is not drawn until its rows are ready', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const part = list();
    contestListWaits.adapt(part);
    expect(waits()).toBe(true);
    contestListDrawn.adapt(part);
    expect(waits()).toBe(false);
  });

  it('never waits on a page that is parsed', () => {
    contestListWaits.adapt(list());
    expect(waits()).toBe(false);
  });
});
