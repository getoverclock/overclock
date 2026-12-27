import type { SkinAdapter } from './adapter';

const WRAPPER_CLASS = 'oc-subview';

/** Puts the submission's source box and its tests side by side in one Overclock wrapper, so a grid can hold both. */
export const submissionViewColumns: SkinAdapter = {
  name: 'submission-view-columns',
  selector: 'div.tests-placeholder',
  reason:
    'On a submission page the source box and the tests are siblings among scripts and other boxes in the page container, so a two column grid needs a wrapper around just those two.',
  looks: 'skinned',
  when: 'parsed',
  adapt(tests) {
    const source = document.querySelector('#program-source-text')?.closest<HTMLElement>('.roundbox');
    if (
      source?.parentElement !== tests.parentElement ||
      tests.parentElement?.classList.contains(WRAPPER_CLASS) !== false
    )
      return;
    const wrapper = document.createElement('div');
    wrapper.className = WRAPPER_CLASS;
    source.before(wrapper);
    wrapper.append(source, tests);
  },
  revert(tests) {
    const wrapper = tests.parentElement;
    if (!wrapper?.classList.contains(WRAPPER_CLASS)) return;
    wrapper.before(...wrapper.children);
    wrapper.remove();
  },
};
