import { typedAddress } from '@/core/markdown-editor/link-text';
import { isGymContest } from '@/platforms/codeforces/submission-summary';

/** What a tag such as `[problem:1139D]` can name. */
export type TagKind = 'user' | 'submission' | 'problem' | 'contest' | 'standings';

/** One tag: `[kind:value]`. */
export interface CodeforcesTag {
  readonly kind: TagKind;
  readonly value: string;
}

interface TagWords {
  readonly label: string;
  readonly field: string;
  readonly example: string;
  readonly accepts: (value: string) => boolean;
  /** What to say when the value is not accepted. */
  readonly wrong: string;
}

const HOST = /^(?:(?:www|m\d+|mirror)\.)?codeforces\.com$/;
const PATHS: readonly (readonly [TagKind, RegExp])[] = [
  ['submission', /^\/(?:contest|gym)\/\d+\/submission\/(\d+)\/?$/],
  ['submission', /^\/problemset\/submission\/\d+\/(\d+)\/?$/],
  ['problem', /^\/contest\/(\d+)\/problem\/([A-Za-z]\d*)\/?$/],
  ['problem', /^\/problemset\/problem\/(\d+)\/([A-Za-z]\d*)\/?$/],
  ['standings', /^\/contest\/(\d+)\/standings(?:\/|$)/],
  ['contest', /^\/contest\/(\d+)\/?$/],
  ['user', /^\/profile\/([\w.-]+)\/?$/],
];

const matches =
  (pattern: RegExp) =>
  (value: string): boolean =>
    pattern.test(value);

/** The words and the check for each kind of tag. */
export const TAG_KINDS: Readonly<Record<TagKind, TagWords>> = {
  user: {
    label: 'User',
    field: 'Handle',
    example: 'mira_dp',
    accepts: matches(/^[\w.-]{2,24}$/),
    wrong: 'A handle has letters, numbers, dots, _ and -.',
  },
  submission: {
    label: 'Submission',
    field: 'Submission number or address',
    example: '401003535',
    accepts: matches(/^\d+$/),
    wrong: 'A submission is a number, such as 401003535.',
  },
  problem: {
    label: 'Problem',
    field: 'Problem code or address',
    example: '1139D',
    accepts: matches(/^\d+[A-Za-z]\d*$/),
    wrong: 'A problem is a contest number and a letter, such as 1139D.',
  },
  contest: {
    label: 'Contest',
    field: 'Contest number or address',
    example: '1139',
    accepts: matches(/^\d+$/),
    wrong: 'A contest is a number, such as 1139.',
  },
  standings: {
    label: 'Standings',
    field: 'Contest number or address',
    example: '1139',
    accepts: matches(/^\d+$/),
    wrong: 'Standings need a contest number, such as 1139.',
  },
};

/** The tag for an address of Codeforces, or null. Nobody has proven that tags know the gym, so its pages have none. */
export function codeforcesTag(address: string): CodeforcesTag | null {
  const href = typedAddress(address);
  if (!href) return null;
  const { hostname, pathname } = new URL(href);
  if (!HOST.test(hostname)) return null;
  for (const [kind, pattern] of PATHS) {
    const [, id = '', index = ''] = pattern.exec(pathname) ?? [];
    if (!id) continue;
    const namesContest = kind === 'problem' || kind === 'contest' || kind === 'standings';
    return namesContest && isGymContest(Number(id)) ? null : { kind, value: id + index.toUpperCase() };
  }
  return null;
}

/** What a person typed or pasted in the field of a tag, as the value of that tag. It can still be a wrong one. */
export function tagValue(kind: TagKind, typed: string): string {
  const text = typed.trim();
  const found = codeforcesTag(text);
  if (found?.kind === kind) return found.value;
  const wantsContest = kind === 'contest' || kind === 'standings';
  if (wantsContest && found && found.kind !== 'user' && found.kind !== 'submission')
    return /^\d+/.exec(found.value)?.[0] ?? text;
  if (kind === 'problem')
    return text.replace(
      /^(\d+)[\s/-]*([A-Za-z]\d*)$/,
      (_, contest: string, index: string) => contest + index.toUpperCase(),
    );
  return kind === 'user' ? text.replace(/^@/, '') : text;
}
