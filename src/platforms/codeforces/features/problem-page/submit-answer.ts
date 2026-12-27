import { parseEduProblemRoute, parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { parseCodeforcesTitleTime } from '@/platforms/codeforces/skin/adapters/codeforces-time';

import { type StopReason, stopReasonOf } from './stopped-request';

const MINUTE_MS = 60_000;

/** One submit, as far as its answer has to be compared with it. */
export interface SentSubmit {
  /** The address the form was sent to. */
  readonly address: string;
  /** Problem key such as `1932C`; empty when the submit page does not name the problem. */
  readonly key: string;
  readonly handle: string;
  /** Submissions that were known before this one. */
  readonly knownIds: ReadonlySet<string>;
}

/** What the answer to a submit proves. `unknown`: Codeforces may have the code, and the answer does not say. */
export type SubmitAnswer =
  | { readonly kind: 'accepted'; readonly id: string }
  | { readonly kind: 'refused'; readonly status: number; readonly reason?: string }
  | { readonly kind: 'stopped'; readonly reason: StopReason; readonly status: number }
  | { readonly kind: 'unknown'; readonly status: number };

const pathOf = (address: string): string => (URL.canParse(address) ? new URL(address).pathname : '');

const wallMinutes = (element: Element | null): number | null => {
  const time = parseCodeforcesTitleTime(element?.textContent.trim() ?? '');
  return time && time.getTime() / MINUTE_MS;
};

/** The rows of "My submissions" that can be this submit: of this person and problem, not known before, and new. */
function newRowIds(page: Document, { key, handle, knownIds }: SentSubmit, elapsedMs: number): string[] {
  // Both times come from the same page in the same zone, so the clock of this computer does not matter.
  const now = wallMinutes(page.querySelector('#footer .format-timewithseconds, .format-timewithseconds'));
  if (now === null) return [];
  return [...page.querySelectorAll('tr[data-submission-id]')]
    .filter((row) => {
      const id = row.getAttribute('data-submission-id') ?? '';
      const sentAt = wallMinutes(row.querySelector('.format-time'));
      const authors = [...row.querySelectorAll('a[href^="/profile/"]')].map((link) =>
        (link.getAttribute('href') ?? '').slice('/profile/'.length).toLowerCase(),
      );
      const problems = [...row.querySelectorAll('a[href*="/problem/"]')].map((link) => {
        const path = link.getAttribute('href') ?? '';
        return (parseProblemRoute(path) ?? parseEduProblemRoute(path))?.key;
      });
      return (
        id !== '' &&
        !knownIds.has(id) &&
        (!handle || authors.includes(handle.toLowerCase())) &&
        (!key || problems.includes(key.toUpperCase())) &&
        sentAt !== null &&
        // Both times are whole minutes, so a row can look up to one minute older than it is.
        now - sentAt < elapsedMs / MINUTE_MS + 1
      );
    })
    .map((row) => row.getAttribute('data-submission-id') ?? '');
}

/** Reads the answer to a submit that was sent `elapsedMs` before the answer was complete. */
export function readSubmitAnswer(
  response: Pick<Response, 'status' | 'url' | 'headers'>,
  html: string,
  sent: SentSubmit,
  elapsedMs: number,
): SubmitAnswer {
  const { status } = response;
  const path = pathOf(response.url);
  const page = new DOMParser().parseFromString(html, 'text/html');
  // Codeforces leads to these pages only after it took the code, so nothing that goes wrong there is a refusal.
  if (/\/(status|my)\/?$/.test(path)) {
    const [id, ...others] = newRowIds(page, sent, elapsedMs);
    return id !== undefined && !others.length ? { kind: 'accepted', id } : { kind: 'unknown', status };
  }
  const reason = stopReasonOf(response, html);
  if (reason) return { kind: 'stopped', reason, status };
  const error = [...page.querySelectorAll('span.error')].map((node) => node.textContent.trim()).find(Boolean);
  if (error) return { kind: 'refused', status, reason: error };
  if (path === pathOf(sent.address)) {
    if (status === 429) return { kind: 'stopped', reason: 'busy', status };
    if (status >= 400 && status < 500 && status !== 408) return { kind: 'refused', status };
  }
  return { kind: 'unknown', status };
}
