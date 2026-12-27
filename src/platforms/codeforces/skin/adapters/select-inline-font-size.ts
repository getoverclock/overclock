import type { SkinAdapter } from './adapter';

const removedFontSizes = new WeakMap<HTMLElement, { value: string; priority: string }>();

/** Drops the inline font size of Codeforces selects in every look but Classic, and puts it back for Classic. */
export const selectInlineFontSize: SkinAdapter = {
  name: 'select-inline-font-size',
  selector: 'select[style*="font-size"]',
  reason:
    'Some Codeforces selects (rating filters, the comments period, the rating graph range) carry an inline `font-size: 1.0rem !important`, which is 10px on Codeforces and beats every stylesheet.',
  looks: 'restyled',
  adapt(element) {
    const value = element.style.getPropertyValue('font-size');
    if (value === '') return;
    removedFontSizes.set(element, { value, priority: element.style.getPropertyPriority('font-size') });
    element.style.removeProperty('font-size');
  },
  revert(element) {
    const removed = removedFontSizes.get(element);
    if (!removed) return;
    removedFontSizes.delete(element);
    element.style.setProperty('font-size', removed.value, removed.priority);
  },
};
