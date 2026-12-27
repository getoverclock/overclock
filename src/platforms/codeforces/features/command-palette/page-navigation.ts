import { contestProblems } from '@/platforms/codeforces/contest-problems';
import { showToast } from '@/platforms/codeforces/ui/toast-stack';

import type { PageContext } from './palette-query';

/** The editorial link in the contest sidebar, if Codeforces shows one. */
export function editorialHref(): string | null {
  const link = [...document.querySelectorAll<HTMLAnchorElement>('#sidebar .roundbox a')].find(
    (a) => /tutorial|editorial|разбор/i.test(a.textContent) || /tutorial|editorial/i.test(a.title),
  );
  if (!link?.href) return null;
  return link.href;
}

/** Says why a step went nowhere, once: a held key must not stack the same toast. */
function sayNoStep(title: string, failed: boolean): void {
  const shown = [...document.querySelectorAll('.oc-toasts > :not([hidden]) .oc-toast__title')];
  if (!shown.some((toast) => toast.textContent === title)) showToast({ title, failed });
}

/** Opens the next (`direction` 1) or previous (-1) problem of the same contest, or says that there is none. */
export async function stepProblem(page: Extract<PageContext, { kind: 'problem' }>, direction: number): Promise<void> {
  const list = await contestProblems({ contestId: page.cid, index: page.idx });
  const at = list.findIndex((problem) => problem.index === page.idx);
  if (at < 0) {
    sayNoStep('The problem list of this contest did not load', true);
    return;
  }
  const next = list[at + direction];
  if (!next) {
    sayNoStep(`${page.idx} is the ${direction > 0 ? 'last' : 'first'} problem of this contest`, false);
    return;
  }
  location.href = page.inProblemset
    ? `/problemset/problem/${page.cid}/${next.index}`
    : `${page.base}/problem/${next.index}`;
}
