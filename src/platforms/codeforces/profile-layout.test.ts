import { fakeBrowser } from 'wxt/testing/fake-browser';

import { DEFAULT_SETTINGS, saveSettings } from '@/settings/settings';

import {
  ACTIVITY_COLOR_LABELS,
  ACTIVITY_COLORS,
  ACTIVITY_LOOK_LABELS,
  ACTIVITY_LOOKS,
  applyProfileLayout,
  CARD_VARIANT_LABELS,
  CARD_VARIANTS,
  readProfileLayoutCopy,
  rememberProfileLayout,
  startProfileLayoutController,
} from './profile-layout';

const COPY = 'oc-profile-layout';
const DEFAULTS = {
  card: 'standard',
  graph: 'all',
  order: [],
  off: [],
  activity: { look: 'boxes', colour: 'green' },
};
const root = document.documentElement;

const attributes = (): string[] => root.getAttributeNames().filter((name) => name !== 'data-oc-ds');

describe('profile layout', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    sessionStorage.clear();
    location.hash = '';
    for (const name of root.getAttributeNames()) root.removeAttribute(name);
    root.dataset.ocDs = 'overclock';
  });

  it('names every look and every colour of the activity', () => {
    expect(Object.keys(ACTIVITY_LOOK_LABELS)).toEqual([...ACTIVITY_LOOKS]);
    expect(Object.keys(ACTIVITY_COLOR_LABELS)).toEqual([...ACTIVITY_COLORS]);
  });

  it('names every card', () => {
    expect(Object.keys(CARD_VARIANT_LABELS)).toEqual([...CARD_VARIANTS]);
  });

  it('reads the defaults without a copy, and from a copy whose values do not exist', () => {
    expect(readProfileLayoutCopy()).toEqual(DEFAULTS);
    localStorage.setItem(COPY, 'bento|climb|nothing,poster,upsolve|solved');
    expect(readProfileLayoutCopy()).toEqual(DEFAULTS);
    // Compact bands was an option once.
    localStorage.setItem(COPY, 'standard|compact||');
    expect(readProfileLayoutCopy()).toEqual(DEFAULTS);
    localStorage.setItem(COPY, 'standard|bands|||spirals|gold');
    expect(readProfileLayoutCopy()).toEqual(DEFAULTS);
    localStorage.setItem(COPY, '');
    expect(readProfileLayoutCopy()).toEqual(DEFAULTS);
  });

  it('reads the defaults when the site blocks storage', () => {
    const blocked = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readProfileLayoutCopy()).toEqual(DEFAULTS);
    blocked.mockRestore();
  });

  it('remembers the saved layout and forgets it when every value is the default again', () => {
    rememberProfileLayout({
      ...DEFAULT_SETTINGS,
      profileCardVariant: 'quiet',
      ratingGraphView: 'recent',
      profileSectionOrder: ['solved', 'gone', 'rating', 'solved'],
      profileSections: { poster: false, activity: false, solved: false },
      activityColour: 'violet',
    });
    expect(localStorage.getItem(COPY)).toBe('quiet|recent|solved,rating|poster,activity|boxes|violet');
    expect(readProfileLayoutCopy()).toEqual({
      card: 'quiet',
      graph: 'recent',
      order: ['solved', 'rating'],
      off: ['poster', 'activity'],
      activity: { look: 'boxes', colour: 'violet' },
    });
    rememberProfileLayout({ ...DEFAULT_SETTINGS, profileSectionOrder: ['rating', 'activity', 'contests', 'solved'] });
    expect(localStorage.getItem(COPY)).toBeNull();
  });

  it('writes one class and nothing else for the defaults', () => {
    applyProfileLayout(readProfileLayoutCopy());
    expect(root.className).toBe('oc-pc-on');
    expect(attributes()).toEqual(['class']);
  });

  it('writes nothing in Classic', () => {
    delete root.dataset.ocDs;
    applyProfileLayout({ card: 'quiet', graph: 'recent', order: ['solved'], off: ['rating'] });
    expect(attributes()).toEqual([]);
  });

  it('marks a graph, an order and hidden blocks, and removes the marks with the defaults', () => {
    applyProfileLayout({ card: 'standard', graph: 'recent', order: ['solved', 'contests'], off: ['poster', 'rating'] });
    expect(root.classList.contains('oc-pc-on')).toBe(false);
    expect(root.dataset).toMatchObject({ ocGraph: 'recent', ocOff: 'rating' });
    expect(root.hasAttribute('data-oc-po')).toBe(true);
    const place = (id: string): string => root.style.getPropertyValue(`--oc-po-${id}`);
    expect(['solved', 'contests', 'rating', 'activity', 'practice'].map(place)).toEqual(['10', '20', '30', '40', '50']);
    expect(place('upsolve')).toBe('');
    applyProfileLayout(readProfileLayoutCopy());
    for (const name of ['data-oc-graph', 'data-oc-po', 'data-oc-off']) expect(root.hasAttribute(name)).toBe(false);
    expect(place('solved')).toBe('');
  });

  it.each(['form', 'original', 'bands'])('reads the graph %s in the copy of an older version as All time', (graph) => {
    localStorage.setItem(COPY, `standard|${graph}||`);
    expect(readProfileLayoutCopy().graph).toBe('all');
  });

  it('applies the copy at once, then the saved settings, and follows a change', async () => {
    localStorage.setItem(COPY, 'standard|recent||');
    await saveSettings({ ratingGraphView: 'all' });
    startProfileLayoutController();
    expect(root.dataset.ocGraph).toBe('recent');
    await vi.waitFor(() => {
      expect(root.dataset.ocGraph).toBeUndefined();
    });
    await saveSettings({ nativeRatingGraph: true, ratingGraphView: 'recent', profileCardVariant: 'player' });
    expect(root.dataset.ocGraph).toBe('native');
    expect(readProfileLayoutCopy().card).toBe('player');
  });

  it('pins values from the address in development builds', () => {
    location.hash = '#oc-pc=player&oc-graph=native&oc-po=strengths,solved';
    expect(readProfileLayoutCopy()).toMatchObject({
      card: 'player',
      graph: 'native',
      order: ['strengths', 'solved'],
    });
  });
});
