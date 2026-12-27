/**
 * What of a submission from the editor Overclock believes: nothing until it is checked here. The router takes one from
 * every program and every web page.
 */
import { parseProblemRoute, type ProblemRoute } from '@/platforms/codeforces/page-routes';

/** Codeforces' own limit for a source. */
export const MAX_CODE_BYTES = 64 * 1024;
const HOSTS = /^(?:(?:www|m[1-3])\.)?codeforces\.com$/;

/** A submission from the editor that passed the check. */
export interface EditorRequest {
  /** The problem page as a path, built from the parsed address and never copied from the message. */
  readonly path: string;
  /** Problem key, for example `1932C`. */
  readonly key: string;
  readonly code: string;
}

/** The path of the problem page of `route`. */
function problemPath({ kind, contestId, index, basePath }: ProblemRoute): string {
  return kind === 'problemset' ? `/problemset/problem/${String(contestId)}/${index}` : `${basePath}/problem/${index}`;
}

/** The problem a Codeforces address leads to, or null for any other site or page. */
function problemOf(address: unknown): Pick<EditorRequest, 'path' | 'key'> | null {
  if (typeof address !== 'string' || address.length > 500 || !URL.canParse(address)) return null;
  const { protocol, hostname, port, pathname } = new URL(address);
  if (!/^https?:$/.test(protocol) || !HOSTS.test(hostname) || port) return null;
  const route = parseProblemRoute(pathname);
  if (!route) return null;
  const path = problemPath(route);
  // Equal to what was parsed, so nothing after the index and no unusual group name gets through.
  if (path.toLowerCase() !== pathname.replace(/\/$/, '').toLowerCase()) return null;
  return /^\/[\w/-]+$/.test(path) && route.index.length <= 4 ? { path, key: route.key } : null;
}

/** The checked request, or one sentence that says why it is refused. */
export function readEditorRequest(message: unknown): EditorRequest | { readonly refusal: string } {
  const { url, sourceCode } = (typeof message === 'object' && message !== null ? message : {}) as {
    url?: unknown;
    sourceCode?: unknown;
  };
  const problem = problemOf(url);
  if (!problem) return { refusal: 'The file in VS Code does not belong to a problem on codeforces.com.' };
  if (typeof sourceCode !== 'string' || !sourceCode.trim()) return { refusal: `The code for ${problem.key} is empty.` };
  // A text field stores one kind of line end, and the code is compared with what the field holds.
  const code = sourceCode.replace(/\r\n?/g, '\n');
  if (code.length > MAX_CODE_BYTES || new TextEncoder().encode(code).length > MAX_CODE_BYTES)
    return { refusal: `The code for ${problem.key} is over 64 KB, the limit of Codeforces.` };
  return { ...problem, code };
}

/** True when the page at `path` shows the same problem: the problemset and the contest page of one problem count as one. */
export function isPageOfRequest(path: string, request: Pick<EditorRequest, 'path' | 'key'>): boolean {
  const [page, wanted] = [parseProblemRoute(path), parseProblemRoute(request.path)];
  if (!page || !wanted) return false;
  if (page.key !== wanted.key) return false;
  const isPublic = ({ kind }: ProblemRoute): boolean => kind === 'problemset' || kind === 'contest';
  return (isPublic(page) && isPublic(wanted)) || page.basePath === wanted.basePath;
}

/** The language family `code` clearly belongs to, or null when it does not say so clearly. */
function familyOf(code: string): 'C++' | 'Python' | null {
  if (/^[ \t]*#[ \t]*include\b/m.test(code)) return 'C++';
  return /^(?:def \w+\(.*\).*:|from \w+ import |import sys\b)/m.test(code) && !/;[ \t]*$/m.test(code) ? 'Python' : null;
}

/** A sentence for code that clearly belongs to another language than the chosen one, or null. It guesses nothing. */
export function languageDoubt(code: string, language: string): string | null {
  const family = familyOf(code);
  const fits = family === 'C++' ? /\+\+|\bGCC\b/ : /py/i;
  return family === null || fits.test(language) ? null : `This looks like ${family} code.`;
}
