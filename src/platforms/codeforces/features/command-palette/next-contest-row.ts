import { isRatedFor } from '@/platforms/codeforces/contest-name';
import { registeredContests } from '@/platforms/codeforces/my-contests';

import { nextContestHref, pickNextContest, shortContestName } from './next-contest';
import type { PaletteData } from './palette-data';
import type { PaletteItem } from './palette-list';

/** The next contest. Without one the row stays in its place, says why, and opens the contests. */
export function nextContestRow(data: PaletteData): PaletteItem {
  const next = pickNextContest(data.upcoming, data.ownRating);
  if (!next) {
    const isLoading = !data.upcoming && !data.failed?.has('upcoming');
    return {
      kind: 'Next contest',
      title: 'Next contest',
      sub: isLoading
        ? 'Looking for it\u2026'
        : data.upcoming
          ? 'None is planned. Open the contests'
          : 'Codeforces did not answer. Open the contests',
      href: '/contests',
      ...(isLoading && { loading: true }),
    };
  }
  const runs = next[2] * 1000 <= Date.now();
  return {
    kind: runs ? 'Running now' : 'Next contest',
    title: shortContestName(next[1]),
    ...(runs ? {} : { start: next[2] }),
    sub: registeredContests().has(next[0])
      ? `You are registered \u00b7 ${runs ? 'Enter' : 'Open'}`
      : data.ownRating === null
        ? 'Register'
        : isRatedFor(next[1], data.ownRating)
          ? 'Rated for you \u00b7 Register'
          : 'Not rated for you \u00b7 Register',
    href: nextContestHref(next),
    altHref: '/contests',
  };
}
