import { takeScrollbarRoom } from './scrollbar-room';
import { openSideSheet } from './side-sheet';

const root = document.documentElement;

describe('the room of the scrollbar', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, innerWidth - 15, 600));
  });

  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('stays taken until the last of two layers gives it back', () => {
    root.style.overflow = 'clip';
    const first = takeScrollbarRoom();
    const second = takeScrollbarRoom();
    expect(root.style.marginRight).toBe('15px');
    first();
    first();
    expect(root.style.marginRight).toBe('15px');
    expect(root.style.overflow).toBe('hidden');
    second();
    expect(root.style.marginRight).toBe('');
    expect(root.style.overflow).toBe('clip');
    root.removeAttribute('style');
  });

  it('is taken by a modal sheet until the sheet is gone, also when another sheet takes its place', () => {
    openSideSheet({ title: 'Settings', body: 'Rows', modal: true });
    expect(root.style.marginRight).toBe('15px');
    const credits = openSideSheet({ title: 'Credits', body: 'Names', modal: true });
    vi.runAllTimers();
    expect(root.style.marginRight).toBe('15px');
    credits.close();
    expect(root.style.marginRight).toBe('15px');
    vi.runAllTimers();
    expect(root.style.marginRight).toBe('');
    expect(root.className).toBe('');
  });

  it('stays with the page beside a sheet that leaves the page usable', () => {
    const peek = openSideSheet({ title: 'Peek', body: 'Statement' });
    expect(root.style.marginRight).toBe('');
    expect(root.style.overflow).toBe('');
    peek.close();
  });
});
