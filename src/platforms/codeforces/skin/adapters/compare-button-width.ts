import type { SkinAdapter } from './adapter';

const removedWidths = new WeakMap<HTMLElement, { value: string; priority: string }>();

/** Drops the inline 80 px width of the submission page's Compare button while a design system draws it. */
export const compareButtonWidth: SkinAdapter = {
  name: 'compare-button-width',
  selector: 'button.showDiff[style*="width"]',
  reason:
    "The submission page's Compare button carries an inline `width: 80px`, which cuts the label of the kit's button; width is a property the kit never forces.",
  looks: 'skinned',
  adapt(element) {
    const value = element.style.getPropertyValue('width');
    if (value === '') return;
    removedWidths.set(element, { value, priority: element.style.getPropertyPriority('width') });
    element.style.removeProperty('width');
  },
  revert(element) {
    const removed = removedWidths.get(element);
    if (!removed) return;
    removedWidths.delete(element);
    element.style.setProperty('width', removed.value, removed.priority);
  },
};
