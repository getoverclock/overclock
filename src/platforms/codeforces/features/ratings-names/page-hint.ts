import { el } from '@/core/dom/create-element';
import { shortcutLabel } from '@/core/dom/keyboard';
import { PAGE_SEARCH_FIELD } from '@/platforms/codeforces/skin/adapters/ratings/page-search';
import { getSettings } from '@/settings/settings';

import { LEADERBOARD_HANDLE_LINKS } from './real-names';

/** Codeforces' own field in the table title, and the one in the filter bar that stands in for it in palette looks. */
const SEARCH_FIELDS = `.ratingsDatatable .filter input, ${PAGE_SEARCH_FIELD}`;
/** Codeforces lists this many people on every Ratings page but the last. */
const PEOPLE_PER_PAGE = 200;
const GAP = 4;
const EDGE = 8;

/** What the search field above the Ratings table covers, from the pager; null when one page holds everyone. */
export function pageHintText(root: ParentNode, paletteOn: boolean): string | null {
  const pages = [...root.querySelectorAll('.pagination [pageindex]')].map((page) =>
    Number(page.getAttribute('pageindex')),
  );
  const pageCount = Math.max(0, ...pages.filter(Number.isFinite));
  if (pageCount < 2) return null;
  const onPage = root.querySelectorAll(LEADERBOARD_HANDLE_LINKS).length;
  const everyone = (pageCount * PEOPLE_PER_PAGE).toLocaleString('en-US', { maximumSignificantDigits: 3 });
  const scope = `Filters this page only (${String(onPage)} of about ${everyone} people).`;
  return paletteOn ? `${scope} Press ${shortcutLabel('Mod-k')} to search by name.` : scope;
}

/**
 * Says at the Ratings search field, while the user is in it, that it filters the open page only. The hint floats over
 * the page, so no Codeforces block moves or changes in Classic. It opens above the field of the filter bar and under
 * Codeforces' own field, which has the location selects above it.
 */
export function startPageHint(): void {
  const hint = el('div', {
    class: 'oc oc-popover',
    popover: 'manual',
    role: 'status',
    style: {
      width: 'max-content',
      padding: 'var(--oc-space-1) var(--oc-space-3)',
    },
  });
  let field: Element | null = null;

  const place = (): void => {
    if (!field) return;
    const box = field.getBoundingClientRect();
    const bar = field.closest('[data-oc-ratings-filter-bar]')?.getBoundingClientRect();
    const [leftEdge, rightEdge] = bar ? [bar.left, bar.right] : [EDGE, document.documentElement.clientWidth - EDGE];
    hint.style.maxWidth = `${String(rightEdge - leftEdge)}px`;
    const left = Math.min(box.right, rightEdge) - hint.offsetWidth;
    hint.style.left = `${String(Math.max(leftEdge, left))}px`;
    // Over the filter bar there is only the page head; under it the hint would lie on the names of the columns.
    const top = bar ? box.top - GAP - hint.offsetHeight : box.bottom + GAP;
    hint.style.top = `${String(top)}px`;
  };
  const show = async (target: Element): Promise<void> => {
    field = target;
    const text = pageHintText(document, (await getSettings()).palette);
    if (!text || field !== target) return;
    if (!hint.isConnected) document.body.append(hint);
    hint.textContent = text;
    hint.showPopover();
    place();
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place, { passive: true });
  };
  const hide = (): void => {
    field = null;
    window.removeEventListener('scroll', place);
    window.removeEventListener('resize', place);
    if (hint.matches(':popover-open')) hint.hidePopover();
  };

  document.addEventListener('focusin', ({ target }) => {
    if (target instanceof Element && target !== field && target.matches(SEARCH_FIELDS)) void show(target);
  });
  document.addEventListener('focusout', ({ target }) => {
    if (target === field) hide();
  });
}
