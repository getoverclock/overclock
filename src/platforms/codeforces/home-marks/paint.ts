import type { MarkColor } from '@/themes/home-marks';
import type { RankScaleName } from '@/themes/rank-scale';

import type { HomeMarkDrawing, HomeMarkForm, HomeMarkForms, HomeMarkRequest } from './drawing';

/** The rank whose colour each of the ten letters of "Codeforces" takes in Ranks, Newbie to Legendary Grandmaster. */
export const RANK_OF_LETTER: readonly RankScaleName[] = [
  'gray',
  'green',
  'cyan',
  'blue',
  'violet',
  'orange',
  'orange',
  'red',
  'red',
  'legendary',
];

/** How much of the warm role each letter takes in Sunset, in percent; the rest is the accent. */
export const WARM_SHARES: readonly number[] = [0, 11, 22, 33, 44, 55, 66, 77, 88, 99];

/** The size of the form for a low and for a high bar, against the drawing for a bar of 36 to 54 px. */
const ZOOM_OF_FORM: Readonly<Record<HomeMarkForm, number>> = { s: 0.82, m: 1, l: 1.28 };

const ACCENT = 'var(--site-accent-text)';

/**
 * Each theme says how much of its text ink Ranks and Sunset need to read on the bar (`preset-contrast.ts`). At 100% the
 * mark is plain, so a theme where no share helps draws it plain with the same markup.
 */
const deepened = (color: string, preset: 'rank' | 'warm'): string =>
  `color-mix(in oklab,${color},var(--site-text) var(--oc-mark-deepen-${preset},0%))`;

const warmStop = (share: number): string =>
  deepened(share === 0 ? ACCENT : `color-mix(in oklch,${ACCENT},var(--site-warn) ${String(share)}%)`, 'warm');

/** The colours of a preset: of the whole mark, of its symbol and of letter `n` from 1; null where it inherits. */
export function wholeMarkColor(color: MarkColor): string | null {
  return color === 'accent' ? ACCENT : null;
}

/** `letter` says beside which letter a symbol stands, because Sunset runs over the symbols too. */
export function symbolColor(color: MarkColor, letter = 1): string | null {
  return color === 'signal' ? ACCENT : color === 'warm' ? letterColor(color, letter) : null;
}

export function letterColor(color: MarkColor, letter: number): string | null {
  if (color === 'rank') return deepened(`var(--oc-rank-${RANK_OF_LETTER[letter - 1] ?? 'gray'})`, 'rank');
  return color === 'warm' ? warmStop(WARM_SHARES[letter - 1] ?? 0) : null;
}

/** The finished mark that `wanted` names, out of its two forms. */
export function finishDrawing(wanted: HomeMarkRequest, forms: HomeMarkForms): HomeMarkDrawing {
  const zoom = ZOOM_OF_FORM[wanted.form];
  const full = paintMark(forms.m, wanted.color);
  return {
    mark: wanted.mark,
    color: wanted.color,
    form: wanted.form,
    ink: wholeMarkColor(wanted.color),
    full: zoom === 1 ? full : `<span class="oc-home-mark__ink" style="zoom:${String(zoom)}">${full}</span>`,
    short: paintMark(forms.short, wanted.color),
  };
}

/**
 * The markup of a drawing with the colours of a preset on its letters and its symbol. A mark of a material computes its
 * tones from the property `--c` of each letter, and has a colour there for Plain too.
 */
export function paintMark(html: string, color: MarkColor): string {
  return html.replaceAll(/<[a-zA-Z]+ [^>]*data-[ls]="[^>]*>/g, (tag) => {
    const [marker = '', kind, place] = / data-([ls])="(\d*)"/.exec(tag) ?? [];
    const bare = tag.replace(marker, '');
    if (color === 'plain') return bare;
    const letter = Number(place) || 1;
    const own = kind === 's' ? symbolColor(color, letter) : letterColor(color, letter);
    if (bare.includes(' style="--c:')) return bare.replace(/--c:[^;"]*/, `--c:${own ?? wholeMarkColor(color) ?? ''}`);
    if (own === null) return bare;
    if (bare.includes(' style="color:')) return bare.replace(/color:[^;"]*/, `color:${own}`);
    return bare.includes(' style="')
      ? bare.replace(' style="', ` style="color:${own};`)
      : bare.replace(/^<[a-zA-Z]+/, (start) => `${start} style="color:${own}"`);
  });
}
