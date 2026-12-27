import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import type { Grouping, Sorting } from './model';

/** One line mark for every choice of the toolbar, on a 24 by 24 grid. `rating` is the Ratings icon of the top bar. */
const MARKS = {
  none: 'M4 7h16M4 12h16M4 17h16',
  institute: 'M3.5 9.5 12 4.5l8.5 5zM6 12.5v5M12 12.5v5M18 12.5v5M3.5 20.5h17',
  rank: 'm6 11.5 6-5.500 6 5.500M6 18l6-5.500 6 5.500',
  country:
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.400 2.500 3.600 5.500 3.600 9s-1.200 6.500-3.600 9c-2.400-2.500-3.600-5.500-3.600-9S9.600 5.500 12 3z',
  site: 'M5 4v16M2.500 17.500 5 20l2.500-2.500M10 6h10M10 12h10M10 18h10',
  rating: 'M3 3v16a2 2 0 0 0 2 2h16M7 15l4-5 3 3 5-7',
  handle:
    'M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM15.500 8.500v4.800a2.300 2.300 0 0 0 4.600 0V12a8.100 8.100 0 1 0-3.300 6.500',
  name: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.500 20.500a7.500 7.500 0 0 1 15 0',
  seen: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.500V12l3 2',
  grid: 'M5.500 4h3.500a1.500 1.500 0 0 1 1.500 1.500V9A1.500 1.500 0 0 1 9 10.500H5.500A1.500 1.500 0 0 1 4 9V5.500A1.500 1.500 0 0 1 5.500 4zM15 4h3.500A1.500 1.500 0 0 1 20 5.500V9a1.500 1.500 0 0 1-1.500 1.500H15A1.500 1.500 0 0 1 13.500 9V5.500A1.500 1.500 0 0 1 15 4zM5.500 13.500h3.500a1.500 1.500 0 0 1 1.500 1.500v3.500A1.500 1.500 0 0 1 9 20H5.500A1.500 1.500 0 0 1 4 18.500V15a1.500 1.500 0 0 1 1.500-1.500zM15 13.500h3.500A1.500 1.500 0 0 1 20 15v3.500a1.500 1.500 0 0 1-1.500 1.500H15a1.500 1.500 0 0 1-1.500-1.500V15a1.500 1.500 0 0 1 1.500-1.500z',
  list: 'M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01',
} as const satisfies Record<Grouping | Sorting | 'grid' | 'list', string>;

export type MarkName = keyof typeof MARKS;

const MARK_SIZE = 16;

export function choiceMark(name: MarkName): SVGSVGElement {
  const icon = lineIcon([MARKS[name]], MARK_SIZE);
  icon.dataset.ocFriendsMark = name;
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}
