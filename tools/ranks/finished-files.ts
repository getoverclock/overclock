import { draw as drawDeep } from './drawings/depth.mjs';
import { draw as drawTourist } from './drawings/tourist-depth.mjs';
import { withPlainColors } from './plain-colors';

export const RANKS = [
  'unrated',
  'newbie',
  'pupil',
  'specialist',
  'expert',
  'candidate-master',
  'master',
  'international-master',
  'grandmaster',
  'international-grandmaster',
  'legendary-grandmaster',
  'tourist',
] as const;

/** A size inside each range of `rankEmblem()`. From 64 the programs draw with depth, under it flat. */
export const SIZES = { full: 512, compact: 44, mini: 24 } as const;

/** The colours of `site-tokens.css`: `--oc-emblem-*` and `--oc-rank-unrated` of each page tone. */
const COLORS = {
  dark: {
    gray: '#808080',
    green: '#049503',
    cyan: '#03a89e',
    blue: '#1c59fe',
    violet: '#b413c4',
    orange: '#ff8c00',
    red: '#f00',
    unrated: '#9aa0a6',
  },
  light: {
    gray: '#808080',
    green: '#008000',
    cyan: '#03a89e',
    blue: '#00f',
    violet: '#a0a',
    orange: '#ff8c00',
    red: '#f00',
    unrated: '#6b7280',
  },
} as const;

type Tone = keyof typeof COLORS;

function tonesOf(svg: string, tone: Tone): Map<string, string> {
  const { unrated, ...ranks } = COLORS[tone];
  const tones = new Map<string, string>([
    ['--oc-rank-unrated', unrated],
    ['--oc-emblem-light', '#fff'],
    ['--oc-emblem-deep', '#000'],
    ...Object.entries(ranks).map(([name, hex]) => [`--oc-emblem-${name}`, hex] as const),
  ]);
  const root = /^<svg[^>]* style="([^"]*)"/.exec(svg)?.[1] ?? '';
  for (const [, name = '', value = ''] of root.matchAll(/(--[\w-]+):([^;]+)/g)) tones.set(name, value);
  return tones;
}

/** Short ids, counted from the start of the file. The programs count over all drawings of one run. */
function withShortIds(svg: string): string {
  const ids = new Map([...svg.matchAll(/ id="([^"]+)"/g)].map(([, id = ''], i) => [id, `${i.toString(36)}_`]));
  return svg.replace(/( id="|url\(#|href="#)([^")]+)/g, (all, before: string, id: string) => {
    const short = ids.get(id);
    return short ? before + short : all;
  });
}

/** Style as attributes, which are shorter. A `transform` stays: as an attribute it takes no units. */
function withAttributes(tag: string): string {
  const style = / style="([^"]*)"/.exec(tag);
  if (!style || style[1]?.includes('transform')) return tag;
  const parts = (style[1] ?? '').split(';').map((part) => part.split(':'));
  let bare = tag.replace(style[0], '');
  for (const [name = ''] of parts) bare = bare.replace(new RegExp(` ${name}="[^"]*"`), '');
  return bare.replace(/\/?>$/, (end) => parts.map(([name = '', value = '']) => ` ${name}="${value}"`).join('') + end);
}

function finished(svg: string, form: string, tone: Tone): string {
  const drawing = svg
    .replace(/^<svg[^>]*>/, (root) =>
      root
        .replace(/ style="[^"]*"| aria-hidden="true"| overflow="visible"/g, '')
        .replace(/ viewBox="[^"]*" width="[^"]*" height="[^"]*"/, ' viewBox="-4 -4 136 136" width="136" height="136"'),
    )
    // The rank up scene moves the parts of a full drawing by these names.
    .replace(form === 'full' ? / data-(?!part=|root=)[\w-]+="[^"]*"/g : / data-[\w-]+="[^"]*"/g, '');
  return `${withShortIds(withPlainColors(drawing, tonesOf(svg, tone))).replace(/<[a-zA-Z][^>]*>/g, withAttributes)}\n`;
}

/** Every file of `public/ranks/` by name, drawn anew. */
export function rankFiles(): Map<string, string> {
  const files = new Map<string, string>();
  for (const rank of RANKS)
    for (const [form, size] of Object.entries(SIZES))
      for (const tone of ['dark', 'light'] as const) {
        const svg =
          rank === 'tourist'
            ? drawTourist('legendary-grandmaster', form === 'full' ? 136 : size, { theme: tone })
            : drawDeep(rank, size, { theme: tone });
        files.set(`${rank}-${form}-${tone}.svg`, finished(svg, form, tone));
      }
  return files;
}
