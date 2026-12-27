import { eduCourseFactColumnWidths, eduLogoThatFailedToLoad } from './edu-course-list';

describe('eduLogoThatFailedToLoad', () => {
  it('marks the logo when it fails and clears the mark on revert', () => {
    const box = document.createElement('div');
    box.className = '_logo_div';
    const image = document.createElement('img');
    image.alt = 'ITMO';
    box.append(image);
    expect(image.matches(eduLogoThatFailedToLoad.selector)).toBe(true);

    eduLogoThatFailedToLoad.adapt(image);
    image.dispatchEvent(new Event('error'));
    expect(image.hasAttribute('data-oc-image-failed')).toBe(true);
    expect(box.getAttribute('data-oc-image-failed')).toBe('ITMO');

    eduLogoThatFailedToLoad.revert?.(image);
    expect(image.hasAttribute('data-oc-image-failed')).toBe(false);
    expect(box.hasAttribute('data-oc-image-failed')).toBe(false);
  });
});

describe('eduCourseFactColumnWidths', () => {
  it('removes the inline head width and restores it on revert', () => {
    const table = document.createElement('table');
    table.className = '_EduCoursesViewPage_courses';
    table.innerHTML = '<thead><tr><th>#</th><th style="width: 10rem">Created</th></tr></thead>';
    const head = table.querySelector<HTMLElement>('th[style]');
    if (!head) throw new Error('missing head');
    expect(head.matches(eduCourseFactColumnWidths.selector)).toBe(true);

    eduCourseFactColumnWidths.adapt(head);
    expect(head.style.width).toBe('');

    eduCourseFactColumnWidths.revert?.(head);
    expect(head.style.width).toBe('10rem');
  });
});
