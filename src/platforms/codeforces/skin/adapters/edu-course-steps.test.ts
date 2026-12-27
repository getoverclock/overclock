import { eduCourseSteps } from './edu-course-steps';

function courseStep(progress: string): HTMLElement {
  document.body.innerHTML = `<div id="pageContent"><ul class="_EduCourseContentsStudyFrame_progresses"><li>
    Step 2:
    <span class="_EduCourseContentsStudyFrame_theoryAndPracticeLinks">
      <a class="_EduCourseContentsStudyFrame_theoryLink" href="/t">theory</a><!--
      -->,
      <a class="_EduCourseContentsStudyFrame_practiceLink" href="/p">practice</a>:
      ${progress}
    </span>
  </li></ul></div>`;
  const step = document.querySelector<HTMLElement>(eduCourseSteps.selector);
  if (!step) throw new Error('missing step');
  return step;
}

describe('eduCourseSteps', () => {
  it('draws the number alone, marks the count and its bar, and restores the text on revert', () => {
    const step = courseStep('2 of 5');
    const original = step.innerHTML;
    const links = [...step.querySelectorAll('a')];

    eduCourseSteps.adapt(step);
    const name = step.querySelector('[data-oc-edu-step-name]');
    expect(name?.textContent).toBe('2');
    expect(name?.getAttribute('aria-label')).toBe('Step 2');
    expect(step.querySelectorAll('[data-oc-edu-step-punctuation]')).toHaveLength(1);
    const progress = step.querySelector<HTMLElement>('[data-oc-edu-step-progress]');
    expect(progress?.textContent).toBe('2/5');
    expect(progress?.getAttribute('aria-label')).toBe('2 of 5 solved');
    expect(progress?.getAttribute('data-oc-edu-step-progress')).toBe('some');
    expect(progress?.style.getPropertyValue('--oc-edu-solved')).toBe('0.4');
    expect([...step.querySelectorAll('a')]).toEqual(links);

    eduCourseSteps.revert?.(step);
    expect(step.innerHTML).toBe(original);
  });

  it('draws a check in place of the number of a finished step and keeps its name for a screen reader', () => {
    const done = courseStep('3 of 3');
    eduCourseSteps.adapt(done);
    const name = done.querySelector('[data-oc-edu-step-name="done"]');
    expect(name?.getAttribute('aria-label')).toBe('Step 2');
    expect(name?.textContent).toBe('');
    expect(done.querySelector('[data-oc-edu-step-progress="done"]')).not.toBeNull();

    const none = courseStep('0 of 3');
    eduCourseSteps.adapt(none);
    expect(none.querySelector('[data-oc-edu-step-progress="none"]')).not.toBeNull();
  });
});
