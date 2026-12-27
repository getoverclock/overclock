import { fakeBrowser } from 'wxt/testing/fake-browser';

import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { mountSubmissionHead, readShownSource } from './submission-head';

function drawSubmissionPage(options: { author?: string; verdict?: string; offset?: string } = {}): void {
  const { author = 'tester', verdict = 'verdict-rejected', offset = '+03:00' } = options;
  document.head.innerHTML = `<meta name="utc_offset" content="${offset}">`;
  document.body.innerHTML = `
    <div class="lang-chooser"><a href="/profile/tester">tester</a></div>
    <div id="pageContent"><div class="datatable"><table>
      <tr><th>#</th><th>Author</th><th>Problem</th><th>Verdict</th><th>Sent</th><th>Judged</th></tr>
      <tr><td>77</td><td><a class="rated-user" href="/profile/${author}">${author}</a></td>
        <td><a title="B - Koshary II" href="/contest/2294/problem/B">2294B</a></td>
        <td><span class="${verdict}">Wrong answer on test 2</span></td>
        <td>2026-12-07 13:02:31</td><td>2026-12-07 13:02:33</td></tr>
    </table></div>
    <pre id="program-source-text">int main() {\n\n}</pre></div>`;
}

const editButton = (): HTMLButtonElement | undefined =>
  [...document.querySelectorAll('button')].find((button) => button.textContent === 'Edit and resubmit');
const factText = (label: string): string =>
  [...document.querySelectorAll('.oc-subhead__fact')].find((fact) => fact.textContent.startsWith(label))?.textContent ??
  '';

