import { svg } from '@/core/dom/create-element';

/** Lucide icon paths (ISC license) of what the editor draws. */
export const ICONS = {
  copy: [
    'M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z',
    'M4 16a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2',
  ],
  done: ['M20 6 9 17l-5-5'],
  link: [
    'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71',
    'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  ],
  open: ['M7 17 17 7', 'M8 7h9v9'],
  play: ['M8 5.5v13l10.5-6.5z'],
  video: ['M5 5h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z', 'M10 9v6l5-3z'],
  problem: [
    'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
    'M14 2v6h6',
    'm10 12.5-2 2.5 2 2.5',
    'm14 12.5 2 2.5-2 2.5',
  ],
  contest: [
    'M6 9H4.5a2.5 2.5 0 0 1 0-5H6',
    'M18 9h1.5a2.5 2.5 0 0 0 0-5H18',
    'M8 21h8',
    'M12 15v6',
    'M18 3H6v6a6 6 0 0 0 12 0z',
  ],
  submission: ['m18 16 4-4-4-4', 'm6 8-4 4 4 4', 'm14.5 4-5 16'],
  post: ['M21 6H3', 'M15 12H3', 'M17 18H3'],
  person: ['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],
  plus: ['M5 12h14', 'M12 5v14'],
  minus: ['M5 12h14'],
  remove: ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'],
} as const satisfies Record<string, readonly string[]>;
export type EditorIcon = keyof typeof ICONS;

/** A line icon `size` pixels wide; its line is 1.5 px at every size. */
export function strokeIcon(paths: readonly string[], size = 16): SVGSVGElement {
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
      'aria-hidden': 'true',
    },
    paths.map((d) => svg('path', { d })),
  );
}
