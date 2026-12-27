import {
  BAR_STYLE_GROUPS,
  BAR_STYLES,
  barAttributes,
  type BarStyle,
  barStyleFile,
  DEFAULT_BAR_STYLE,
  DEFAULT_TOP_BAR,
  isDefaultTopBar,
  normalizeBarStyle,
  normalizeTopBar,
  TAB_LIGHTS,
} from './bar-styles';

const styles: readonly BarStyle[] = BAR_STYLES;

describe('the list of top bar styles', () => {
  it('holds each style once, with a group of the picker and a short line on who it is for', () => {
    expect(new Set(styles.map(({ id }) => id)).size).toBe(styles.length);
    const groups = BAR_STYLE_GROUPS.map(({ id }) => id);
    for (const style of styles) {
      expect(style.id).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
      expect(groups).toContain(style.group);
      expect(style.bestFor.split(' ').length).toBeLessThanOrEqual(6);
      for (const reason of Object.values(style.refuses ?? {})) expect(reason).toMatch(/\.$/);
    }
  });

  it('gives every style but the default, which is in the kit, a stylesheet of its own', () => {
    expect(barStyleFile(DEFAULT_BAR_STYLE)).toBeNull();
    expect(barStyleFile('underline')).toBe('skin/bar-underline.css');
  });
});

describe('normalizeTopBar', () => {
  it.each([undefined, null, 5, 'dock', {}, { style: 'gone', labels: 'huge', sticky: 'no', accent: 1 }])(
    'reads %j as the default',
    (stored) => {
      expect(normalizeTopBar(stored)).toEqual(DEFAULT_TOP_BAR);
      expect(isDefaultTopBar(normalizeTopBar(stored))).toBe(true);
    },
  );

  it('keeps the known values beside an unknown style, and drops unknown keys', () => {
    expect(normalizeTopBar({ style: 'gone', labels: 'icons', sticky: false, accent: 'neutral', extra: 1 })).toEqual({
      style: DEFAULT_BAR_STYLE,
      labels: 'icons',
      sticky: 'never',
      accent: 'neutral',
      light: 'spot',
      rating: true,
      homeMark: 'default',
      homeMarkColor: 'plain',
    });
    expect(normalizeTopBar({ rating: false }).rating).toBe(false);
    expect(normalizeBarStyle('gone')).toBe(DEFAULT_BAR_STYLE);
  });

  it('starts with Spot, keeps every light of the list and reads an unknown one as Spot', () => {
    expect(DEFAULT_TOP_BAR.light).toBe('spot');
    for (const { id } of TAB_LIGHTS) expect(normalizeTopBar({ light: id }).light).toBe(id);
    expect(normalizeTopBar({ light: 'laser' }).light).toBe('spot');
  });
});

describe('when the bar stays in view', () => {
  it('reads the former switch: off stays off, and on was the default and nobody asked for it', () => {
    expect(normalizeTopBar({ sticky: false }).sticky).toBe('never');
    expect(normalizeTopBar({ sticky: true }).sticky).toBe('tall');
  });

  it.each([
    ['tall', null],
    ['always', 'always'],
    ['never', 'off'],
  ] as const)('writes %s as %j', (sticky, attribute) => {
    expect(normalizeTopBar({ sticky }).sticky).toBe(sticky);
    expect(barAttributes({ ...DEFAULT_TOP_BAR, sticky })['data-oc-bar-sticky']).toBe(attribute);
  });
});

describe('barAttributes', () => {
  it('names only the style, its light and the home mark for a default choice', () => {
    expect(barAttributes(DEFAULT_TOP_BAR)).toEqual({
      'data-oc-bar': 'dock',
      'data-oc-bar-labels': null,
      'data-oc-bar-sticky': null,
      'data-oc-bar-accent': null,
      'data-oc-bar-light': 'spot',
      'data-oc-bar-mark': 'logo-sponsor',
      'data-oc-bar-mark-color': null,
    });
  });

  it('writes the options the style takes and leaves out one that it refuses', () => {
    expect(
      barAttributes({
        style: 'dock',
        labels: 'icons',
        sticky: 'never',
        accent: 'neutral',
        light: 'halo',
        rating: true,
        homeMark: 'neon',
        homeMarkColor: 'rank',
      }),
    ).toEqual({
      'data-oc-bar': 'dock',
      'data-oc-bar-labels': 'icons',
      'data-oc-bar-sticky': 'off',
      'data-oc-bar-accent': null,
      'data-oc-bar-light': 'halo',
      'data-oc-bar-mark': 'neon',
      'data-oc-bar-mark-color': 'rank',
    });
  });
});
