import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { contrast, fromOklch, luminance, mix, parseHex, toOklch } from '@/themes/color';
import { PALETTE_THEMES } from '@/themes/palette-themes';
import { RANK_BAND_LIMIT, RANK_ORDER } from '@/themes/rank-scale';

import {
  displayRankColors,
  PROBLEM_RATINGS,
  RANK_BAND_COLORS,
  rankColor,
  rankOf,
  rankTints,
  themeRankColors,
} from './ranks';
import { GRAPH_RANKS, rankAt } from './rating-graph/model';

describe('rankOf', () => {
  it.each([
    [0, 'Newbie'],
    [1199, 'Newbie'],
    [1200, 'Pupil'],
    [1899, 'Expert'],
    [2400, 'Grandmaster'],
    [3800, 'Legendary Grandmaster'],
  ])('puts %i in %s', (rating, title) => {
    expect(rankOf(rating).title).toBe(title);
  });

  it('agrees with the rating graph on every threshold and title, in the official colors', () => {
    const officialColors = [
      '#808080',
      '#008000',
      '#03a89e',
      '#0000ff',
      '#aa00aa',
      '#ff8c00',
      '#ff8c00',
      '#ff0000',
      '#ff0000',
      '#aa0000',
    ];
    expect(GRAPH_RANKS.map((rank) => rankOf(rank.min))).toEqual(
      GRAPH_RANKS.map((rank, i) => ({ minRating: rank.min, title: rank.title, color: officialColors[i] })),
    );
    for (const rank of GRAPH_RANKS.slice(1)) expect(rankOf(rank.min - 1).title).toBe(rankAt(rank.min - 1).title);
  });
});

describe('rankColor', () => {
  afterEach(() => {
    document.documentElement.dataset.ocMode = 'light';
  });

  it('uses a shade of the rank hue that reaches 4.5:1 on light pages, and a lighter one in dark themes', () => {
    expect(rankColor(1500)).toBe('#02766f');
    expect(rankColor(1700)).toBe('#0000ff');
    expect(rankColor(0)).toBe('#6b7280');
    document.documentElement.dataset.ocMode = 'dark';
    expect(rankColor(1500)).toBe('#2dd4bf');
    expect(rankColor(0)).toBe('#9aa0a6');
  });
});

describe('rank tokens', () => {
  afterEach(() => {
    document.documentElement.dataset.ocMode = 'light';
  });

  // One rating per rank token; the CSS rank rules and rankColor must give the same color.
  const ratingsByToken = {
    gray: 1000,
    green: 1300,
    cyan: 1500,
    blue: 1700,
    violet: 2000,
    orange: 2200,
    red: 2500,
    legendary: 3100,
    unrated: 0,
  };

  const siteTokens = readFileSync(join(import.meta.dirname, 'themes/site-tokens.css'), 'utf8');

  // Stylelint writes `#00f` for `#0000ff`.
  const longHex = (hex: string): string => '#' + (hex.length === 3 ? hex.replace(/./g, '$&$&') : hex);

  function tokens(selector: string): Record<string, string> {
    const block = new RegExp(`^${selector.replaceAll('.', '\\.')} \\{([^}]*)\\}`, 'm').exec(siteTokens)?.[1] ?? '';
    return Object.fromEntries(
      [...block.matchAll(/--oc-rank-([a-z]+): #([0-9a-f]{3,6});/g)].map((m): [string, string] => [
        m[1] ?? '',
        longHex(m[2] ?? ''),
      ]),
    );
  }

  it.each([
    ['html', false],
    ['html.oc-ui-dark', true],
  ])('match rankColor in %s', (selector, dark) => {
    document.documentElement.dataset.ocMode = dark ? 'dark' : 'light';
    const css = tokens(selector);
    for (const [token, rating] of Object.entries(ratingsByToken))
      expect([token, rankColor(rating)]).toEqual([token, css[token]]);
  });
});

