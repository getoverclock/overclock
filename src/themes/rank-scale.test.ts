import { contrast, luminance, toOklch } from './color';
import { PALETTE_THEMES } from './palette-themes';
import { RANK_BAND_LIMIT, RANK_NEIGHBOUR_DISTANCE, RANK_ORDER, rankScale } from './rank-scale';

/** The design mock's own page and surface, and the values its rank-scale tool prints for them. */
const MOCK = {
  light: {
    backgrounds: ['#fafaf8', '#ffffff'],
    srgb: {
      gray: '#5e5a53',
      green: '#158218',
      cyan: '#0a7d7b',
      blue: '#2760f5',
      violet: '#bf11cb',
      orange: '#b8570b',
      red: '#d70128',
      first: '#1c1a19',
    },
    p3: {
      gray: 'color(display-p3 0.3657 0.3550 0.3297)',
      green: 'color(display-p3 0.1822 0.5157 0.0820)',
      cyan: 'color(display-p3 0.0737 0.4991 0.4932)',
      blue: 'color(display-p3 0.1963 0.3601 0.9563)',
      violet: 'color(display-p3 0.7017 0.0653 0.7925)',
      orange: 'color(display-p3 0.6976 0.3408 0.0404)',
      red: 'color(display-p3 0.8054 0.0318 0.1499)',
      first: 'color(display-p3 0.1076 0.1034 0.0970)',
    },
  },
  dark: {
    backgrounds: ['#0f0d0c', '#161513'],
    srgb: {
      gray: '#adaaa5',
      green: '#59c466',
      cyan: '#53c0bd',
      blue: '#7daafd',
      violet: '#df89ed',
      orange: '#e99d47',
      red: '#fe7c75',
      first: '#f7f7f5',
    },
    p3: {
      gray: 'color(display-p3 0.6767 0.6687 0.6499)',
      green: 'color(display-p3 0.4057 0.7761 0.3831)',
      cyan: 'color(display-p3 0.3594 0.7605 0.7508)',
      blue: 'color(display-p3 0.5159 0.6593 0.9883)',
      violet: 'color(display-p3 0.8485 0.5264 0.9391)',
      orange: 'color(display-p3 0.9009 0.6111 0.2507)',
      red: 'color(display-p3 0.9825 0.4682 0.4312)',
      first: 'color(display-p3 0.9692 0.9671 0.9620)',
    },
  },
} as const;

const KINDS = ['light', 'dark'] as const;
const MOCK_NAMES = [...RANK_ORDER, 'first'] as const;

