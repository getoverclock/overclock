import { svg, type SvgAttributes } from '@/core/dom/create-element';

const ICON_ATTRIBUTES: SvgAttributes = {
  viewBox: '0 0 24 24',
  width: 16,
  height: 16,
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
};

export function refreshIcon(): SVGSVGElement {
  return svg('svg', ICON_ATTRIBUTES, [
    svg('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' }),
    svg('path', { d: 'M21 3v6h-6' }),
  ]);
}

export function shuffleIcon(): SVGSVGElement {
  return svg('svg', ICON_ATTRIBUTES, [
    svg('path', { d: 'M16 3h5v5' }),
    svg('path', { d: 'M4 20 21 3' }),
    svg('path', { d: 'M21 16v5h-5' }),
    svg('path', { d: 'M15 15l6 6' }),
    svg('path', { d: 'M4 4l5 5' }),
  ]);
}

/** Six dots: the handle that moves a row. */
export function gripIcon(): SVGSVGElement {
  return svg(
    'svg',
    { viewBox: '0 0 16 16', width: 16, height: 16, fill: 'currentColor', 'aria-hidden': 'true' },
    [4, 8, 12].flatMap((cy) => [5.5, 10.5].map((cx) => svg('circle', { cx, cy, r: 1.25 }))),
  );
}

export function lockIcon(): SVGSVGElement {
  return svg('svg', { ...ICON_ATTRIBUTES, width: 14, height: 14, 'aria-hidden': 'true' }, [
    svg('path', { d: 'M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z' }),
    svg('path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' }),
  ]);
}

/** A chevron pointing right: the row opens a picker. */
export function openIcon(): SVGSVGElement {
  return svg(
    'svg',
    { ...ICON_ATTRIBUTES, width: 14, height: 14, 'aria-hidden': 'true' },
    svg('path', { d: 'm9 6 6 6-6 6' }),
  );
}

/** A chevron pointing up or down. */
export function chevronIcon(up: boolean): SVGSVGElement {
  return svg('svg', ICON_ATTRIBUTES, svg('path', { d: up ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6' }));
}
