import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Promotion } from '@/platforms/codeforces/promotion/rank-record';

import { type CardOrder, drawCard } from './card-drawing';
import { cardFacts } from './card-facts';
import type { Poster } from './card-model';
import { createShareState, type ShareState } from './share-state';
import { openShareWindow } from './share-window';

vi.mock('./card-drawing', () => ({ drawCard: vi.fn(), cardForClipboard: vi.fn(), cardForDisk: vi.fn() }));

const PROMOTION: Promotion = {
  ...{ was: 1371, now: 1408, from: 1200, to: 1400, contest: 'Example Round', contestAt: 1000, shownAt: 0 },
};
const FACTS = cardFacts(PROMOTION, 'oc_ada', [], null);
const poster = (id: string, needsHistory = false): Poster => ({
  id,
  name: id,
  parts: ['handle'],
  fits: ({ ratings }) => !needsHistory || ratings.length > 1,
  ...(needsHistory && { canFitWithHistory: () => true }),
  draw: () => undefined,
});
const ONE = poster('one');
const ALL = [ONE, poster('two'), poster('way', true)];

/** Opens the window. A poster in `broken` throws when it is drawn. */
function open(broken: readonly string[]): { state: ShareState; refresh: () => void } {
  vi.mocked(drawCard).mockImplementation(({ poster: { id } }: CardOrder) => {
    if (broken.includes(id)) return Promise.reject(new Error(`${id} is broken`));
    const canvas = document.createElement('canvas');
    canvas.width = 42;
    return Promise.resolve(canvas);
  });
  const state = createShareState(FACTS, ALL, { language: 'en', pageTone: 'dark', isHistoryComing: true });
  const { refresh } = openShareWindow({ state, photo: { current: null }, remember: () => undefined });
  return { state, refresh };
}
const buttons = (): Record<string, HTMLButtonElement> =>
  Object.fromEntries(
    [...document.querySelectorAll<HTMLButtonElement>('.oc-share__posters > button')].map((button) => [
      button.textContent,
      button,
    ]),
  );
const isDrawn = (canvas: HTMLCanvasElement | null | undefined): boolean => canvas?.width === 42;
const view = (): HTMLCanvasElement | null => document.querySelector('.oc-share__view');
const said = (): string => document.querySelector('.oc-share__told')?.textContent ?? '';

describe('openShareWindow', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('keeps a place for the poster that waits for the rating history, and draws it when that comes', async () => {
    const { state, refresh } = open([]);
    await vi.waitFor(() => {
      expect(isDrawn(buttons().two?.querySelector('canvas'))).toBe(true);
    });
    const { way } = buttons();
    expect([way?.hidden, way?.disabled, way?.className]).toEqual([false, true, 'oc-theme-card is-coming']);
    expect(isDrawn(way?.querySelector('canvas'))).toBe(false);
    buttons().two?.click();
    state.learn({ ...FACTS, ratings: [1371, 1408] }, false);
    refresh();
    await vi.waitFor(() => {
      expect(isDrawn(way?.querySelector('canvas'))).toBe(true);
    });
    expect([way?.disabled, way?.className, state.poster().id]).toEqual([false, 'oc-theme-card', 'two']);
  });

  it('keeps the room of that poster when the history does not come', () => {
    const { state, refresh } = open([]);
    state.learn(FACTS, false);
    refresh();
    const { way } = buttons();
    expect([way?.hidden, way?.disabled, way?.className]).toEqual([false, true, 'oc-theme-card is-gone']);
  });

  it.each([
    ['the chosen poster', 'one', 'two'],
    ['another poster', 'two', 'one'],
  ])('hides only %s when an error stops it', async (_name, broken, left) => {
    open([broken]);
    await vi.waitFor(() => {
      expect(buttons()[broken]?.hidden).toBe(true);
      expect(isDrawn(buttons()[left]?.querySelector('canvas'))).toBe(true);
    });
    expect([isDrawn(view()), buttons()[left]?.getAttribute('aria-pressed')]).toEqual([true, 'true']);
    expect(said()).not.toContain('could not be drawn');
  });

  it('says that the card could not be drawn only when every poster fails, and tries again at the next press', async () => {
    const { state } = open(['one', 'two']);
    await vi.waitFor(() => {
      expect(said()).toContain('could not be drawn');
    });
    vi.mocked(drawCard).mockResolvedValue(Object.assign(document.createElement('canvas'), { width: 42 }));
    document.querySelector<HTMLButtonElement>('.oc-share__shapes button:nth-child(2)')?.click();
    await vi.waitFor(() => {
      expect(isDrawn(view())).toBe(true);
    });
    expect([said(), state.offers(ONE)]).toEqual([expect.not.stringContaining('could not be drawn'), true]);
  });
});
