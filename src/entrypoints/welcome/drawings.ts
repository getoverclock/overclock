import { type Children, svg } from '@/core/dom/create-element';
import type { PaletteTheme } from '@/themes/theme-model';

const line = (paths: readonly string[], className = '', extra: Children = []): SVGElement =>
  svg(
    'svg',
    {
      class: className,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.8,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    },
    [...paths.map((d) => svg('path', { d })), extra],
  );

export const checkIcon = (): SVGElement => line(['m5 12.5 4.5 4.5L19 7.5'], 'tick');
export const backIcon = (): SVGElement => line(['m14 6-6 6 6 6'], 'in');
export const hiddenIcon = (): SVGElement =>
  line([
    'M4 4l16 16M9.9 5.2A10 10 0 0 1 12 5c5.5 0 9 7 9 7a16 16 0 0 1-2.6 3.4M6.5 6.6C4.2 8.2 3 12 3 12s3.5 7 9 7c1.5 0 2.9-.5 4.1-1.2',
  ]);
export const puzzleIcon = (className = ''): SVGElement =>
  line(
    [
      'M9.5 6V5a2.2 2.2 0 0 1 4.4 0v1H18v4.5h1a2.2 2.2 0 0 1 0 4.4h-1V20h-4.6v-1a2 2 0 0 0-4 0v1H5v-4.6h1a2.2 2.2 0 0 0 0-4.4H5V6z',
    ],
    className,
  );
export const pinIcon = (): SVGElement => line(['M9 4h6l-.8 6 3.3 3.5H6.5L9.8 10zM12 13.5V20'], 'in');
export const slidersIcon = (): SVGElement =>
  line(['M4 8h9M19 8h1M4 16h1M11 16h9'], '', [
    svg('circle', { cx: 16, cy: 8, r: 2.5 }),
    svg('circle', { cx: 8, cy: 16, r: 2.5 }),
  ]);

const bar = (x: number, y: number, width: number, height: number, fill: string): SVGElement =>
  svg('rect', { x, y, width, height, rx: height / 2, fill });

function themeMiniature({ colors }: PaletteTheme): SVGElement[] {
  return [
    svg('rect', { width: 76, height: 52, fill: colors.bg }),
    bar(8, 8, 16, 4, colors.text),
    bar(50, 7, 18, 6, colors.line),
    svg('rect', { x: 8, y: 19, width: 60, height: 26, rx: 4, fill: colors.surface, stroke: colors.line }),
    bar(13, 24, 22, 3, colors.text),
    bar(13, 31, 30, 3, colors.text3),
    bar(13, 38, 18, 3, colors.text3),
    svg('rect', { x: 52, y: 35, width: 11, height: 6, rx: 2, fill: colors.accent }),
  ];
}

const CLASSIC_MINIATURE = [
  ['M7 27h41', '#d4edc9', 6],
  ['M7 34h41', '#ffe3e3', 6],
  ['M11 10.5h8M23 10.5h8M35 10.5h8', '#222', 2],
  ['M11 24h14M11 27h20M11 34h16M11 41h22', '#00c', 1.5],
  ['M56 23.5h10', '#3b5998', 2],
] as const;

function classicMiniature(): SVGElement[] {
  const box = (x: number, y: number, width: number, height: number): SVGElement =>
    svg('rect', { x, y, width, height, rx: 2, fill: 'none', stroke: '#b9b9b9' });
  return [
    svg('rect', { width: 76, height: 52, fill: '#fff' }),
    ...CLASSIC_MINIATURE.map(([d, stroke, width]) => svg('path', { d, stroke, 'stroke-width': width })),
    box(6.5, 6.5, 63, 8),
    box(6.5, 19.5, 42, 27),
    box(53.5, 19.5, 16, 13),
  ];
}

