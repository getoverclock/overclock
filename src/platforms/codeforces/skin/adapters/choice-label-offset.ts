import type { SkinAdapter } from './adapter';

const removedOffsets = new WeakMap<HTMLElement, { position: string; bottom: string }>();

/** Drops the inline raise of the labels beside Codeforces checkboxes, so each label is centred on its box. */
export const choiceLabelOffset: SkinAdapter = {
  name: 'choice-label-offset',
  selector:
    'form.myEnabledSwitch label > span[style*="bottom"], form.friendsEnabledSwitch label > span[style*="bottom"], form.toggle-show-unofficial label[style*="bottom"], form.showMiscCalendarForm label[style*="bottom"]',
  reason:
    'Codeforces raises these labels with an inline `position: relative; bottom` to meet its old 13 px checkbox, and the skin never forces offsets that site scripts may drive.',
  looks: 'skinned',
  adapt(element) {
    removedOffsets.set(element, { position: element.style.position, bottom: element.style.bottom });
    element.style.removeProperty('position');
    element.style.removeProperty('bottom');
  },
  revert(element) {
    const removed = removedOffsets.get(element);
    if (!removed) return;
    removedOffsets.delete(element);
    element.style.position = removed.position;
    element.style.bottom = removed.bottom;
  },
};
