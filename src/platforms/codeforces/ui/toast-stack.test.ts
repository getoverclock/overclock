import { dismissToast } from './toast-stack';

describe('dismissing a toast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('removes a toast with no exit transition 50 ms after it is dismissed', () => {
    vi.useFakeTimers();
    const toast = document.createElement('div');
    document.body.append(toast);
    expect(getComputedStyle(toast).transitionDuration).toBe('');
    dismissToast(toast);
    vi.advanceTimersByTime(49);
    expect(toast.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(toast.isConnected).toBe(false);
  });
});
