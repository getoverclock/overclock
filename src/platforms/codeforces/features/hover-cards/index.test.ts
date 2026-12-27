import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { CodeforcesRests, noteAnswer, noteFailure } from '@/platforms/codeforces/request-pace';

import { hoverCards } from '.';
import { loadProblem, loadProblemCardData } from './card-data';

/** Users and contests still load, and nothing is known about the problem. */
vi.mock('./card-data', () => ({
  loadUserCardData: () => new Promise(() => undefined),
  loadContestCardData: () => new Promise(() => undefined),
  storedProblem: () => Promise.resolve(undefined),
  loadProblem: vi.fn(() => Promise.resolve(undefined)),
  loadProblemCardData: vi.fn(() =>
    Promise.resolve({
      summary: null,
      person: null,
      ability: null,
      hasNote: false,
      timer: undefined,
    }),
  ),
}));

let popoverOpen = false;
/** The one card of the page, which stays in use after a test empties the body. */
let card: HTMLElement;
const rememberCard = (shown: HTMLElement): void => {
  card = shown;
};

function pressEscape(): boolean {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('a hover card', () => {
  beforeAll(async () => {
    const matches = Object.getOwnPropertyDescriptor(Element.prototype, 'matches')?.value as (
      this: Element,
      selector: string,
    ) => boolean;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      if (selector === ':popover-open') return this.id === 'oc-hovercard' && popoverOpen;
      if (selector === ':focus-visible') return true;
      return matches.call(this, selector);
    });
    Object.assign(HTMLElement.prototype, {
      showPopover(this: HTMLElement) {
        rememberCard(this);
        popoverOpen = true;
      },
      hidePopover: () => {
        popoverOpen = false;
      },
    });
    await hoverCards.start(new URL('https://codeforces.com/problemset'));
  });

  beforeEach(() => {
    fakeBrowser.reset();
    document.body.innerHTML = '<a href="/profile/tourist">tourist</a>';
  });

  it('closes the card and marks the key as handled, so full screen shows no exit pill', () => {
    document.querySelector('a')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(popoverOpen).toBe(true);
    expect(pressEscape()).toBe(true);
    expect(popoverOpen).toBe(false);
  });

  it('leaves Escape to the page when no card shows', () => {
    expect(pressEscape()).toBe(false);
  });

  it('opens a contest card with loading lines only when the data takes a while', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<a href="/contest/1">Codeforces Round 1</a>';
    document.querySelector('a')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(popoverOpen).toBe(false);
    vi.advanceTimersByTime(200);
    expect(popoverOpen).toBe(true);
    pressEscape();
    vi.useRealTimers();
  });

  it('never shows a card on a link that nothing more is known about', async () => {
    const opened = vi.spyOn(HTMLElement.prototype, 'showPopover');
    document.body.innerHTML = '<a href="/gym/100001/problem/A">Some gym problem</a>';
    document.querySelector('a')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await new Promise((done) => setTimeout(done, 400));
    expect(loadProblemCardData).toHaveBeenCalled();
    expect(opened).not.toHaveBeenCalled();
    opened.mockRestore();
  });

  it('opens no card on a row of My practice, where the link covers the whole row', () => {
    document.body.innerHTML = '<main class="oc-practice"><a href="/profile/tourist">tourist</a></main>';
    document.querySelector('a')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(popoverOpen).toBe(false);
  });

  it('opens no card on a cell of the contest grid, which has its own tooltip', () => {
    document.body.innerHTML = '<div class="oc-contest-grid__tracks"><a href="/contest/1/problem/A"></a></div>';
    document.querySelector('a')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(popoverOpen).toBe(false);
  });

  describe('while Codeforces refuses', () => {
    const LISTED = { name: 'Two Towers', rating: 1700, tags: [] };
    const PROBLEM: ProblemsetProblem = {
      ...LISTED,
      key: '1A',
      contestId: 1,
      index: 'A',
      tags: ['greedy'],
      solvedCount: 1234,
    };
    const REST_LINE = 'More details when Codeforces answers again.';
    const hoverProblem = async (listed: typeof LISTED | undefined): Promise<void> => {
      vi.mocked(loadProblemCardData).mockResolvedValueOnce({
        listed,
        summary: null,
        person: null,
        ability: null,
        hasNote: false,
        timer: undefined,
      });
      document.body.innerHTML = '<a href="/contest/1/problem/A">A</a>';
      document.querySelector('a')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      await vi.advanceTimersByTimeAsync(0);
    };

    beforeEach(() => {
      vi.useFakeTimers();
      localStorage.clear();
      vi.mocked(loadProblem).mockReset();
    });
    afterEach(() => {
      pressEscape();
      vi.useRealTimers();
      noteAnswer('api');
    });

    it('opens at once with what is stored and one line, and fills when the answer comes', async () => {
      let answer: (problem: ProblemsetProblem) => void = () => undefined;
      vi.mocked(loadProblem).mockReturnValue(new Promise((resolve) => (answer = resolve)));
      noteFailure('api');
      await hoverProblem(LISTED);
      expect(popoverOpen).toBe(true);
      expect(card.textContent).toContain('Two Towers');
      expect(card.textContent).toContain('1700');
      expect(card.textContent).toContain(REST_LINE);
      expect(card.querySelector('.oc-skeleton')).toBeNull();
      answer(PROBLEM);
      await vi.advanceTimersByTimeAsync(0);
      expect(card.textContent).toContain('greedy');
      expect(card.textContent).not.toContain(REST_LINE);
      expect(card.querySelectorAll('[data-role="rating"]')).toHaveLength(1);
    });

    it('says only the number and the line when nothing is stored', async () => {
      vi.mocked(loadProblem).mockReturnValue(new Promise(() => undefined));
      noteFailure('api');
      await hoverProblem(undefined);
      expect(card.textContent.trim()).toMatch(/^1A\s*More details when Codeforces answers again\.$/);
      expect(card.querySelector<HTMLElement>('[data-role="title"]')?.hidden).toBe(true);
    });

    it('drops the grey lines when the refusal comes after it opened', async () => {
      vi.mocked(loadProblem).mockReturnValue(new Promise(() => undefined));
      await hoverProblem(LISTED);
      await vi.advanceTimersByTimeAsync(200);
      expect(card.querySelectorAll('.oc-skeleton')).toHaveLength(2);
      expect(card.textContent).toContain('Two Towers');
      noteFailure('api');
      await vi.advanceTimersByTimeAsync(250);
      expect(card.querySelector('.oc-skeleton')).toBeNull();
      expect(card.textContent).toContain(REST_LINE);
    });

    it('asks once more after the refusal, and not again', async () => {
      vi.mocked(loadProblem).mockImplementation(() => {
        noteFailure('api');
        return Promise.reject(new CodeforcesRests());
      });
      await hoverProblem(LISTED);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(loadProblem).toHaveBeenCalledTimes(2);
      expect(card.textContent).toContain(REST_LINE);
      expect(popoverOpen).toBe(true);
    });

    it('keeps what is stored when Codeforces has no such list', async () => {
      vi.mocked(loadProblem).mockRejectedValue(new Error('Codeforces answered 404'));
      await hoverProblem(LISTED);
      expect(card.textContent).toContain('Two Towers');
      expect(card.textContent).not.toContain(REST_LINE);
      expect(card.querySelector('.oc-skeleton')).toBeNull();
    });
  });

  it('goes away with the extension, and no other card comes', () => {
    document.querySelector('a')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(popoverOpen).toBe(true);
    const { id } = fakeBrowser.runtime;
    Object.assign(fakeBrowser.runtime, { id: undefined });
    document.dispatchEvent(new Event('oc-extension-gone'));
    expect(popoverOpen).toBe(false);
    document.querySelector('a')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(popoverOpen).toBe(false);
    Object.assign(fakeBrowser.runtime, { id });
  });
});
