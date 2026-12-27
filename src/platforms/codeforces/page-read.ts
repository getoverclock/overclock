import { OutsideTextError } from '@/core/features/error-log';

import { askCodeforces, type PageRequest } from './request-pace';

/**
 * Reads a Codeforces page with the user's session and rejects unless it is the page asked for: answered with 200, not
 * redirected to another address (Codeforces may drop the query of the same one), and holding `marker`, a piece of markup that page always has. Codeforces' bot protection answers a
 * request without its clearance cookie with a challenge page ("Just a moment"), so the cookies must go along, and a
 * challenge, sign in or error page must never read as a page that lists nobody. A page that takes too long rejects too.
 */
export function readCodeforcesPage(path: string, marker: string, request: PageRequest): Promise<string> {
  return askCodeforces(path, request, (response) => pageOf(path, marker, response));
}

async function pageOf(path: string, marker: string, response: Response): Promise<string> {
  const asked = new URL(path, location.origin).pathname;
  const isElsewhere = response.redirected && (!response.url || new URL(response.url).pathname !== asked);
  if (response.status !== 200 || isElsewhere) {
    throw new OutsideTextError(`${path} answered ${String(response.status)}${isElsewhere ? ' after a redirect' : ''}`);
  }
  const html = await response.text();
  if (!html.includes(marker)) throw new OutsideTextError(`${path} did not answer with its own page`);
  return html;
}
