import type { ProfilePanel } from './panel-state';
import { rangePresets, toolbar } from './toolbar';

function panelWithRange(minRating: number, maxRating: number, customRange = false) {
  const saved: Record<string, number>[] = [];
  const panel = {
    handle: 'me',
    viewingSelf: true,
    signedInHandle: 'me',
    settings: { minRating, maxRating, showUnrated: false, compare: false },
    ui: { customRange },
    data: { hist: [{ newRating: 1450 }], myHist: null, sum: null },
    save: (patch: Record<string, number>) => {
      saved.push(patch);
      return Promise.resolve();
    },
    render: () => undefined,
  } as unknown as ProfilePanel;
  const root = document.createElement('div');
  root.append(...toolbar(panel));
  return { root, saved };
}

function pressed(root: HTMLElement): string[] {
  return [...root.querySelectorAll('.oc-segmented button[aria-pressed="true"]')].map((b) => b.textContent);
}

const SHOWN = { ratingDisplay: 'shown' } as const;

describe('rangePresets', () => {
  it('uses whole levels while numbers do not show', () => {
    expect(rangePresets(1890, 1420, false, 'tourist', { ratingDisplay: 'color' })).toEqual([
      ['All', 800, 3500, ''],
      ['800 to 1100', 800, 1100, ''],
      ['Near my level', 1200, 1800, '1200 to 1800'],
      ['1400+', 1400, 3500, ''],
      ['Around tourist', 1600, 2300, '1600 to 2300'],
    ]);
  });

  it('offers ranges around the signed-in user and the viewed profile', () => {
    expect(rangePresets(1890, 1420, false, 'tourist', SHOWN)).toEqual([
      ['All', 800, 3500, ''],
      ['800 to 1200', 800, 1200, ''],
      ['Near my level', 1300, 1600, '1300 to 1600'],
      ['1400+', 1400, 3500, ''],
      ['Around tourist', 1800, 2100, '1800 to 2100'],
    ]);
  });

  it('gives no range twice, since both would show as pressed', () => {
    for (const ratingDisplay of ['shown', 'color', 'hidden'] as const) {
      for (let rating = 100; rating <= 4000; rating += 50) {
        for (const own of [true, false]) {
          const presets = rangePresets(rating, rating, own, 'other', { ratingDisplay });
          const ranges = presets.map(([, low, high]) => `${String(low)}-${String(high)}`);
          expect(new Set(ranges).size, `${String(rating)} ${ratingDisplay}`).toBe(ranges.length);
          expect(presets[0]?.[0]).toBe('All');
        }
      }
    }
    expect(rangePresets(372, 372, true, 'me', SHOWN).map(([label]) => label)).toEqual([
      'All',
      'Near my level',
      '800 to 1200',
    ]);
  });

  it('ends every preset at 3500, the top problem rating the pickers offer', () => {
    expect(rangePresets(3390, 3460, false, 'tourist', SHOWN)).toEqual([
      ['All', 800, 3500, ''],
      ['800 to 1200', 800, 1200, ''],
      ['Around tourist', 3300, 3500, '3300 to 3500'],
      ['Near my level', 3400, 3500, '3400 to 3500'],
      ['3500+', 3500, 3500, ''],
    ]);
    expect(rangePresets(3900, 3900, true, 'me', SHOWN).at(-1)).toEqual(['3500+', 3500, 3500, '']);
  });

  it('keeps only the fixed ranges for unrated users on their own profile', () => {
    expect(rangePresets(0, 0, true, 'me', SHOWN)).toEqual([
      ['All', 800, 3500, ''],
      ['800 to 1200', 800, 1200, ''],
    ]);
  });
});

describe('toolbar range control', () => {
  it('presses the matching preset and hides the rating pickers', () => {
    const { root } = panelWithRange(800, 3500);
    expect(pressed(root)).toEqual(['All']);
    expect(root.querySelectorAll('select.oc-input')).toHaveLength(0);
  });

  it('opens a saved custom range with Custom pressed and both pickers set', () => {
    const { root } = panelWithRange(1100, 1900);
    expect(pressed(root)).toEqual(['Custom']);
    const [low, high] = [...root.querySelectorAll<HTMLSelectElement>('select.oc-input')];
    expect([low?.value, high?.value]).toEqual(['1100', '1900']);
    expect(low?.options).toHaveLength(28);
  });

  it('keeps the lowest rating at or below the highest', () => {
    const { root, saved } = panelWithRange(1100, 1900);
    const [low, high] = [...root.querySelectorAll<HTMLSelectElement>('select.oc-input')];
    low!.value = '2400';
    low!.dispatchEvent(new Event('change'));
    high!.value = '900';
    high!.dispatchEvent(new Event('change'));
    expect(saved).toEqual([
      { minRating: 2400, maxRating: 2400 },
      { maxRating: 900, minRating: 900 },
    ]);
  });

  it('shows a loading block in place of the presets until both ratings are known', () => {
    const panel = {
      handle: 'tourist',
      viewingSelf: false,
      signedInHandle: 'me',
      settings: { minRating: 800, maxRating: 3500, showUnrated: false, compare: false },
      ui: {},
      data: { hist: [{ newRating: 3400 }], sum: null, errors: {} },
    } as unknown as ProfilePanel;
    expect(toolbar(panel).map((node) => node.className)).toEqual(['oc-skeleton oc-range-skel']);
    panel.data.myHist = [];
    expect(toolbar(panel)[0]?.querySelectorAll('button')).toHaveLength(4);
  });

  it('sets the highest picker to 3500 for a saved range that ends above it', () => {
    const { root } = panelWithRange(3300, 3600);
    const [low, high] = [...root.querySelectorAll<HTMLSelectElement>('select.oc-input')];
    expect([low?.value, high?.value]).toEqual(['3300', '3500']);
  });

  it('shows the pickers on a preset range once Custom is pressed', () => {
    const { root } = panelWithRange(800, 3500, true);
    expect(pressed(root)).toEqual(['Custom']);
    expect(root.querySelectorAll('select.oc-input')).toHaveLength(2);
  });
});
