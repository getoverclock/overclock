import { eduContentRead, eduPageRead } from './edu-content-read';

const page = (content: string): HTMLElement => {
  document.body.innerHTML = `<div id="body"><div><div id="sidebar"></div><div id="pageContent">${content}</div></div></div>`;
  return document.querySelector<HTMLElement>('#body')!;
};

const COURSE = '<div class="_EduCourseLandingPage_description"></div>';

describe('eduContentRead', () => {
  it('says "content" for a closed course and "page" for the whole page', () => {
    const shell = page(COURSE);
    const course = shell.querySelector<HTMLElement>('._EduCourseLandingPage_description')!;
    expect(course.matches(eduContentRead.selector)).toBe(true);

    eduContentRead.adapt(course);
    expect(shell.getAttribute('data-oc-edu-read')).toBe('content');
    eduContentRead.adapt(shell);
    expect(shell.getAttribute('data-oc-edu-read')).toBe('page');

    eduContentRead.revert?.(shell);
    expect(shell.hasAttribute('data-oc-edu-read')).toBe(false);
  });

  it('never goes back from "page" when the course is adapted after the page', () => {
    const shell = page(COURSE);
    eduContentRead.adapt(shell);
    eduContentRead.adapt(shell.querySelector<HTMLElement>('._EduCourseLandingPage_description')!);
    expect(shell.getAttribute('data-oc-edu-read')).toBe('page');
  });

  it('says "page" as soon as the footer is there', () => {
    const shell = page(COURSE);
    shell.insertAdjacentHTML('beforeend', '<div id="footer"></div>');
    const footer = shell.querySelector<HTMLElement>('#footer')!;
    expect(eduPageRead.when).toBeUndefined();

    eduPageRead.adapt(footer);
    expect(shell.getAttribute('data-oc-edu-read')).toBe('page');
    eduPageRead.revert?.(footer);
    expect(shell.hasAttribute('data-oc-edu-read')).toBe(false);
  });

  it('runs on a course and on the list of courses only', () => {
    const runsOn = (path: string) => eduContentRead.matches?.(new URL(path, 'https://codeforces.com'));
    expect(runsOn('/edu/course/2')).toBe(true);
    expect(runsOn('/edu/courses')).toBe(true);
    expect(runsOn('/edu/course/2/lesson/2')).toBe(false);
  });
});
