import { el, svg } from '@/core/dom/create-element';

/** A stroked 24 by 24 line icon built from SVG path data, drawn `size` pixels wide with a 1.5 px stroke. */
export function lineIcon(paths: readonly string[], size = 16): SVGSVGElement {
  return svg(
    'svg',
    {
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': (1.5 * 24) / size,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      class: 'oc-ico',
    },
    paths.map((d) => svg('path', { d })),
  );
}

/**
 * A {@link lineIcon} inside a shadow root, for icons inside Codeforces forms: the site script reads `className.split`
 * on every element of `form table`, and an SVG element's `className` is not a string.
 */
export function formSafeLineIcon(paths: readonly string[], size = 16): HTMLElement {
  const host = el('span', { class: 'oc-ico' });
  const icon = lineIcon(paths, size);
  icon.style.display = 'block';
  host.attachShadow({ mode: 'open' }).append(icon);
  return host;
}
