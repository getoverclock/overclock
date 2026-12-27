import { sampleTestOf } from '@/platforms/codeforces/sample-tests';

import { markSampleTest, sampleTestGroups } from './sample-test-groups';

const line = (test: number, text: string) =>
  `<div class="test-example-line test-example-line-${test % 2 ? 'odd' : 'even'} test-example-line-${String(test)}">${text}</div>`;

function sample(): HTMLElement {
  document.body.innerHTML = `<div class="sample-test">
    <div class="input"><div class="title">Input</div><pre>${line(0, '2')}${line(1, '3 1')}${line(1, '1 2 3')}${line(2, '2 2')}</pre></div>
    <div class="output"><div class="title">Output</div><pre>${line(1, 'YES')}${line(2, 'NO')}</pre></div>
  </div>`;
  const element = document.querySelector<HTMLElement>('.sample-test');
  if (!element) throw new Error('no sample');
  return element;
}

describe('sample test groups', () => {
  it('reads the test of a line and skips the shared first line', () => {
    const root = sample();
    const lines = [...root.querySelectorAll('.test-example-line')].map(sampleTestOf);
    expect(lines).toEqual([null, '1', '1', '2', '1', '2']);
  });

  it('marks the lines of one test on both sides with the number on the first line of each side', () => {
    const root = sample();
    markSampleTest(root, '1');
    const active = [...root.querySelectorAll('[data-oc-sample-active]')].map((el) => el.textContent);
    expect(active).toEqual(['3 1', '1 2 3', 'YES']);
    const leads = [...root.querySelectorAll('[data-oc-sample-lead]')].map((el) =>
      el.getAttribute('data-oc-sample-lead'),
    );
    expect(leads).toEqual(['1', '1']);
    markSampleTest(root, '2');
    expect([...root.querySelectorAll('[data-oc-sample-active]')].map((el) => el.textContent)).toEqual(['2 2', 'NO']);
    markSampleTest(root, null);
    expect(root.querySelector('[data-oc-sample-active], [data-oc-sample-lead]')).toBeNull();
  });

  it('follows the pointer and focus, gives each input test one tab stop, and reverts', () => {
    const root = sample();
    const before = document.body.innerHTML;
    sampleTestGroups.adapt(root);
    sampleTestGroups.adapt(root);
    expect([...root.querySelectorAll('[tabindex="0"]')].map((el) => el.textContent)).toEqual(['3 1', '2 2']);
    root.querySelector('.output .test-example-line-2')?.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect([...root.querySelectorAll('[data-oc-sample-active]')].map((el) => el.textContent)).toEqual(['2 2', 'NO']);
    root.dispatchEvent(new Event('pointerleave'));
    expect(root.querySelector('[data-oc-sample-active]')).toBeNull();
    sampleTestGroups.revert?.(root);
    expect(document.body.innerHTML).toBe(before);
  });

  it('leaves a sample with a single test alone', () => {
    document.body.innerHTML = `<div class="sample-test"><div class="input"><pre>${line(0, '1')}</pre></div></div>`;
    const root = document.querySelector<HTMLElement>('.sample-test');
    if (!root) throw new Error('no sample');
    sampleTestGroups.adapt(root);
    expect(root.querySelector('[tabindex]')).toBeNull();
  });
});
