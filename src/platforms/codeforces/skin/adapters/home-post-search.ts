import { el } from '@/core/dom/create-element';

import type { SkinAdapter } from './adapter';

const FIELD = '.oc-post-search';

const buildField = (): HTMLElement =>
  el('div', { class: 'oc oc-post-search' }, [
    el('form', { action: '/search', method: 'get', role: 'search', 'data-oc-works-alone': 'post-search' }, [
      el('input', {
        class: 'oc-input',
        type: 'search',
        name: 'query',
        required: true,
        placeholder: 'Search posts',
        'aria-label': 'Search Codeforces posts',
        autocomplete: 'off',
        enterkeyhint: 'search',
      }),
    ]),
  ]);

/**
 * The search of Codeforces' posts, which stood in the old menu: a field in the aside of home, under the next contests,
 * or first in the aside when none is ahead. It comes with the contests, so no box under it moves.
 */
export const homePostSearch: SkinAdapter = {
  name: 'home-post-search',
  selector: '#sidebar > .sidebox > div > div > .contest-state-phase:first-child, #pageContent',
  reason: "Codeforces' own field is in the menu that the bar replaces, so home gets one of its own.",
  looks: 'skinned',
  matches: (url) => /^\/(?:index)?$/.test(url.pathname),
  adapt(part) {
    if (document.querySelector(FIELD)) return;
    const contests = part.closest('#sidebar > .sidebox');
    if (contests) contests.after(buildField());
    else document.querySelector('#sidebar')?.prepend(buildField());
  },
  revert() {
    document.querySelector(FIELD)?.remove();
  },
};
