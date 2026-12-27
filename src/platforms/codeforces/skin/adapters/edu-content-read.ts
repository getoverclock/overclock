import { isEduCoursePath } from '@/platforms/codeforces/page-routes';

import type { SkinAdapter } from './adapter';

const isEduPage = ({ pathname }: URL): boolean => isEduCoursePath(pathname) || pathname === '/edu/courses';

/** Attribute on `#body` of an Edu page: 'content' once the course or the list is complete, 'page' once the page is. */
const READ_ATTRIBUTE = 'data-oc-edu-read';

/**
 * Says how far an Edu page is parsed. A slow page is painted while its cards or table rows still come, so the
 * stylesheet draws each part only when nothing over it can grow any more. `#body` is adapted when the whole page is
 * parsed, so nothing stays hidden on a page without a course.
 */
export const eduContentRead: SkinAdapter = {
  name: 'edu-content-read',
  selector: '#body, #pageContent > div._EduCourseLandingPage_description, table._EduCoursesViewPage_courses',
  reason: 'CSS cannot see whether the parser has closed an element.',
  looks: 'skinned',
  when: 'parsed',
  matches: isEduPage,
  adapt(part) {
    const shell = part.closest('#body');
    if (part === shell) shell.setAttribute(READ_ATTRIBUTE, 'page');
    else if (shell?.hasAttribute(READ_ATTRIBUTE) === false) shell.setAttribute(READ_ATTRIBUTE, 'content');
  },
  revert(part) {
    part.closest('#body')?.removeAttribute(READ_ATTRIBUTE);
  },
};

/** The footer comes after all content, so the aside may stand under the content in the same frame. */
export const eduPageRead: SkinAdapter = {
  name: 'edu-page-read',
  selector: '#footer',
  reason: 'CSS cannot see whether the parser has gone past the content.',
  looks: 'skinned',
  matches: isEduPage,
  adapt(footer) {
    footer.closest('#body')?.setAttribute(READ_ATTRIBUTE, 'page');
  },
  revert(footer) {
    footer.closest('#body')?.removeAttribute(READ_ATTRIBUTE);
  },
};
