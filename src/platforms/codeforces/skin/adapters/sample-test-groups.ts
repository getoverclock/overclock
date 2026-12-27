import { sampleTestOf } from '@/platforms/codeforces/sample-tests';

import type { SkinAdapter } from './adapter';

const undoBySample = new WeakMap<HTMLElement, () => void>();

/**
 * Marks every line of one test in the input and the output of a sample (null clears the marks). The first marked line
 * of each side carries the test number, which the stylesheet draws as a chip in the gutter.
 */
export function markSampleTest(sample: Element, test: string | null): void {
  for (const line of sample.querySelectorAll('[data-oc-sample-active]')) {
    line.removeAttribute('data-oc-sample-active');
    line.removeAttribute('data-oc-sample-lead');
  }
  if (!test) return;
  for (const pre of sample.querySelectorAll(':scope > div > pre')) {
    pre.querySelectorAll(`:scope > .test-example-line-${test}`).forEach((line, index) => {
      line.setAttribute('data-oc-sample-active', '');
      if (index === 0) line.setAttribute('data-oc-sample-lead', test);
    });
  }
}

/**
 * Highlights the lines of the test under the pointer or keyboard focus on both sides of a sample. Codeforces' own
 * hover script paints the lines with an inline light yellow and places a number outside the box; the skin paints
 * neither, so this draws the same pairing with theme colors. The first input line of each test takes keyboard focus.
 */
export const sampleTestGroups: SkinAdapter = {
  name: 'sample-test-groups',
  selector: 'div.sample-test',
  reason:
    'Pairing an input test with its output lines needs the test under the pointer or focus, which a stylesheet can only read with one :has() rule per test number.',
  looks: 'skinned',
  when: 'parsed',
  adapt(sample) {
    if (undoBySample.has(sample) || !sample.querySelector('.test-example-line-1')) return;
    const show = (event: Event) => {
      const line = event.target instanceof Element ? event.target.closest('.test-example-line') : null;
      markSampleTest(sample, line && sample.contains(line) ? sampleTestOf(line) : null);
    };
    const clear = () => {
      markSampleTest(sample, null);
    };
    sample.addEventListener('pointerover', show);
    sample.addEventListener('pointerleave', clear);
    sample.addEventListener('focusin', show);
    sample.addEventListener('focusout', clear);
    const focusable: Element[] = [];
    let previous: string | null = null;
    for (const line of sample.querySelectorAll(':scope > div.input > pre > .test-example-line')) {
      const test = sampleTestOf(line);
      if (test && test !== previous && !line.hasAttribute('tabindex')) {
        line.setAttribute('tabindex', '0');
        focusable.push(line);
      }
      previous = test;
    }
    undoBySample.set(sample, () => {
      sample.removeEventListener('pointerover', show);
      sample.removeEventListener('pointerleave', clear);
      sample.removeEventListener('focusin', show);
      sample.removeEventListener('focusout', clear);
      for (const line of focusable) line.removeAttribute('tabindex');
      markSampleTest(sample, null);
    });
  },
  revert(sample) {
    undoBySample.get(sample)?.();
    undoBySample.delete(sample);
  },
};
