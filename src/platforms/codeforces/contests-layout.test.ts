import { fakeBrowser } from 'wxt/testing/fake-browser';

import { getSettings, saveSettings } from '@/settings/settings';
import { clickFromPageScript, pageScriptEvent } from '@@/tools/test-setup/page-script-event';

import {
  contestsLayout,
  contestsLayoutSwitch,
  drawsContestCards,
  isContestListPage,
  isOnlyContestList,
  onContestsLayoutChanged,
  startContestsLayoutController,
} from './contests-layout';

const root = document.documentElement;

describe('contests layout', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    delete root.dataset.ocContestsLayout;
    root.removeAttribute('data-oc-contest-cards');
  });

  it.each([
    ['/contests', true],
    ['/contests/', true],
    ['/contests/page/12', true],
    ['/contests/2291,2300', true],
    ['/contests/with/tourist', false],
    ['/gyms', false],
    ['/contest/2291', false],
  ])('%s has the layouts: %s', (path, expected) => {
    expect(isContestListPage(path)).toBe(expected);
  });

  it('draws Lineup until the saved choice is known, and remembers that choice for the next first paint', async () => {
    await saveSettings({ contestsLayout: 'table' });
    startContestsLayoutController('/contests');
    expect(contestsLayout()).toBe('lineup');
    await vi.waitFor(() => {
      expect(contestsLayout()).toBe('table');
    });
    expect(drawsContestCards()).toBe(false);
    delete root.dataset.ocContestsLayout;
    startContestsLayoutController('/contests');
    expect(contestsLayout()).toBe('table');
  });

  it('says when the page has no past contest, so Grid leaves the words of Codeforces in place', async () => {
    document.body.innerHTML = '<div class="contests-table"><table><tr><td>No contests</td></tr></table></div>';
    startContestsLayoutController('/contests');
    await vi.waitFor(() => {
      expect(root.dataset.ocContestsRead).toBe('no-past');
    });
    document.body.innerHTML = '<div class="contests-table"><table><tr data-contestid="1"></tr></table></div>';
    startContestsLayoutController('/contests');
    await vi.waitFor(() => {
      expect(root.dataset.ocContestsRead).toBe('');
    });
    document.body.innerHTML =
      '<div class="contests-table"><table><tr data-contestid="1"></tr><tr data-contestid="2"><td><span class="countdown">3 days</span></td></tr></table></div>';
    startContestsLayoutController('/contests/1,2');
    await vi.waitFor(() => {
      expect(root.dataset.ocContestsRead).toBe('no-past');
    });
  });

  it('shows the list of Codeforces again when no grid comes from its rows', async () => {
    root.removeAttribute('data-oc-contest-grid-missing');
    localStorage.setItem('oc-contests-layout', 'grid');
    await saveSettings({ contestsLayout: 'grid' });
    document.body.innerHTML = '<div class="contests-table"><table><tr data-contestid="1"></tr></table></div>';
    startContestsLayoutController('/contests');
    await vi.waitFor(() => {
      expect(root.hasAttribute('data-oc-contest-grid-missing')).toBe(true);
    }, 3000);
  });

  it('marks no other page', () => {
    startContestsLayoutController('/gyms');
    expect(contestsLayout()).toBeNull();
  });

  it('switches by click and by arrow key, saves the choice and tells the page', async () => {
    startContestsLayoutController('/contests');
    const redraw = vi.fn();
    onContestsLayoutChanged(redraw);
    const group = contestsLayoutSwitch();
    document.body.replaceChildren(group);
    const [lineup, board] = group.querySelectorAll('button');
    expect(lineup?.getAttribute('aria-checked')).toBe('true');
    clickFromPageScript(board);
    group.dispatchEvent(pageScriptEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })));
    expect(contestsLayout()).toBe('lineup');
    board?.click();
    expect(contestsLayout()).toBe('board');
    expect(root.hasAttribute('data-oc-contest-cards')).toBe(true);
    expect([lineup, board].map((button) => button?.tabIndex)).toEqual([-1, 0]);
    expect(redraw).toHaveBeenCalledTimes(1);
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(contestsLayout()).toBe('grid');
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(contestsLayout()).toBe('table');
    await vi.waitFor(async () => {
      expect((await getSettings()).contestsLayout).toBe('table');
    });
  });

  describe('on a page with one list', () => {
    const page = (row: string): void => {
      document.body.innerHTML = `<div class="contestList"><div class="contests-table"><div class="datatable"><table>${row}</table></div></div></div>`;
    };
    const offered = (): string[] =>
      [...document.querySelectorAll<HTMLElement>('.oc-contests-layout > button:not([hidden])')].map(
        ({ textContent }) => textContent,
      );
    const ahead = '<tr data-contestid="1"><td class="state"><span class="countdown">01:00:00</span></td></tr>';
    const past = '<tr data-contestid="2"><td class="state"></td></tr>';

    it.each([
      ['four contests that have not ended', ahead.repeat(4), ['Lineup', 'Board', 'Table']],
      ['four past contests', past.repeat(4), ['Lineup', 'Grid', 'Table']],
      ['both', ahead + past.repeat(3), ['Lineup', 'Table']],
      ['one to three contests in any state', ahead + past, ['Lineup', 'Board', 'Table']],
    ])('offers only the layouts that can draw %s', async (_, rows, expected) => {
      page(rows);
      startContestsLayoutController('/contests');
      document.body.append(contestsLayoutSwitch());
      await vi.waitFor(() => {
        expect(offered()).toEqual(expected);
      });
    });

    it('draws Lineup in place of Grid during a round, keeps the choice, and the arrows pass Grid', async () => {
      await saveSettings({ contestsLayout: 'grid' });
      page(ahead);
      startContestsLayoutController('/contests');
      const group = contestsLayoutSwitch();
      document.body.append(group);
      await vi.waitFor(() => {
        expect(offered()).not.toContain('Grid');
      });
      expect(contestsLayout()).toBe('lineup');
      expect((await getSettings()).contestsLayout).toBe('grid');
      expect(group.querySelector('[aria-checked="true"]')?.textContent).toBe('Lineup');
      group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      expect(contestsLayout()).toBe('table');
      group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      expect(contestsLayout()).toBe('board');
    });

    it('takes a list that has contests ahead as one of two while the past contests have not arrived', () => {
      const listOf = (row: string): Element => {
        document.body.innerHTML = `<div class="contestList"><div class="datatable"><table>${row}</table></div><script type="x"></script></div>`;
        return document.querySelector('table') as Element;
      };
      const running =
        '<tr data-contestid="3"><td><a class="red-link" href="/contest/3">Enter</a></td><td class="state"><span class="countdown">01:00:00</span></td></tr>';
      const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
      expect(isOnlyContestList(listOf(ahead))).toBe(false);
      expect(isOnlyContestList(listOf(running))).toBe(true);
      state.mockReturnValue('interactive');
      expect(isOnlyContestList(listOf(ahead))).toBe(true);
      state.mockRestore();
    });
  });
});
