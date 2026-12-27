import { timeAgo } from '@/core/format/time';
import { profilePath } from '@/platforms/codeforces/components/user-handle/user-handle';
import { problemUrl } from '@/platforms/codeforces/problem-url';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';

import { problemItem, type ResultContext } from './palette-data';
import type { PaletteItem } from './palette-list';

const loadingRow = (kind: string, what: string): PaletteItem => ({
  info: true,
  kind,
  title: `Loading ${what}…`,
  loading: true,
});

/** The rows for "t": the plan of today. */
export function todayItems(context: ResultContext): PaletteItem[] {
  const { data, handle } = context;
  const kind = 'Today';
  if (!handle) return [{ info: true, kind, title: 'Sign in to Codeforces to get a plan' }];
  if (data.submissions === 'reading' || !data.savedRead) return [loadingRow(kind, 'your submissions')];
  if (data.submissions === 'none' || !data.ability) {
    return [
      { info: true, kind, title: 'Open your profile once to build the plan' },
      { info: true, kind, title: '', note: 'The profile works out your level and your speed from your submissions.' },
      { kind, title: 'Open my profile', sub: '', href: profilePath(handle) },
    ];
  }
  const plan = data.problems && context.todayPlan();
  if (!plan)
    return data.failed?.has('problems')
      ? [{ info: true, kind, title: 'Codeforces did not send the problems. The next open asks again.' }]
      : [loadingRow(kind, 'the problem list')];
  const showsRatings = data.settings.ratingDisplay === 'shown';
  const done = plan.rows.filter((r) => data.solved.has(r.problem.key)).length;
  const total = showsRatings && plan.total ? `, about ${plan.total} min` : '';
  // The plan's own order, its minutes and words such as "stretch" follow from the ratings.
  const rows = showsRatings ? plan.rows : plan.rows.toSorted((a, b) => a.problem.name.localeCompare(b.problem.name));
  return [
    { info: true, kind, title: `${plan.rows.length} problems${total}. ${done} of ${plan.rows.length} done.`, sub: '' },
    ...rows.map(({ problem, why: savedWhy, chance, minutes }) => {
      const why = data.settings.hideTags
        ? savedWhy.replace(/^.*, your slowest topic$/, 'your slowest topic')
        : savedWhy;
      return {
        ...problemItem(data, problem, kind),
        done: data.solved.has(problem.key),
        sub: problem.key,
        tags: showsRatings
          ? [
              why,
              data.settings.solveChance ? `${Math.round(100 * chance)}% chance` : '',
              minutes ? `about ${minutes} min` : '',
            ].filter(Boolean)
          : null,
      };
    }),
    { info: true, kind, title: '', sub: '', note: 'The plan stays the same until midnight.' },
  ];
}

/** What stands in place of rows that need the user's submissions; null once they are read. */
export function submissionsNote(
  { data, handle }: Pick<ResultContext, 'data' | 'handle'>,
  kind: string,
): PaletteItem[] | null {
  if (!handle) return [{ info: true, kind, title: 'Sign in to Codeforces to see what you solved' }];
  if (data.submissions === 'reading') return [loadingRow(kind, 'your submissions')];
  if (data.submissions === 'ready') return null;
  return [
    { info: true, kind, title: 'Your submissions are not loaded yet' },
    { kind, title: 'Load them on my profile', sub: '', href: `${profilePath(handle)}#oc-sec-upsolve` },
  ];
}

/** The rows for "u": the profile's Upsolve queue. */
export function upsolveItems({ data, handle }: Pick<ResultContext, 'data' | 'handle'>): PaletteItem[] {
  const kind = 'Upsolve';
  if (!handle) return [{ info: true, kind, title: 'Sign in to Codeforces to see the problems you tried' }];
  const unread = submissionsNote({ data, handle }, kind);
  if (unread) return unread;
  const near = data.rating || 1400;
  const distance = (p: ProblemProgress): number => Math.abs((p.rating || near + 500) - near);
  // Nearest first would tell how far each hidden rating is from the user's own.
  const byLevel = data.settings.ratingDisplay === 'shown';
  const list = data.upsolve.toSorted((a, b) => (byLevel ? distance(a) - distance(b) : 0) || b.lastAt - a.lastAt);
  if (!list.length) return [{ info: true, kind, title: 'Nothing to upsolve: every problem you tried is accepted' }];
  return [
    {
      info: true,
      kind,
      title: `${list.length} ${list.length === 1 ? 'problem' : 'problems'} you tried and never solved`,
      sub: byLevel ? 'Nearest your level first' : 'Last tried first',
    },
    ...list.slice(0, 12).map((p) => ({
      kind,
      title: p.name,
      sub: `${p.key} · ${p.tries} ${p.tries === 1 ? 'try' : 'tries'} · ${timeAgo(p.lastAt * 1000)}`,
      rating: p.rating,
      href: problemUrl(p),
      tried: true,
    })),
  ];
}
