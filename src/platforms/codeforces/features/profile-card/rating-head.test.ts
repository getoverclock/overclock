import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { GraphContest } from '@/platforms/codeforces/rating-graph/model';
import { getSettings, saveSettings } from '@/settings/settings';

import { graphViewSwitch, ratingHead } from './rating-head';

const history = (rated: number, unrated = 0): GraphContest[] =>
  Array.from({ length: rated + unrated }, (_, i) => ({
    time: i,
    rating: 1000,
    change: 0,
    place: i < rated ? 5 : -1,
    name: '',
    url: '',
    rated: i < rated,
  }));

beforeEach(() => {
  fakeBrowser.reset();
  localStorage.clear();
  document.documentElement.dataset.ocDs = 'overclock';
});

describe('the title row of the rating graph', () => {
  it.each([
    [0, []],
    [4, []],
    [5, ['All time', 'By contest']],
    [40, ['All time', 'By contest']],
    [41, ['All time', 'Last 40']],
  ])('has for %i rated contests the views %j', (rated, names) => {
    const labels = graphViewSwitch(history(rated, 9)).flatMap((node) => [...node.querySelectorAll('button')]);
    expect(labels.map((button) => button.textContent)).toEqual(names);
  });

  it('saves the chosen view, and opens with it from the first paint', async () => {
    const pressed = (node: Element | undefined): string | null | undefined =>
      node?.querySelector('[aria-pressed="true"]')?.textContent;
    const [views] = graphViewSwitch(history(60));
    expect(pressed(views)).toBe('All time');
    views?.querySelectorAll('button')[1]?.click();
    expect(pressed(views)).toBe('Last 40');
    await vi.waitFor(async () => {
      expect((await getSettings()).ratingGraphView).toBe('recent');
    });
    localStorage.setItem('oc-profile-layout', 'standard|recent||||');
    expect(pressed(graphViewSwitch(history(60))[0])).toBe('Last 40');
    await saveSettings({ ratingGraphView: 'all' });
    await vi.waitFor(() => {
      expect(pressed(views)).toBe('All time');
    });
  });

  it('sends the form of Codeforces from the switch and from the menu of a phone', () => {
    document.body.innerHTML =
      '<form><select><option value="rated" selected>Only rated</option><option value="all">All</option></select></form>';
    const select = document.querySelector('select');
    const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => undefined);
    const head = ratingHead(select);
    const buttons = [...head.querySelectorAll('button')];
    expect(buttons.map((button) => button.textContent)).toEqual(['Rated', 'With unrated']);
    buttons[0]?.click();
    expect(submit).not.toHaveBeenCalled();
    buttons[1]?.click();
    expect(select?.value).toBe('all');
    const menu = head.querySelector('select');
    if (!menu) throw new Error('no menu');
    menu.value = 'rated';
    menu.dispatchEvent(new Event('change'));
    expect(select?.value).toBe('rated');
    expect(submit).toHaveBeenCalledTimes(2);
    submit.mockRestore();
  });
});
