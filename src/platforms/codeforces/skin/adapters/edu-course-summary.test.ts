import type { SkinAdapter } from './adapter';
import {
  type EduLesson,
  nextEduStep,
  parseStepNumber,
  parseStepProgress,
  readEduLesson,
  sumProgress,
} from './edu-course-progress';
import { eduCourseSteps } from './edu-course-steps';
import { eduCourseSummary, eduLessonTotal, eduSummaryPlace } from './edu-course-summary';

type Counts = readonly (readonly [solved: number, all: number])[];

const FRAME = '_EduCourseContentsStudyFrame_';

function lessonHtml(id: number, counts: Counts): string {
  const steps = counts.map(
    ([solved, all], index) => `<li>
      Step ${index + 1}:
      <span class="${FRAME}theoryAndPracticeLinks">
        <a class="${FRAME}theoryLink" href="/edu/course/2/lesson/${id}/${index + 1}">theory</a>,
        <a class="${FRAME}practiceLink" href="/edu/course/2/lesson/${id}/${index + 1}/practice">practice</a>:
        ${solved === all ? `<span class="${FRAME}success">${solved} of ${all}</span>` : `${solved} of ${all}`}
      </span></li>`,
  );
  return `<li><span class="${FRAME}eduLesson"><a href="/edu/course/2/lesson/${id}"> Lesson ${id} </a></span>
    <ul class="${FRAME}progresses">${steps.join('')}
      <li><a class="${FRAME}practiceResultsLink" href="/edu/course/2/lesson/${id}/standings">Practice results</a></li>
    </ul></li>`;
}

function drawCourse(lessons: readonly Counts[]): HTMLElement {
  document.body.innerHTML = `<div id="pageContent"><div class="roundbox _EduCourseLandingPage_description">
    <div class="_EduCourseLandingPage_content">Course Content</div>
    <ul class="${FRAME}contests">${lessons.map((counts, index) => lessonHtml(index + 1, counts)).join('')}</ul>
  </div></div>`;
  const course = document.querySelector<HTMLElement>('#pageContent');
  if (!course) throw new Error('missing course');
  return course;
}

const readCourse = (lessons: readonly Counts[]): EduLesson[] =>
  [...drawCourse(lessons).querySelectorAll(`ul.${FRAME}contests > li`)].map(readEduLesson);

const ADAPTERS: readonly SkinAdapter[] = [eduSummaryPlace, eduCourseSummary, eduLessonTotal, eduCourseSteps];

function each(run: (adapter: SkinAdapter, element: HTMLElement) => void): void {
  for (const adapter of ADAPTERS) {
    for (const element of document.querySelectorAll<HTMLElement>(adapter.selector)) run(adapter, element);
  }
}

const adaptAll = (): void => {
  each((adapter, element) => {
    adapter.adapt(element);
  });
};

describe('reading a course', () => {
  it.each([
    ['\n  Step 1:\n ', 1],
    ['Шаг 12:', 12],
    ['0 of 3', null],
    [',', null],
  ])('the number of %j is %s', (text, number) => {
    expect(parseStepNumber(text)).toBe(number);
  });

  it.each([
    [':\n   2 of 10\n', { solved: 2, all: 10 }],
    ['0 из 3', { solved: 0, all: 3 }],
    ['Step 1:', null],
    [':', null],
  ])('the count of %j is %o', (text, progress) => {
    expect(parseStepProgress(text)).toEqual(progress);
  });

  it('reads the number, the count and the two links of each step, and no step from Practice results', () => {
    const [lesson] = readCourse([
      [
        [2, 5],
        [3, 3],
      ],
    ]);
    expect(lesson?.name).toBe('Lesson 1');
    expect(
      lesson?.steps.map(({ number, progress, theory, practice }) => [
        number,
        progress,
        theory?.getAttribute('href'),
        practice?.getAttribute('href'),
      ]),
    ).toEqual([
      [1, { solved: 2, all: 5 }, '/edu/course/2/lesson/1/1', '/edu/course/2/lesson/1/1/practice'],
      [2, { solved: 3, all: 3 }, '/edu/course/2/lesson/1/2', '/edu/course/2/lesson/1/2/practice'],
    ]);
    expect(sumProgress(lesson?.steps ?? [])).toEqual({ solved: 5, all: 8 });
  });
});

describe('the step to go on with', () => {
  const next = (lessons: readonly Counts[]): string | null => {
    const step = nextEduStep(readCourse(lessons));
    return step && `${step.verb}: ${step.lesson}, step ${step.step} ${step.link.getAttribute('href') ?? ''}`;
  };

  it('is the practice of the first step that is started and not finished', () => {
    expect(next([[[0, 1]], [[3, 3]], [[1, 2]], [[1, 9]]])).toBe(
      'Continue: Lesson 3, step 1 /edu/course/2/lesson/3/1/practice',
    );
  });

  it('is the theory of the first untouched step after the last one with progress', () => {
    const counts: Counts[] = [
      [[0, 1]],
      [
        [3, 3],
        [0, 2],
        [0, 4],
      ],
    ];
    expect(next(counts)).toBe('Continue: Lesson 2, step 2 /edu/course/2/lesson/2/2');
  });

  it('is the first untouched step when only steps before the last progress are left', () => {
    expect(next([[[1, 1]], [[0, 2]], [[3, 3]]])).toBe('Continue: Lesson 2, step 1 /edu/course/2/lesson/2/1');
  });

  it('is the theory of the first step of a course with nothing solved', () => {
    expect(next([[[0, 1]], [[0, 3]]])).toBe('Start: Lesson 1, step 1 /edu/course/2/lesson/1/1');
  });

  it('is nothing in a finished course', () => {
    expect(next([[[1, 1]], [[3, 3]]])).toBeNull();
  });
});

describe('the drawn course', () => {
  it('adds the totals of the lessons and of the course, and gives the page back on revert', () => {
    const content = drawCourse([
      [
        [2, 5],
        [0, 10],
      ],
      [[3, 3]],
    ]);
    const original = content.innerHTML;
    adaptAll();

    const totals = [...content.querySelectorAll('[data-oc-edu-lesson-total]')];
    expect(totals.map((total) => total.textContent)).toEqual(['2 / 15', '']);
    expect(totals[1]?.getAttribute('data-oc-edu-lesson-total')).toBe('done');
    expect(totals[1]?.getAttribute('aria-label')).toBe('3 of 3 solved');
    const summary = content.querySelector('.oc-edu-summary');
    expect(summary?.querySelector('.oc-edu-summary__solved')?.textContent).toBe('5 of 18 solved');
    expect(summary?.querySelector('.oc-edu-summary__size')?.textContent).toBe('2 lessons3 steps');
    expect(summary?.querySelector('a')?.textContent).toBe('Continue: Lesson 1, step 1');
    expect(summary?.querySelector('a')?.getAttribute('href')).toBe('/edu/course/2/lesson/1/1/practice');

    each((adapter, element) => adapter.revert?.(element));
    expect(content.innerHTML).toBe(original);
    adaptAll();
    expect(content.querySelector('.oc-edu-summary__solved')?.textContent).toBe('5 of 18 solved');
  });

  it('has no button when every step is done and no summary when there is no lesson', () => {
    drawCourse([[[1, 1]]]);
    adaptAll();
    expect(document.querySelector('.oc-edu-summary a')).toBeNull();

    drawCourse([]);
    adaptAll();
    expect(document.querySelector<HTMLElement>('.oc-edu-summary')?.hidden).toBe(true);
  });
});
