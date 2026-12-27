import { shortcutKeys } from '@/core/dom/keyboard';
import { formatDate } from '@/core/format/time';
import { problemUrl } from '@/platforms/codeforces/problem-url';
import { isGymContest } from '@/platforms/codeforces/submission-summary';

import { type PaletteData, problemItem } from './palette-data';
import type { PaletteItem } from './palette-list';

/** The path of an address of Codeforces, or a path of the kind its pages have. */
const ADDRESS =
  /^(?:(?:https?:\/\/)?(?:(?:www|m\d|mirror)\.)?codeforces\.com(?<path>\/\S*)?|(?<bare>\/(?:contest|gym|problemset|profile|blog|group|contests|submissions)\/\S+))$/i;
const PROBLEM_PATH =
  /^\/(?:problemset\/problem|(?:contest|gym)(?=\/\d+\/problem))\/(\d+)\/(?:problem\/)?([A-Za-z]\d?)$/;
const PROBLEM_ID = /^#?(?:(?:cf|codeforces|problem|gym|contest)\s*)?(\d{1,6})\s*[/-]?\s*([A-Za-z]\d?)$/i;
const CONTEST_ID = /^#?(?:(c|contest|gym|cf|codeforces)\s*)?(\d{1,6})$/i;

export const contestHref = (id: number): string => `/${isGymContest(id) ? 'gym' : 'contest'}/${String(id)}`;

const contestName = ({ contests }: PaletteData, id: number): string | undefined =>
  contests && Object.hasOwn(contests, id) ? contests[id]?.[2] : undefined;

/** False for a contest id that cannot be one: 0, or a number that the list of all contests does not hold. */
const mayBeContest = (data: PaletteData, id: number): boolean =>
  id > 0 && (isGymContest(id) || !data.contests || contestName(data, id) !== undefined);

function contestTitle(data: PaletteData, id: number): string {
  return contestName(data, id) ?? `${isGymContest(id) ? 'Gym' : 'Contest'} ${String(id)}`;
}

/** The page of a pasted address, as the problem or the contest it names; null for any other text. */
export function addressItems(data: PaletteData, query: string): PaletteItem[] | null {
  const { path, bare } = ADDRESS.exec(query)?.groups ?? {};
  const address = path ?? bare ?? (ADDRESS.test(query) ? '/' : undefined);
  // An address of two slashes leads to another site.
  if (!address || address.startsWith('//')) return null;
  const page = address.replace(/[?#].*$/, '').replace(/\/$/, '');
  const [, problemContest = '', index = ''] = PROBLEM_PATH.exec(page) ?? [];
  const key = `${problemContest}${index.toUpperCase()}`;
  const problem = key ? data.problems?.find((known) => known.key === key) : undefined;
  if (problem) return [{ ...problemItem(data, problem), href: address }];
  const contest = Number(/^\/(?:contest|gym)\/(\d+)$/.exec(page)?.[1] ?? 0);
  if (contest)
    return [{ kind: 'Contest', title: contestTitle(data, contest), sub: `#${String(contest)}`, href: address }];
  return [{ kind: 'Go to', title: key ? `Problem ${key}` : page || '/', sub: 'Open this address', href: address }];
}

/** The problem and the contest of an id such as 2294A, 2294/A, CF2294A or a gym's 106905A; null for any other text. */
export function problemIdItems(data: PaletteData, query: string): PaletteItem[] | null {
  const [, digits = '', letter = ''] = PROBLEM_ID.exec(query) ?? [];
  const contestId = Number(digits);
  if (!letter || !mayBeContest(data, contestId)) return null;
  const index = letter.toUpperCase();
  const key = `${String(contestId)}${index}`;
  const problem = data.problems?.find((known) => known.key === key);
  // "1e9" is no problem: the list holds the problems of contest 1, and E9 is not one of them.
  const isOther = !problem && /\d/.test(index) && data.problems?.some((known) => known.contestId === contestId);
  if (isOther) return null;
  return [
    problem
      ? problemItem(data, problem)
      : {
          kind: 'Problem',
          title: `Problem ${key}`,
          sub: key,
          href: problemUrl({ contestId, index, problemsetName: undefined }),
        },
    { kind: 'Contest', title: contestTitle(data, contestId), sub: 'Problems', href: contestHref(contestId) },
  ];
}

function contestRow(id: number, name: string, by: string): PaletteItem {
  const href = contestHref(id);
  return {
    kind: 'Contest',
    title: name,
    sub: by,
    href,
    shiftHref: `${href}/standings`,
    altHref: `${href}/standings/friends/true`,
  };
}

/** The rounds with a typed number, then the contest with that id; null for a text that is no number. */
export function contestIdItems(data: PaletteData, query: string): PaletteItem[] | null {
  const digits = CONTEST_ID.exec(query)?.[2];
  if (!digits) return null;
  const id = Number(digits);
  const contests = Object.entries(data.contests ?? {});
  const rounds = contests
    .filter(([known, contest]) => Number(known) !== id && new RegExp(`\\bRound\\s+${digits}\\b`).test(contest[2]))
    .sort((a, b) => b[1][1] - a[1][1])
    .slice(0, 3)
    .map(([known, contest]) => contestRow(Number(known), contest[2], `#${known} · ${formatDate(contest[1])}`));
  const own = mayBeContest(data, id) ? [contestRow(id, contestTitle(data, id), `id ${digits}`)] : [];
  if (rounds.length + own.length === 0) {
    const newest = contests.reduce((last, [known]) => Math.max(last, Number(known)), 0);
    const title =
      id > newest ? `No contest ${digits} yet. The newest is ${String(newest)}` : `No contest has the id ${digits}`;
    return [{ info: true, kind: 'Contest', title }];
  }
  return [
    ...rounds,
    ...own,
    {
      info: true,
      kind: 'Contest',
      hint: true,
      title: '',
      keys: [
        shortcutKeys('Enter').join(' '),
        'problems',
        shortcutKeys('Shift-Enter').join(' '),
        'standings',
        shortcutKeys('Alt-Enter').join(' '),
        'friends',
      ],
    },
  ];
}
