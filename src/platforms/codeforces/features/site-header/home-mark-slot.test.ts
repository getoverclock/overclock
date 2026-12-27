import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { HomeMarkDrawing } from '@/platforms/codeforces/home-marks/drawing';
import { emitPageEvent, onPageEvent } from '@/platforms/codeforces/page-events';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

import { homeMarkSlot } from './home-mark-slot';

const root = document.documentElement;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const drawing = (mark: HomeMarkDrawing['mark'], color: HomeMarkDrawing['color'] = 'plain'): HomeMarkDrawing => ({
  mark,
  color,
  form: 'm',
  ink: null,
  full: `<svg data-test="${mark}"></svg>`,
  short: '<svg></svg>',
});
const shownIn = (link: Element): string | undefined =>
  link.querySelector<HTMLElement>('[data-oc-home-mark]')?.dataset.ocHomeMark;

describe('the home mark on the bar', () => {
  const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage');

  beforeEach(async () => {
    fakeBrowser.reset();
    await fakeBrowser.storage.local.clear();
    send.mockReset();
    root.dataset.ocBar = 'dock';
    delete root.dataset.ocBarMarkColor;
  });

  afterAll(() => {
    delete root.dataset.ocBar;
    delete root.dataset.ocBarMark;
    delete root.dataset.ocBarMarkColor;
  });

  it('draws the default of the build in the same task, with one name for the link', () => {
    root.dataset.ocBarMark = 'logo-sponsor';
    const link = homeMarkSlot(false, null);
    expect(shownIn(link)).toBe('logo-sponsor');
    expect(link.getAttribute('aria-label')).toBe('Codeforces home');
    expect(link.querySelector('.oc-home-mark')?.getAttribute('aria-hidden')).toBe('true');
    expect(send).not.toHaveBeenCalled();
  });

  it('draws the kept mark in the same task and asks for nothing', async () => {
    root.dataset.ocBarMark = 'plaque';
    root.dataset.ocBarMarkColor = 'warm';
    const link = homeMarkSlot(false, drawing('plaque', 'warm'));
    expect(shownIn(link)).toBe('plaque');
    await settle();
    expect(send).not.toHaveBeenCalled();
  });

  it('stays empty until the chosen mark is there, and never shows the default in its place', async () => {
    root.dataset.ocBarMark = 'plaque';
    send.mockImplementation(() => Promise.resolve(drawing('plaque')));
    const drawn = vi.fn();
    const stop = onPageEvent('oc-home-mark-drawn', drawn);
    const link = homeMarkSlot(false, drawing('wide'));
    expect(shownIn(link)).toBeUndefined();
    await settle();
    expect(shownIn(link)).toBe('plaque');
    expect(send).toHaveBeenCalledTimes(1);
    expect(drawn).toHaveBeenCalled();
    stop();
  });

  it('shows a tried mark and brings the saved one back', () => {
    root.dataset.ocBarMark = 'plaque';
    const link = homeMarkSlot(false, drawing('plaque'));
    emitPageEvent('oc-try-home-mark', drawing('fold'));
    expect(shownIn(link)).toBe('fold');
    emitPageEvent('oc-try-home-mark', null);
    expect(shownIn(link)).toBe('plaque');
  });

  it('keeps its drawing under a key that no backup carries', () => {
    expect(STORAGE_KEYS.homeMarkDrawing).toBe('homeMarkDrawing');
  });
});