/** WCAG luminance of a `color(display-p3 r g b)` value. */
function p3Luminance(value: string): number {
  const [r = 0, g = 0, b = 0] = (/display-p3 ([\d.]+) ([\d.]+) ([\d.]+)/.exec(value) ?? []).slice(1).map((v) => {
    const c = Number(v);
    return c <= 0.040_45 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.228_974_6 * r + 0.691_738_5 * g + 0.079_286_9 * b;
}

describe('palette theme rank colors', () => {
  afterEach(() => {
    delete document.documentElement.dataset.ocTheme;
    delete document.documentElement.dataset.ocVivid;
  });

  it.each(PALETTE_THEMES.map((t) => [t.id, t] as const))(
    '%s: every rank reaches 4.5:1 on the page and the surface, in sRGB and in Display P3',
    (_, theme) => {
      for (const { srgb, p3 } of Object.values(themeRankColors(theme)))
        for (const bg of [theme.colors.bg, theme.colors.surface]) {
          expect(contrast(srgb, bg)).toBeGreaterThanOrEqual(4.5);
          const [hi, lo] = [p3Luminance(p3), luminance(bg)].sort((x, y) => y - x) as [number, number];
          expect((hi + 0.05) / (lo + 0.05)).toBeGreaterThanOrEqual(4.49);
        }
    },
  );

  it.each(PALETTE_THEMES.map((t) => [t.id, t] as const))(
    '%s: the coloured ranks share one visual weight and keep their hue family',
    (_, theme) => {
      const colors = themeRankColors(theme);
      const ratios = RANK_ORDER.slice(1).map((token) => contrast(colors[token].srgb, theme.colors.surface));
      expect(Math.max(...ratios) / Math.min(...ratios)).toBeLessThanOrEqual(RANK_BAND_LIMIT[theme.kind]);
      const [r, g, b] = parseHex(colors.green.srgb);
      expect(g).toBeGreaterThan(Math.max(r, b));
      const [r2, g2, b2] = parseHex(colors.blue.srgb);
      expect(b2).toBeGreaterThan(Math.max(r2, g2));
      const [r3, g3, b3] = parseHex(colors.orange.srgb);
      expect(r3 > g3 && g3 > b3).toBe(true);
    },
  );

  it("lists the ranks, the legendary first letter, and the two colors of Overclock's own components", () => {
    const [theme] = PALETTE_THEMES;
    if (!theme) throw new Error('no themes');
    expect(Object.keys(themeRankColors(theme))).toEqual([...RANK_ORDER, 'first', 'legendary', 'unrated']);
  });

  it('follows the active palette theme, and uses Display P3 only when vivid colors are on', () => {
    const dark = PALETTE_THEMES.find((t) => t.id === 'overclock-dark');
    if (!dark) throw new Error('missing Overclock Dark');
    document.documentElement.dataset.ocTheme = 'overclock-dark';
    expect(rankColor(1500)).toBe(themeRankColors(dark).cyan.srgb);
    const query = vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    expect(rankColor(1500)).toBe(themeRankColors(dark).cyan.srgb);
    document.documentElement.dataset.ocVivid = '';
    expect(rankColor(1500)).toBe(themeRankColors(dark).cyan.p3);
    query.mockRestore();
  });
});

/** The dark themes with the lightest surfaces. */
const RED_LIST = [
  'ayu-mirage',
  'catppuccin-frappe',
  'dracula',
  'eighties',
  'everforest-dark',
  'github-dark-dimmed',
  'gruvbox-dark',
  'kanagawa',
  'lamplight',
  'material-palenight',
  'nord',
  'one-dark',
];

describe('display rank colors', () => {
  it.each(PALETTE_THEMES.map((t) => [t.id, t.colors] as const))(
    '%s: reach 3:1 on the page, the surface and every tint of the profile head, which stays a tint',
    (_, { bg, surface }) => {
      const faults = Object.entries(displayRankColors(bg, surface)).flatMap(([rank, color]) =>
        [bg, surface]
          .filter((ground) => contrast(color, ground) < 3)
          .map((ground) => `${rank} ${color} has ${contrast(color, ground).toFixed(2)}:1 on ${ground}`),
      );
      for (const { band, tint, glow, onTint, onGlow } of rankTints(bg, surface)) {
        if (onTint < 3) faults.push(`${band} has ${onTint.toFixed(2)}:1 on its tint ${tint}`);
        if (onGlow < 3) faults.push(`${band} has ${onGlow.toFixed(2)}:1 on its glow ${glow}`);
        const [, plain] = toOklch(mix(RANK_BAND_COLORS[band] ?? '', 14, surface));
        const [, chroma] = toOklch(tint);
        if (chroma < 0.8 * plain)
          faults.push(`${band} tint ${tint} has chroma ${chroma.toFixed(3)} of ${plain.toFixed(3)}`);
      }
      expect(faults).toEqual([]);
    },
  );

  it('tint the head in the band colors of site-tokens.css', () => {
    const css = readFileSync(join(import.meta.dirname, 'themes/site-tokens.css'), 'utf8');
    for (const [band, color] of Object.entries(RANK_BAND_COLORS)) {
      const hex = new RegExp(`--oc-rank-${band}-band: #([0-9a-f]+);`).exec(css)?.[1] ?? '';
      expect(`#${hex.length === 3 ? hex.replace(/./g, '$&$&') : hex}`).toBe(color);
    }
  });

  /** Dark themes where 4.5:1 would cost a rank over 20% of its chroma, so it stops at 3:1 or more. */
  const BELOW_AA: Readonly<Record<string, readonly string[] | 'every dark theme'>> = {
    blue: 'every dark theme',
    red: RED_LIST,
    legendary: RED_LIST,
    violet: ['nord'],
  };

  it.each(PALETTE_THEMES.filter((t) => t.kind === 'dark').map((t) => [t.id, t] as const))(
    '%s: large ranks are vivid: the official hue, at least 80%% of its chroma, and 4.5:1 or a listed exception',
    (id, theme) => {
      const { bg, surface } = theme.colors;
      const official = {
        gray: '#808080',
        green: '#008000',
        cyan: '#03a89e',
        blue: '#0000ff',
        violet: '#aa00aa',
        orange: '#ff8c00',
        red: '#ff0000',
        legendary: '#aa0000',
      };
      const display = displayRankColors(bg, surface);
      const faults: string[] = [];
      for (const rank of Object.keys(official) as (keyof typeof official)[]) {
        const color = display[rank];
        const [lightness, chroma, hue] = toOklch(color);
        const [, ownChroma, ownHue] = toOklch(official[rank]);
        if (ownChroma > 0.01) {
          const turn = Math.abs(((((hue - ownHue) * 180) / Math.PI + 540) % 360) - 180);
          if (turn > 6) faults.push(`${rank} ${color} is ${turn.toFixed(1)} degrees from ${official[rank]}`);
          const [, most] = toOklch(fromOklch([lightness, 0.4, ownHue]));
          if (chroma < 0.8 * most)
            faults.push(`${rank} ${color} has ${Math.round((100 * chroma) / most)}% of its chroma`);
        }
        const ratio = Math.min(contrast(color, bg), contrast(color, surface));
        const listed = BELOW_AA[rank] === 'every dark theme' || Boolean(BELOW_AA[rank]?.includes(id));
        if (ratio < (listed ? 3 : 4.5)) faults.push(`${rank} ${color} has ${ratio.toFixed(2)}:1`);
        if (listed && ratio >= 4.5) faults.push(`${rank} ${color} has ${ratio.toFixed(2)}:1 and needs no exception`);
        if (color === themeRankColors(theme)[rank].srgb) faults.push(`${rank} ${color} is the shade of small text`);
      }
      expect(faults).toEqual([]);
    },
  );

  it('are the values site-tokens.css gives Classic, and a dark look without a palette theme', () => {
    const css = readFileSync(join(import.meta.dirname, 'themes/site-tokens.css'), 'utf8');
    const valuesOf = (selector: string): Record<string, string> => {
      const block = new RegExp(`^${selector.replace('.', '\\.')} \\{([^}]*)\\}`, 'm').exec(css)?.[1] ?? '';
      return Object.fromEntries(
        [...block.matchAll(/--oc-rank-display-([a-z]+): #([0-9a-f]+);/g)].map(([, name = '', hex = '']) => [
          name,
          `#${hex.length === 3 ? hex.replace(/./g, '$&$&') : hex}`,
        ]),
      );
    };
    const dark = PALETTE_THEMES.find((t) => t.id === 'overclock-dark');
    if (!dark) throw new Error('missing Overclock Dark');
    const light = valuesOf('html');
    expect(light).toEqual(displayRankColors('#ffffff', '#ffffff'));
    expect({ ...light, ...valuesOf('html.oc-ui-dark') }).toEqual(
      displayRankColors(dark.colors.bg, dark.colors.surface),
    );
  });

  it("keep Codeforces' own red in Overclock Dark and Light", () => {
    for (const id of ['overclock-dark', 'overclock-light']) {
      const theme = PALETTE_THEMES.find((t) => t.id === id);
      if (!theme) throw new Error(`missing ${id}`);
      expect(displayRankColors(theme.colors.bg, theme.colors.surface).red).toBe('#ff0000');
    }
  });
});

describe('PROBLEM_RATINGS', () => {
  it('runs from 800 to 3500 in steps of 100', () => {
    expect(PROBLEM_RATINGS[0]).toBe(800);
    expect(PROBLEM_RATINGS.at(-1)).toBe(3500);
    expect(PROBLEM_RATINGS).toHaveLength(28);
  });
});