/** Linear sRGB channels of a `color(display-p3 r g b)` value; a channel outside 0 to 1 is outside sRGB. */
function p3ToLinearSrgb(value: string): [number, number, number] {
  const [r = 0, g = 0, b = 0] = (/display-p3 ([\d.]+) ([\d.]+) ([\d.]+)/.exec(value) ?? []).slice(1).map((v) => {
    const c = Number(v);
    return c <= 0.040_45 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return [
    1.224_940_1 * r - 0.224_940_4 * g,
    -0.042_056_9 * r + 1.042_057_1 * g,
    -0.019_637_6 * r - 0.078_636_1 * g + 1.098_273_5 * b,
  ];
}

function p3Contrast(value: string, background: string): number {
  const [r, g, b] = p3ToLinearSrgb(value);
  const [hi, lo] = [0.2126 * r + 0.7152 * g + 0.0722 * b, luminance(background)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

/** OKLCH hue in degrees of a `color(display-p3 r g b)` value. */
function p3Hue(value: string): number {
  const [r, g, b] = p3ToLinearSrgb(value);
  const l = Math.cbrt(0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b);
  const m = Math.cbrt(0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b);
  const s = Math.cbrt(0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b);
  const A = 1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s;
  const B = 0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s;
  return (Math.atan2(B, A) * 180) / Math.PI;
}

const hueOf = (hex: string): number => (toOklch(hex)[2] * 180) / Math.PI;
const hueGap = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

function oklabDistance(a: string, b: string): number {
  const [[l1, c1, h1], [l2, c2, h2]] = [toOklch(a), toOklch(b)];
  return Math.hypot(l1 - l2, c1 * Math.cos(h1) - c2 * Math.cos(h2), c1 * Math.sin(h1) - c2 * Math.sin(h2));
}

describe('rankScale on the design mock backgrounds', () => {
  it.each(KINDS)('%s: returns the mock scale exactly, in sRGB and in Display P3', (kind) => {
    const { shift, colors } = rankScale(kind, MOCK[kind].backgrounds);
    expect(shift).toBe(0);
    for (const name of MOCK_NAMES) {
      expect([name, colors[name].srgb]).toEqual([name, MOCK[kind].srgb[name]]);
      expect([name, colors[name].p3]).toEqual([name, MOCK[kind].p3[name]]);
    }
  });
});

describe('rankScale for every built-in theme', () => {
  const themes = PALETTE_THEMES.map((theme) => [theme.id, theme] as const);

  it('covers the 33 built-in themes', () => {
    expect(themes).toHaveLength(33);
  });

  it.each(themes)('%s: every member reaches 4.5:1 on the page and the surface, in sRGB and in P3', (_, theme) => {
    const backgrounds = [theme.colors.bg, theme.colors.surface];
    for (const [name, { srgb, p3 }] of Object.entries(rankScale(theme.kind, backgrounds).colors))
      for (const bg of backgrounds) {
        expect([name, contrast(srgb, bg) >= 4.5]).toEqual([name, true]);
        expect([name, p3Contrast(p3, bg) >= 4.5]).toEqual([name, true]);
      }
  });

  it.each(themes)('%s: the coloured ranks sit in one contrast band', (_, theme) => {
    const { colors } = rankScale(theme.kind, [theme.colors.bg, theme.colors.surface]);
    const ratios = RANK_ORDER.slice(1).map((name) => contrast(colors[name].srgb, theme.colors.surface));
    expect(Math.max(...ratios) / Math.min(...ratios)).toBeLessThanOrEqual(RANK_BAND_LIMIT[theme.kind]);
  });

  it.each(themes)('%s: neighbours in rank order stay 0.1 apart in OKLab', (_, theme) => {
    const { colors } = rankScale(theme.kind, [theme.colors.bg, theme.colors.surface]);
    for (const [i, name] of RANK_ORDER.slice(0, -1).entries()) {
      const next = RANK_ORDER[i + 1] ?? name;
      const distance = oklabDistance(colors[name].srgb, colors[next].srgb);
      expect([name, next, distance >= RANK_NEIGHBOUR_DISTANCE]).toEqual([name, next, true]);
    }
  });

  it.each(themes)('%s: every rank keeps the reference hue, so no value was clipped at the gamut edge', (_, theme) => {
    const { colors } = rankScale(theme.kind, [theme.colors.bg, theme.colors.surface]);
    for (const name of RANK_ORDER.slice(1)) {
      const reference = hueOf(MOCK[theme.kind].srgb[name]);
      expect([name, hueGap(hueOf(colors[name].srgb), reference) < 2]).toEqual([name, true]);
      expect([name, hueGap(p3Hue(colors[name].p3), reference) < 2]).toEqual([name, true]);
    }
  });

  it('gives Overclock Dark and Overclock Light the mock scale exactly', () => {
    for (const kind of ['dark', 'light'] as const) {
      const theme = PALETTE_THEMES.find((t) => t.id === `overclock-${kind}`);
      if (!theme) throw new Error(`missing overclock-${kind}`);
      const scale = rankScale(kind, [theme.colors.bg, theme.colors.surface]);
      expect([kind, scale.shift]).toEqual([kind, 0]);
      for (const name of MOCK_NAMES)
        expect([kind, name, scale.colors[name]]).toEqual([
          kind,
          name,
          { srgb: MOCK[kind].srgb[name], p3: MOCK[kind].p3[name] },
        ]);
    }
  });

  it('moves a scale as one set when a dark surface is light', () => {
    const { shift, colors } = rankScale('dark', ['#2e3440', '#3b4252']);
    expect(shift).toBeGreaterThan(0);
    expect(toOklch(colors.green.srgb)[0]).toBeGreaterThan(toOklch(MOCK.dark.srgb.green)[0]);
  });
});