/** A small picture of a page: in Classic, in one theme, or in a light and a dark one beside each other. */
export function miniature(themes: readonly PaletteTheme[]): SVGElement {
  const [first, second] = themes;
  return svg(
    'svg',
    { class: 'thumb', viewBox: '0 0 76 52', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' },
    [
      first ? themeMiniature(first) : classicMiniature(),
      second ? svg('g', { class: 'half' }, themeMiniature(second)) : null,
    ],
  );
}

/** The outline of the logo (docs/assets/logo.svg): the ring, the needle, and the point the needle turns on. */
const RING =
  'M823.88 355.20A370 370 0 1 1 660.50 195.89A9.25 9.25 0 0 1 663.52 210.08L532.97 367.55A9.25 9.25 0 0 1 521.85 369.99C488.35 353.92 445.49 349.43 403.59 361.53C361.70 373.63 321.22 402.44 294.04 444.11C266.86 485.78 253.40 540.07 260.22 595.18C267.04 650.30 294.31 705.76 338.77 747.45C383.22 789.14 444.64 816.57 510.46 820.77C576.28 824.96 645.99 805.71 703.31 764.56C760.63 723.42 805.03 660.57 824.57 588.42C844.11 516.27 838.50 435.32 806.67 363.53A9.57 9.57 0 0 1 823.88 355.20Z';
const NEEDLE =
  'M467.98 503.92L836.70 59.16A18.5 18.5 0 0 1 864.03 57.88L966.12 159.97A18.5 18.5 0 0 1 964.84 187.30L520.08 556.02A37 37 0 0 1 467.98 503.92Z';
const [CENTER_X, CENTER_Y] = [496.46, 527.54];
const NEEDLE_ANGLE = -45;

/** Red, green and blue of the ring from its thin start to its wide end, each the four points of a Bezier curve. */
const RING_COLORS = [
  [0, 20, 122, 152],
  [110, 173, 223, 234],
  [50, 18, 0, 0],
] as const;
const SLICES = 120;

function ringColor(at: number): string {
  const rest = 1 - at;
  const parts = RING_COLORS.map(([a, b, c, d]) =>
    Math.round(rest ** 3 * a + 3 * rest ** 2 * at * b + 3 * rest * at ** 2 * c + at ** 3 * d),
  );
  return `rgb(${parts.join(' ')})`;
}

/** One slice of the colour of the ring. It runs on under the next one, so no line shows between them. */
function ringSlice(_: unknown, index: number): SVGElement {
  const angle = (steps: number): number => ((NEEDLE_ANGLE + (steps * 360) / SLICES) * Math.PI) / 180;
  const point = (at: number): string =>
    `${(CENTER_X + 520 * Math.cos(at)).toFixed(1)} ${(CENTER_Y + 520 * Math.sin(at)).toFixed(1)}`;
  const end = Math.min(index + 3, SLICES);
  return svg('path', {
    fill: ringColor(index / (SLICES - 1)),
    d: `M${String(CENTER_X)} ${String(CENTER_Y)}L${point(angle(index))}A520 520 0 0 1 ${point(angle(end))}Z`,
  });
}

/**
 * The logo over the preview, which fills with every step. The ring shows up to the needle, which turns once around;
 * `moveNeedle` places it. A mask cuts the ring beside the needle, so its end has the shape of the logo at every step.
 */
export function drawGauge(gauge: SVGElement): void {
  const needle = (className: string): SVGElement => svg('path', { class: className, d: NEEDLE });
  const disc = (className: string): SVGElement =>
    svg('circle', { class: className, cx: CENTER_X, cy: CENTER_Y, r: 441 });
  const mask = (id: string, shapes: Children): SVGElement =>
    svg('mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 1024, height: 1024 }, shapes);
  gauge.replaceChildren(
    svg('defs', {}, [
      svg('linearGradient', { id: 'g-disc', x2: 0, y2: 1 }, [
        svg('stop', { 'stop-color': '#1f2a23' }),
        svg('stop', { offset: 1, 'stop-color': '#070a08' }),
      ]),
      svg('linearGradient', { id: 'g-edge', x2: 0, y2: 1 }, [
        svg('stop', { 'stop-color': '#93a598' }),
        svg('stop', { offset: 1, 'stop-color': '#4d5a51' }),
      ]),
      svg('linearGradient', { id: 'g-lamp', x1: 0, y1: 1, x2: 1, y2: 0 }, [
        svg('stop', { 'stop-color': '#a2ee00' }),
        svg('stop', { offset: 1, 'stop-color': '#c8ff2a' }),
      ]),
      mask('g-in-disc', disc('g-white')),
      mask('g-in-ring', [
        svg('path', { class: 'g-ring', d: RING }),
        svg('circle', {
          class: 'g-ahead',
          cx: CENTER_X,
          cy: CENTER_Y,
          r: 260,
          pathLength: 100,
          transform: `rotate(${String(NEEDLE_ANGLE)} ${String(CENTER_X)} ${String(CENTER_Y)})`,
        }),
        svg('g', { class: 'g-turn' }, needle('g-gap')),
      ]),
    ]),
    disc('g-disc'),
    svg('g', { mask: 'url(#g-in-disc)' }, needle('g-lit g-halo')),
    disc('g-edge'),
    svg('g', { mask: 'url(#g-in-ring)' }, [
      svg('g', {}, Array.from({ length: SLICES }, ringSlice)),
      needle('g-lit g-shine'),
    ]),
    svg('g', { class: 'g-turn' }, svg('g', { class: 'g-reach' }, [needle('g-unlit'), needle('g-lit g-lamp')])),
  );
}

/** Turns the needle to a step: the last one closes the ring and switches the needle on. */
export function moveNeedle(gauge: SVGElement, step: number, steps: number): void {
  gauge.style.setProperty('--turn', String((step + 1) / steps));
  gauge.classList.toggle('is-lit', step === steps - 1);
}
