import { el } from '@/core/dom/create-element';
import type { SkinAdapter } from '@/platforms/codeforces/skin/adapters/adapter';

import { formatCount } from './picker-rows';
import { placeScope } from './place-scope';
import { listPage, listPeople } from './rank-bands';

/**
 * On `#body` of a ratings page, which has columns of its own: a list of 800 px and the wide sidebar. Its value is the
 * kind of the place, because the list of an organization has other columns, from its first row on.
 */
const PAGE_ATTRIBUTE = 'data-oc-ratings-page';
const PAGER_ATTRIBUTE = 'data-oc-ratings-pager';
/** On the arrows of Codeforces' pager, which the button of the next page replaces. */
const ARROW_ATTRIBUTE = 'data-oc-ratings-arrow';

const onRatings = (url: URL): boolean => /^\/ratings(?:\/|$)/.test(url.pathname);

export const ratingsPage: SkinAdapter = {
  name: 'ratings-page',
  selector: '#body',
  reason: 'Only the address tells the page of a rating list, before anything in it is parsed.',
  looks: 'skinned',
  matches: onRatings,
  adapt(body) {
    body.setAttribute(PAGE_ATTRIBUTE, placeScope(location.pathname)?.kind ?? '');
  },
  revert(body) {
    body.removeAttribute(PAGE_ATTRIBUTE);
  },
};

/** Codeforces has a world list of active people and one of everyone, each with a link in the menu that the tabs replace. */
function otherWorldList(): HTMLElement | null {
  const scope = placeScope(location.pathname);
  if (scope?.kind !== 'world') return null;
  const path = scope.anyTime ? '/ratings' : '/ratings/all/true';
  const href = document.querySelector(`.second-level-menu a[href='${path}']`)?.getAttribute('href');
  if (!href) return null;
  return el(
    'a',
    { class: 'oc-ratings-pager__other', href },
    scope.anyTime ? 'Show active people only' : 'Show everyone, active or not',
  );
}

/** Every page but the last holds this many people. */
const PAGE_PEOPLE = 200;

/** The pager of the list says which places the page shows, and names its next page by the number of people on it. */
export const ratingsPager: SkinAdapter = {
  name: 'ratings-pager',
  selector: '#pageContent > .pagination',
  reason: 'The places of the page are known only from its rows.',
  looks: 'skinned',
  when: 'parsed',
  matches: onRatings,
  adapt(pager) {
    const table = document.querySelector<HTMLTableElement>('#pageContent .ratingsDatatable table');
    const list = pager.querySelector(':scope > ul');
    const people = table ? listPeople(table) : [];
    if (!list || people.length === 0 || pager.hasAttribute(PAGER_ATTRIBUTE)) return;
    const { page, pages } = listPage(pager);
    // Counted by row, because people without a place stand in the list too.
    const start = (page - 1) * PAGE_PEOPLE + 1;
    const next = pager.querySelector<HTMLAnchorElement>(`[pageindex='${String(page + 1)}'] a`)?.getAttribute('href');
    pager.setAttribute(PAGER_ATTRIBUTE, '');
    for (const arrow of list.querySelectorAll('.arrow, .inactive'))
      (arrow.parentElement === list ? arrow : (arrow.closest('li') ?? arrow)).setAttribute(ARROW_ATTRIBUTE, '');
    list.before(
      el(
        'span',
        { class: 'oc-ratings-pager__range' },
        `${formatCount(start)} to ${formatCount(start + people.length - 1)}`,
      ),
      otherWorldList() ?? '',
    );
    if (next)
      list.after(
        el(
          'a',
          { class: 'oc-button oc-ratings-pager__next', href: next, rel: 'next' },
          page + 1 < pages ? `Next ${formatCount(people.length)}` : 'Next page',
        ),
      );
  },
  revert(pager) {
    for (const added of pager.querySelectorAll(
      '.oc-ratings-pager__range, .oc-ratings-pager__other, .oc-ratings-pager__next',
    ))
      added.remove();
    for (const arrow of pager.querySelectorAll(`[${ARROW_ATTRIBUTE}]`)) arrow.removeAttribute(ARROW_ATTRIBUTE);
    pager.removeAttribute(PAGER_ATTRIBUTE);
  },
};
