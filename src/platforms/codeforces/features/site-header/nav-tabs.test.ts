import { barLayout, moveTabKey, orderTabKeys, OVERCLOCK_BAR_DEFAULT } from './nav-tabs';

const SITE = ['/', '/top', '/contests', '/gyms', '/problemset'];

describe('orderTabKeys', () => {
  it('keeps the site order when the user has not reordered anything', () => {
    expect(orderTabKeys(SITE, [])).toEqual(SITE);
  });

  it('puts the saved order first and appends tabs the site added later', () => {
    expect(orderTabKeys(SITE, ['/problemset', '/'])).toEqual(['/problemset', '/', '/top', '/contests', '/gyms']);
  });

  it('drops saved tabs the site no longer has, and duplicates', () => {
    expect(orderTabKeys(SITE, ['/gone', '/top', '/top'])).toEqual(['/top', '/', '/contests', '/gyms', '/problemset']);
  });
});

describe('moveTabKey', () => {
  it('moves a tab one place up or down', () => {
    expect(moveTabKey(SITE, '/contests', -1)).toEqual(['/', '/contests', '/top', '/gyms', '/problemset']);
    expect(moveTabKey(SITE, '/contests', 1)).toEqual(['/', '/top', '/gyms', '/contests', '/problemset']);
  });

  it('leaves the order alone at either end', () => {
    expect(moveTabKey(SITE, '/', -1)).toEqual(SITE);
    expect(moveTabKey(SITE, '/problemset', 1)).toEqual(SITE);
  });
});

describe('barLayout', () => {
  const { order, hidden } = OVERCLOCK_BAR_DEFAULT;
  const inRow = (layout: { order: readonly string[]; hidden: readonly string[] }): string[] =>
    layout.order.filter((key) => !layout.hidden.includes(key));

  it('gives the Overclock default while the user has arranged nothing', () => {
    expect(barLayout({ order: [], hidden: [] }, order)).toEqual({ order, hidden });
  });

  it('keeps the daily tabs in the bar and the rest in More by default', () => {
    expect(inRow(OVERCLOCK_BAR_DEFAULT)).toEqual([
      '/',
      '/contests',
      '/problemset',
      '#oc-practice',
      '/ratings',
      '/gyms',
      '/edu/courses',
      '/calendar',
    ]);
    expect(hidden).toEqual(['/top', '/groups/my', '/catalog', '/apiHelp', '/help']);
  });

  it('gives a layout that only hides tabs the default order, with those tabs still hidden', () => {
    const site = order.filter((key) => key !== '#oc-practice');
    expect(inRow(barLayout({ order: [], hidden: ['/help', '/apiHelp'] }, site))).toEqual([
      '/',
      '/contests',
      '/problemset',
      '/ratings',
      '/gyms',
      '/edu/courses',
      '/calendar',
    ]);
    expect(inRow(barLayout({ order: [], hidden: ['/calendar', '/gyms'] }, site))).toEqual([
      '/',
      '/contests',
      '/problemset',
      '/ratings',
      '/edu/courses',
    ]);
  });

  it('keeps an order the user saved, with every tab that it names in the row', () => {
    const saved = ['/problemset', '/top', '/', '/help'];
    expect(barLayout({ order: saved, hidden: ['/'] }, ['/', '/top', '/problemset', '/help'])).toEqual({
      order: saved,
      hidden: ['/'],
    });
  });

  it('puts a tab that Codeforces adds later into More, for the default order and for a saved one', () => {
    expect(barLayout({ order: [], hidden: [] }, ['/', '/new', '/contests']).hidden).toEqual(['/new']);
    expect(barLayout({ order: ['/contests', '/'], hidden: [] }, ['/', '/new', '/contests'])).toEqual({
      order: ['/contests', '/', '/new'],
      hidden: ['/new'],
    });
  });
});
