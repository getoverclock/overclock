import type { SkinAdapter } from './adapter';

const FAILED_ATTRIBUTE = 'data-oc-image-failed';
const removedWidths = new WeakMap<HTMLElement, string>();

function markFailed(image: HTMLImageElement): void {
  image.setAttribute(FAILED_ATTRIBUTE, '');
  image.parentElement?.setAttribute(FAILED_ATTRIBUTE, image.alt);
}

/**
 * Marks a course logo that failed to load, so the stylesheet draws its name instead of the broken image glyph. The box
 * stays, because the boxes under it would move up.
 */
export const eduLogoThatFailedToLoad: SkinAdapter = {
  name: 'edu-logo-that-failed-to-load',
  selector: 'div._logo_div > img',
  reason: 'Whether an image failed to load is known only to script: CSS has no selector for a broken image.',
  looks: 'skinned',
  adapt(element) {
    if (!(element instanceof HTMLImageElement)) return;
    if (element.complete && element.naturalWidth === 0) {
      markFailed(element);
      return;
    }
    element.addEventListener(
      'error',
      () => {
        markFailed(element);
      },
      { once: true },
    );
  },
  revert(element) {
    element.removeAttribute(FAILED_ATTRIBUTE);
    element.parentElement?.removeAttribute(FAILED_ATTRIBUTE);
  },
};

/** Drops the inline 10rem width of the Created and Students heads on /edu/courses, so the course name column gets the room. */
export const eduCourseFactColumnWidths: SkinAdapter = {
  name: 'edu-course-fact-column-widths',
  selector: 'table._EduCoursesViewPage_courses th[style*="width"]',
  reason: 'The Created and Students heads carry an inline `width: 10rem`, and the skin compiler never forces width.',
  looks: 'skinned',
  adapt(element) {
    const value = element.style.width;
    if (value === '') return;
    removedWidths.set(element, value);
    element.style.removeProperty('width');
  },
  revert(element) {
    const value = removedWidths.get(element);
    if (value === undefined) return;
    removedWidths.delete(element);
    element.style.width = value;
  },
};
