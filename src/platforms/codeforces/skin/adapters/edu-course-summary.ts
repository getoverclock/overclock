import { el } from '@/core/dom/create-element';

import type { SkinAdapter } from './adapter';
import {
  type EduLesson,
  type EduProgress,
  forgetEduLesson,
  isComplete,
  nextEduStep,
  readEduLesson,
  sumProgress,
} from './edu-course-progress';

const LESSON = 'ul._EduCourseContentsStudyFrame_contests > li';
const SUMMARY_CLASS = 'oc-edu-summary';

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Ends the head of a lesson card with the problems solved in the lesson, or with a check when it is complete. */
export const eduLessonTotal: SkinAdapter = {
  name: 'edu-lesson-total',
  selector: `#pageContent ${LESSON}`,
  reason: 'Codeforces gives the solved count of each step and no total, and CSS cannot add numbers in text.',
  looks: 'skinned',
  when: 'parsed',
  adapt(lesson) {
    const total = sumProgress(readEduLesson(lesson).steps);
    if (total.all === 0) return;
    const isDone = isComplete(total);
    lesson.querySelector(':scope > span._EduCourseContentsStudyFrame_eduLesson')?.append(
      el(
        'span',
        {
          'data-oc-edu-lesson-total': isDone ? 'done' : '',
          role: 'img',
          'aria-label': `${total.solved} of ${total.all} solved`,
          title: isDone ? `All ${total.all} solved` : null,
        },
        isDone ? null : `${total.solved} / ${total.all}`,
      ),
    );
  },
  revert(lesson) {
    lesson.querySelector('[data-oc-edu-lesson-total]')?.remove();
    forgetEduLesson(lesson);
  },
};

/** The line of the course summary over the "Course Content" title, put there on the first call. */
function summaryOver(title: Element): HTMLElement {
  const before = title.previousElementSibling;
  if (before instanceof HTMLElement && before.classList.contains(SUMMARY_CLASS)) return before;
  const summary = el('div', { class: `oc ${SUMMARY_CLASS}` });
  title.before(summary);
  return summary;
}

/**
 * Puts the empty line of the course summary over the lessons. It takes its height before the first paint, so the
 * numbers, which need every lesson, push nothing down.
 */
export const eduSummaryPlace: SkinAdapter = {
  name: 'edu-summary-place',
  selector: '#pageContent div._EduCourseLandingPage_content',
  reason: 'The course page has no line with the progress of the whole course.',
  looks: 'skinned',
  adapt(title) {
    summaryOver(title);
  },
  revert(title) {
    summaryOver(title).remove();
  },
};

function summaryParts(course: readonly EduLesson[], total: EduProgress): HTMLElement[] {
  const next = nextEduStep(course);
  const target = next ? `${next.lesson}, step ${next.step}` : '';
  const parts = [
    el('span', { class: 'oc-edu-summary__solved', 'data-done': isComplete(total) }, [
      `${total.solved} of ${total.all} solved`,
      el('span', {
        class: 'oc-edu-summary__bar',
        'aria-hidden': 'true',
        style: { '--oc-edu-solved': total.solved / total.all },
      }),
    ]),
    el('span', { class: 'oc-edu-summary__size' }, [
      el('span', null, plural(course.length, 'lesson')),
      el('span', null, plural(course.flatMap(({ steps }) => steps).length, 'step')),
    ]),
  ];
  if (next)
    parts.push(
      el('a', { class: 'oc-button oc-button--primary oc-edu-summary__next', href: next.link.getAttribute('href') }, [
        el('span', { class: 'oc-edu-summary__target', title: target }, `${next.verb}: ${target}`),
      ]),
    );
  return parts;
}

/** Fills the summary once the course is parsed, from the numbers on the page. A course with no problems gets none. */
export const eduCourseSummary: SkinAdapter = {
  name: 'edu-course-summary',
  selector: '#pageContent > div._EduCourseLandingPage_description',
  reason: 'The progress of the course and the step to go on with come from the numbers of all steps.',
  looks: 'skinned',
  when: 'parsed',
  adapt(description) {
    const title = description.querySelector('div._EduCourseLandingPage_content');
    if (!title) return;
    const summary = summaryOver(title);
    const course = [...description.querySelectorAll(LESSON)].map(readEduLesson);
    const total = sumProgress(course.flatMap(({ steps }) => steps));
    summary.hidden = total.all === 0;
    if (!summary.hidden) summary.replaceChildren(...summaryParts(course, total));
  },
};