describe('the submission head', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 20) });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each(['Lang', 'Language'])('names the language once, before the times, under the column head "%s"', (head) => {
    drawSubmissionPage();
    document.body.innerHTML = document.body.innerHTML
      .replace('<th>Verdict', `<th>${head}</th><th>Verdict`)
      .replace('<td><span class="verdict', '<td>C++23 (GCC 14-64)</td><td><span class="verdict');
    mountSubmissionHead('77', true);
    const facts = [...document.querySelectorAll('.oc-subhead__fact')].map((fact) => fact.textContent);
    expect(facts.slice(0, 2)).toEqual(['tester', 'C++23 (GCC 14-64)']);
    expect(facts.filter((fact) => fact.includes('C++23'))).toHaveLength(1);
  });

  it.each([
    ['Asia/Kolkata', 'Dec 7, 15:32'],
    ['UTC', 'Dec 7, 10:02'],
    ['America/New_York', 'Dec 7, 05:02'],
  ])('shows the server time in the zone %s', (zone, expected) => {
    vi.stubEnv('TZ', zone);
    drawSubmissionPage();
    mountSubmissionHead('77', true);
    expect(factText('Sent')).toBe(`Sent${expected}`);
    expect(factText('Judged')).toBe(`Judged${expected}`);
  });

  it('shows every member of a team, the revision and a cell it does not know', () => {
    drawSubmissionPage();
    const cells = [...document.querySelectorAll('tr:last-child > td')];
    cells[1]!.innerHTML =
      '<a href="/team/1">Trio</a>: <a class="rated-user" href="/profile/a">a</a>, <a class="rated-user" href="/profile/b">b</a>';
    cells[2]!.innerHTML += ' - <span title="problem revision">14</span>';
    const [note, tools] = [document.createElement('td'), document.createElement('td')];
    note.textContent = 'Late by 3 minutes';
    tools.innerHTML = '<span><img class="toggle-favourite add-favourite" title="Add to favourites"></span>';
    cells[5]!.after(note, tools);
    mountSubmissionHead('77', true);
    const facts = [...document.querySelectorAll('.oc-subhead__fact')].map((fact) => fact.textContent);
    expect(facts).toContain('Trio: a, b');
    expect(facts).toContain('Revision14');
    expect(facts).toContain('Late by 3 minutes');
  });

  it('shows a party without a link', () => {
    drawSubmissionPage();
    document.querySelectorAll('tr:last-child > td')[1]!.innerHTML = 'Ghost: Red Panda';
    mountSubmissionHead('77', true);
    expect(factText('Ghost')).toBe('Ghost: Red Panda');
  });

  it.each([
    [
      '<a href="/team/7">Three Points</a>: <a class="rated-user" href="/profile/ann">ann</a>, <a class="rated-user" href="/profile/tester">tester</a>',
      'Three Points: ann, tester',
      true,
    ],
    ['Ghost team', 'Ghost team', false],
  ])('names the whole party and lets each member edit: %s', (party, shown, isOwn) => {
    drawSubmissionPage({ author: 'other' });
    const cell = document.querySelector('td:nth-child(2)');
    if (cell) cell.innerHTML = party;
    mountSubmissionHead('77', true);
    expect(document.querySelector('.oc-subhead__facts')?.textContent).toContain(shown);
    expect(editButton() !== undefined).toBe(isOwn);
  });

  it("shows the site's own star in the head, and leaves it in its cell in Classic", async () => {
    drawSubmissionPage();
    const root = document.documentElement;
    root.removeAttribute('data-oc-ds');
    document.querySelector('td')?.insertAdjacentHTML('beforeend', '<img class="toggle-favourite add-favourite">');
    const star = document.querySelector('img.toggle-favourite');
    const before = document.querySelector('td')?.innerHTML;
    mountSubmissionHead('77', true);
    expect(document.querySelector('.datatable td')?.innerHTML).toBe(before);
    root.setAttribute('data-oc-ds', '');
    await vi.waitFor(() => {
      expect(star?.closest('.oc-subhead')).not.toBeNull();
    });
    root.removeAttribute('data-oc-ds');
    await vi.waitFor(() => {
      expect(document.querySelector('.datatable td')?.innerHTML).toBe(before);
    });
  });

  it('reads the times as Moscow time when the page names no zone', () => {
    vi.stubEnv('TZ', 'UTC');
    drawSubmissionPage({ offset: '' });
    mountSubmissionHead('77', true);
    expect(factText('Sent')).toBe('SentDec 7, 10:02');
  });

  it('makes the shown code the draft and opens the problem, only for a press by the person', async () => {
    const assign = vi.spyOn(location, 'assign').mockImplementation(() => undefined);
    drawSubmissionPage();
    mountSubmissionHead('77', true);
    clickFromPageScript(editButton());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await fakeBrowser.storage.local.get(null)).toEqual({});
    editButton()?.click();
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith('/contest/2294/problem/B#oc-edit');
    });
    const key = STORAGE_KEYS.draft('2294B@tester');
    expect((await fakeBrowser.storage.local.get(key))[key]).toMatchObject({ code: 'int main() {\n\n}' });
  });

  it.each(['Lang', 'Язык'])(
    'gives the language of the submission to the draft, under the column head "%s"',
    async (head) => {
      vi.spyOn(location, 'assign').mockImplementation(() => undefined);
      drawSubmissionPage();
      document.body.innerHTML = document.body.innerHTML
        .replace('<th>Verdict', `<th>${head}</th><th>Verdict`)
        .replace('<td><span class="verdict', '<td>C++23 (GCC 14-64)</td><td><span class="verdict');
      mountSubmissionHead('77', true);
      editButton()?.click();
      const key = STORAGE_KEYS.draft('2294B@tester');
      await vi.waitFor(async () => {
        expect((await fakeBrowser.storage.local.get(key))[key]).toMatchObject({ lang: { name: 'C++23 (GCC 14-64)' } });
      });
    },
  );

  it.each([
    ['an accepted submission', { verdict: 'verdict-accepted' }, true],
    ['the submission of someone else', { author: 'other' }, true],
    ['a problem page without a submit box', {}, false],
  ])('offers no edit on %s', (_case, options, offersEdit) => {
    drawSubmissionPage(options);
    mountSubmissionHead('77', offersEdit);
    expect(document.querySelector('.oc-subhead')).not.toBeNull();
    expect(editButton()).toBeUndefined();
  });

  it('reads code that the highlighter split into numbered lines', () => {
    const pre = document.createElement('pre');
    pre.innerHTML =
      '<ol class="linenums"><li><span class="kwd">int</span> x;</li><li>&nbsp;</li><li>  x = 1;</li></ol>';
    expect(readShownSource(pre)).toBe('int x;\n\n  x = 1;');
  });
});
