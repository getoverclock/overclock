import { parseProblemRoute } from '@/platforms/codeforces/page-routes';

/** What a hovered link points to, which decides the card kind. */
export type HoverTarget =
  | {
      readonly kind: 'problem';
      readonly contestId: number;
      readonly index: string;
      readonly key: string;
      readonly gym: boolean;
    }
  | { readonly kind: 'contest'; readonly contestId: number }
  | { readonly kind: 'user'; readonly handle: string };

const PROBLEM_PATH = /^\/(problemset\/problem\/\d+|contest\/\d+\/problem|gym\/\d+\/problem)\/[A-Za-z0-9]+\/?$/;
const HANDLE_PATH = /^\/profile\/(?<handle>[\w.-]+)\/?$/;
/** Not `/gym/`: nothing that Overclock reads knows a gym contest, so a card would only repeat the link. */
const CONTEST_PATH = /^\/contest\/(?<contestId>\d+)(?<rest>\/[^?#]*)?$/;
/** Link labels of contest sub pages that are not the contest's name. */
const CONTEST_ACTION_LABEL =
  /^(enter|register|virtual|standings|status|problems|submit|custom|hacks|room|edit|unregister)\b/i;

/**
 * True when a contest sub page link shows the contest name, such as "Codeforces Round 943 (Div. 3)", and not an
 * action label such as "Standings".
 */
export function looksLikeContestName(text: string): boolean {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.length >= 3 && !CONTEST_ACTION_LABEL.test(text.trim());
}

/**
 * The card kind for a link to `url` labelled `text`, or `null` when the link gets no card. `currentPath` is the
 * page the user is on: links back to it get no card.
 */
export function hoverTargetOf(url: URL, text: string, currentPath: string): HoverTarget | null {
  const path = url.pathname;
  if (path.replace(/\/$/, '') === currentPath.replace(/\/$/, '')) return null;
  const handle = HANDLE_PATH.exec(path)?.groups?.handle;
  if (handle) return { kind: 'user', handle };
  const problem = parseProblemRoute(path);
  if (problem) {
    if (!PROBLEM_PATH.test(path)) return null;
    return {
      kind: 'problem',
      contestId: problem.contestId,
      index: problem.index,
      key: problem.key,
      gym: problem.kind === 'gym',
    };
  }
  const contest = CONTEST_PATH.exec(path)?.groups;
  if (!contest) return null;
  const rest = contest.rest ?? '';
  if (rest !== '' && rest !== '/' && !looksLikeContestName(text)) return null;
  return { kind: 'contest', contestId: Number(contest.contestId) };
}

/** A stable id for a target, to tell whether two links open the same card. */
export function targetId(target: HoverTarget): string {
  if (target.kind === 'user') return `user:${target.handle.toLowerCase()}`;
  if (target.kind === 'problem') return `problem:${target.key}`;
  return `contest:${String(target.contestId)}`;
}
