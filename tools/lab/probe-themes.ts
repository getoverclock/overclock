import { buildPaletteStylesheet } from '@/platforms/codeforces/themes/palette-css';
import { DERIVED_MIXES, derivedColor, type PaletteTheme } from '@/themes/theme-model';

/**
 * The probe themes: two palettes per mode in which every base role has an unusual color that differs between side
 * A and side B. They exist only in the lab runner, which injects them as CSS variables over a pinned real theme, so
 * no build of the extension ever contains them. A visual that looks the same under A and B does not come from the
 * theme.
 */
export type ProbeSide = 'a' | 'b';
export type ProbeMode = 'light' | 'dark';

const meta = { author: 'lab', source: 'tools/lab/probe-themes.ts', license: 'MIT' } as const;

export const PROBE_THEMES: Readonly<Record<ProbeMode, Readonly<Record<ProbeSide, PaletteTheme>>>> = {
  light: {
    a: {
      id: 'probe-a-light',
      name: 'Probe A light',
      kind: 'light',
      ...meta,
      colors: {
        bg: '#eef7d0',
        surface: '#fbfde8',
        text: '#1f1033',
        text2: '#3d2a52',
        text3: '#4f3d63',
        line: '#c9d98a',
        accent: '#b0127a',
        onAccent: '#ffffff',
        link: '#8a0f9e',
        ok: '#0b6e4f',
        bad: '#b3261e',
        warn: '#8a5a00',
        comment: '#5f5a2a',
        keyword: '#a3125a',
        string: '#0f5c2e',
        number: '#7a3d00',
        function: '#3b2a99',
        type: '#6b4a00',
      },
    },
    b: {
      id: 'probe-b-light',
      name: 'Probe B light',
      kind: 'light',
      ...meta,
      colors: {
        bg: '#e3f1fb',
        surface: '#fff0f6',
        text: '#002b2b',
        text2: '#18403f',
        text3: '#2d5352',
        line: '#f1b6cf',
        accent: '#006d8f',
        onAccent: '#fff3d6',
        link: '#00579e',
        ok: '#3d6e00',
        bad: '#a0004d',
        warn: '#9a3c00',
        comment: '#3f5f7a',
        keyword: '#004f9e',
        string: '#7a0050',
        number: '#00635a',
        function: '#8a3000',
        type: '#00587a',
      },
    },
  },
  dark: {
    a: {
      id: 'probe-a-dark',
      name: 'Probe A dark',
      kind: 'dark',
      ...meta,
      colors: {
        bg: '#1a0d24',
        surface: '#26143a',
        text: '#f5e9c8',
        text2: '#e2cfa3',
        text3: '#c7b283',
        line: '#4a2d63',
        accent: '#ffb020',
        onAccent: '#1a0d24',
        link: '#ffc46b',
        ok: '#7fe07a',
        bad: '#ff8fa3',
        warn: '#ffd75e',
        comment: '#b9a37a',
        keyword: '#ff9e64',
        string: '#c3f07a',
        number: '#ffd0a0',
        function: '#f0a0ff',
        type: '#ffe08a',
      },
    },
    b: {
      id: 'probe-b-dark',
      name: 'Probe B dark',
      kind: 'dark',
      ...meta,
      colors: {
        bg: '#08201c',
        surface: '#0e2e28',
        text: '#d8f3ff',
        text2: '#b0dbe8',
        text3: '#8fc0cf',
        line: '#1f5247',
        accent: '#2fd6c3',
        onAccent: '#08201c',
        link: '#7fdcff',
        ok: '#a6e22e',
        bad: '#ff6f91',
        warn: '#f6c177',
        comment: '#7fa9b5',
        keyword: '#79e0ff',
        string: '#ffb3d9',
        number: '#b8f2a0',
        function: '#9fb8ff',
        type: '#ffd27a',
      },
    },
  },
};

/**
 * The real theme each probe side is pinned to. The sides use different real themes, so colors that scripts take
 * from the theme registry (rank colors) also differ between A and B.
 */
export const PROBE_BASES: Readonly<Record<ProbeMode, Readonly<Record<ProbeSide, string>>>> = {
  light: { a: 'overclock-light', b: 'github-light' },
  dark: { a: 'overclock-dark', b: 'github-dark' },
};

const DERIVED_TOKEN_NAMES: Readonly<Record<keyof typeof DERIVED_MIXES, string>> = {
  surface2: '--site-surface-2',
  hover: '--site-hover',
  pressed: '--site-pressed',
  lineStrong: '--site-line-strong',
  accentSoft: '--site-accent-soft',
  accentText: '--site-accent-text',
  okSoft: '--site-ok-soft',
  badSoft: '--site-bad-soft',
  warnSoft: '--site-warn-soft',
};

/** The declarations the real generator writes for one theme, plus every derived role, each as `name: value`. */
function probeDeclarations(theme: PaletteTheme): string[] {
  const css = buildPaletteStylesheet([theme]);
  const body = /\{([^}]*)\}/.exec(css)?.[1] ?? '';
  const generated = body
    .split('\n')
    .map((line) => line.trim().replace(/;$/, ''))
    .filter((line) => line.includes(':') && !line.startsWith('--oc-theme-'));
  const derived = (Object.keys(DERIVED_MIXES) as (keyof typeof DERIVED_MIXES)[]).map(
    (name) => `${DERIVED_TOKEN_NAMES[name]}: ${derivedColor(theme, name)}`,
  );
  return [...generated, ...derived];
}

/**
 * The stylesheet a lab browser injects for one probe side: the side's light and dark palettes, keyed by the mode
 * the pinned real theme sets, every declaration `!important` so it wins over the real theme's values.
 */
export function probeStylesheet(side: ProbeSide): string {
  return (['light', 'dark'] as const)
    .map((mode) => {
      const lines = probeDeclarations(PROBE_THEMES[mode][side]).map((line) => `  ${line} !important;`);
      return `html[data-oc-theme][data-oc-mode='${mode}'] {\n${lines.join('\n')}\n}`;
    })
    .join('\n');
}
