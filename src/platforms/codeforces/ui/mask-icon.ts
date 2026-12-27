import { el } from '@/core/dom/create-element';

const MARKUP = {
  open: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-linecap='round' stroke-linejoin='round'",
  close: '</svg>',
};

/**
 * A line icon as a mask on a span, from paths on a 24 px grid. An `svg` element must never stand in a form of
 * Codeforces: its script splits the class of every element there as text, which throws on an `svg` and stops a Post
 * that succeeded from loading the page.
 */
export function maskIcon(paths: readonly string[], className: string, size = 16): HTMLElement {
  const lines = paths.map((path) => `<path d='${path}'/>`).join('');
  const markup = `${MARKUP.open} stroke-width='${String((1.5 * 24) / size)}'>${lines}${MARKUP.close}`;
  return el('span', {
    class: className,
    'aria-hidden': 'true',
    style: {
      width: `${String(size)}px`,
      height: `${String(size)}px`,
      maskImage: `url("data:image/svg+xml,${encodeURIComponent(markup)}")`,
    },
  });
}
