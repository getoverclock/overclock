import { rememberContestPage } from './api/queries';
import { parseProblemRoute } from './page-routes';
import { columnCell } from './table-columns';

/** One problem of a contest: its index and its name, which may be empty. */
export interface ContestProblem {
  readonly index: string;
  readonly name: string;
}

const CONTEST_PATH = /^(?:\/group\/[^/]+)?\/(contest|gym)\/(\d+)(\/?$|\/)/;

/** The problems that a contest's own page lists, in its order. */
export function listedContestProblems(page: ParentNode): ContestProblem[] {
  return [...page.querySelectorAll('table.problems tr')].flatMap((row) => {
    const link = row.querySelector('td.id a');
    const href = link?.getAttribute('href');
    const route = href ? parseProblemRoute(new URL(href, 'https://codeforces.com').pathname) : null;
    const index = route?.index ?? link?.textContent.trim();
    if (!index) return [];
    return [{ index, name: columnCell(row, 'name')?.querySelector('a')?.textContent.trim() ?? '' }];
  });
}

/**
 * Keeps the name of the contest, and its problems when `page` is the contest's own page. `path` is the address `page`
 * came from. Codeforces gives neither to an extension in another way for a private gym or a mashup, and only a part of
 * the problems for a round that shares some with another round. Never rejects, so it cannot stop what read the page.
 */
export async function rememberContestOfPage(page: ParentNode, path: string): Promise<void> {
  const [, kind, id, rest] = CONTEST_PATH.exec(path) ?? [];
  if (!kind || !id) return;
  const link = page.querySelector('#sidebar .rtable th a[href]');
  const isOfThisContest = link?.getAttribute('href')?.endsWith(`/${kind}/${id}`) === true;
  await rememberContestPage({
    contestId: Number(id),
    name: isOfThisContest ? link.textContent.trim() : '',
    problems: /^\/?$/.test(rest ?? '') ? listedContestProblems(page) : [],
  }).catch(() => undefined);
}
