import { isEduCoursePath } from '@/platforms/codeforces/page-routes';

import type { SkinAdapter } from './adapter';

/** Attribute on `#body` that names the kind of page: a reading page, a standings page or a page of submissions. */
export const SHELL_KIND_ATTRIBUTE = 'data-oc-shell';

const READING_PAGE =
  /^\/(?:$|blog\/|(?:problemset|acm\/)?problem\/|problemset\/problem\/|help|apiHelp|catalog|edu\/|(?:group\/[^/]+\/)?(?:contest|gym)\/\d+\/(?:problem\/|problems$))/;
/** Attribute on `#body` of a problem page, whose narrow reading block takes the statement's measure. */
const READING_BLOCK_ATTRIBUTE = 'data-oc-read-block';

/** Attribute on `#body` of the home page, whose head row holds only the word "Home" and is not drawn. */
const HOME_ATTRIBUTE = 'data-oc-home';

/** Attribute on `#body` of a page of posts under a head row: a post's own page, a user's blog and Top. */
const POSTS_ATTRIBUTE = 'data-oc-posts';
const POSTS_PAGE = /^\/(?:top$|blog\/)/;

/** Attribute on `#body` of an Edu page: 'courses' on the list, 'course' on a course, whose head row has two lines. */
const EDU_ATTRIBUTE = 'data-oc-edu';

const PROBLEM_PAGE =
  /^\/(?:(?:problemset|acm\/)?problem\/|problemset\/problem\/|(?:group\/[^/]+\/)?(?:contest|gym)\/\d+\/(?:problem\/|problems$))/;
const STANDINGS_PAGE = /\/standings(?:\/|$)/;
const SUBMISSIONS_PAGE = /\/status(?:\/|$)|\/submission\/|^\/submissions\//;

/**
 * The kind of shell a path gets: 'read' for prose pages, 'wide' for standings, 'full' for status, a user's
 * submissions and one submission (the table takes the whole width and the aside goes under it), null for list pages.
 */
export function shellKindOf(path: string): 'read' | 'wide' | 'full' | null {
  if (STANDINGS_PAGE.test(path)) return 'wide';
  if (SUBMISSIONS_PAGE.test(path)) return 'full';
  return READING_PAGE.test(path) ? 'read' : null;
}

/** Marks `#body` with the kind of page, so the kit can give a reading page its measure and a table page its width. */
export const pageShell: SkinAdapter = {
  name: 'page-shell',
  selector: '#body',
  reason:
    'The page width depends on the kind of page, which only the URL tells; Codeforces gives every page the same frame.',
  looks: 'skinned',
  adapt(shell) {
    const kind = shellKindOf(location.pathname);
    if (kind) shell.setAttribute(SHELL_KIND_ATTRIBUTE, kind);
    if (kind === 'read' && PROBLEM_PAGE.test(location.pathname))
      shell.setAttribute(READING_BLOCK_ATTRIBUTE, 'statement');
    if (location.pathname === '/') shell.setAttribute(HOME_ATTRIBUTE, '');
    if (POSTS_PAGE.test(location.pathname)) shell.setAttribute(POSTS_ATTRIBUTE, '');
    if (isEduCoursePath(location.pathname)) shell.setAttribute(EDU_ATTRIBUTE, 'course');
    if (location.pathname === '/edu/courses') shell.setAttribute(EDU_ATTRIBUTE, 'courses');
  },
  revert(shell) {
    shell.removeAttribute(SHELL_KIND_ATTRIBUTE);
    shell.removeAttribute(READING_BLOCK_ATTRIBUTE);
    shell.removeAttribute(HOME_ATTRIBUTE);
    shell.removeAttribute(POSTS_ATTRIBUTE);
    shell.removeAttribute(EDU_ATTRIBUTE);
  },
};
