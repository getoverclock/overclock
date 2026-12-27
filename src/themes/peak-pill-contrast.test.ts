import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { themeRankColors } from '@/platforms/codeforces/ranks';

import { contrast, mix, mixOklab } from './color';
import { PALETTE_THEMES } from './palette-themes';
import { RANK_ORDER } from './rank-scale';

const TEXT_FLOOR = 4.5;

const kit = readFileSync(join(import.meta.dirname, '../platforms/codeforces/skin/kit/table.css'), 'utf8');
const pill = /\n\.oc-list-peak \{([^}]*)\}/u.exec(kit)?.[1] ?? '';
const fill = Number(
  /background: color-mix\(in srgb, var\(--oc-list-rank\) (\d+)%, var\(--site-bg\)\)/u.exec(pill)?.[1],
);
const ink = Number(
  /\bcolor: color-mix\(in oklab, var\(--oc-list-rank\) (\d+)%, var\(--oc-color-end\)\)/u.exec(pill)?.[1],
);

describe('the contrast of the peak rating in the rating lists', () => {
  it.each(PALETTE_THEMES.map((theme) => [theme.id, theme] as const))('%s', (_, theme) => {
    const colors = themeRankColors(theme);
    const stronger = theme.kind === 'dark' ? '#ffffff' : '#000000';
    const faults = RANK_ORDER.flatMap((rank) => {
      const { srgb } = colors[rank];
      const ratio = contrast(mixOklab(srgb, ink, stronger), mix(srgb, fill, theme.colors.bg));
      return ratio >= TEXT_FLOOR ? [] : [`${rank}: ${ratio.toFixed(2)}`];
    });
    expect(faults).toEqual([]);
  });
});
