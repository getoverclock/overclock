import { codeTextSizeControl } from './code-text-size';

const KEY = 'oc-code-size';

function mount(unmounted?: AbortSignal) {
  const sizes: number[] = [];
  const root = codeTextSizeControl((size) => sizes.push(size), unmounted);
  document.body.replaceChildren(root);
  const [smaller, usual, larger] = root.querySelectorAll('button');
  if (!smaller || !usual || !larger) throw new Error('no buttons');
  return { sizes, root, smaller, usual, larger };
}

/** A change that another tab made. */
function changeElsewhere(value: string): void {
  localStorage.setItem(KEY, value);
  window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
}

beforeEach(() => {
  localStorage.clear();
});

describe('the text size of the code', () => {
  it('is 13 until a press, and stores nothing before it', () => {
    const { sizes, usual, larger } = mount();
    expect(sizes).toEqual([13]);
    expect(localStorage.getItem(KEY)).toBeNull();
    larger.click();
    expect(sizes).toEqual([13, 14]);
    expect(usual.textContent).toBe('14');
    expect(localStorage.getItem(KEY)).toBe('14');
  });

  it('is there at once on the next page', () => {
    localStorage.setItem(KEY, '18');
    expect(mount().sizes).toEqual([18]);
  });

  it.each(['11', '25', '14.5', 'large', ''])('is the usual one for a stored %o', (stored) => {
    localStorage.setItem(KEY, stored);
    expect(mount().sizes).toEqual([13]);
  });

  it.each([
    ['12', 'smaller'],
    ['24', 'larger'],
  ] as const)('stops at %s and keeps the focus there', (stored, name) => {
    localStorage.setItem(KEY, stored);
    const control = mount();
    control[name].focus();
    control[name].click();
    expect(control.sizes).toEqual([Number(stored)]);
    expect(control[name].getAttribute('aria-disabled')).toBe('true');
    expect(control[name].disabled).toBe(false);
  });

  it('comes back with a press on the number', () => {
    localStorage.setItem(KEY, '20');
    const { sizes, usual } = mount();
    usual.click();
    expect(sizes).toEqual([20, 13]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('follows the other tabs until the box is gone', () => {
    const unmounted = new AbortController();
    const { sizes } = mount(unmounted.signal);
    changeElsewhere('16');
    unmounted.abort();
    changeElsewhere('17');
    expect(sizes).toEqual([13, 16]);
  });

  it('says its names and each new size to a screen reader', () => {
    const { root, smaller, usual, larger } = mount();
    expect(root.getAttribute('aria-label')).toBe('Code text size');
    larger.click();
    expect([smaller, usual, larger].map((button) => button.getAttribute('aria-label'))).toEqual([
      'Smaller code text',
      'Code text size: 14. Press for the usual 13.',
      'Larger code text',
    ]);
    expect(root.querySelector('[role=status]')?.textContent).toBe('Code text size 14');
  });

  it('leaves the caret in the code when the pointer presses it', () => {
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    mount().larger.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
  });
});
