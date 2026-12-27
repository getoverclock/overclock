// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { readProblemTitle } from '@/platforms/codeforces/ui/problem-title';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { problemHead } from './head';
import { draftStatus } from './submit-panel';

describe('readProblemTitle', () => {
  it('reads the title text without the tools that sit inside the title element', () => {
    document.body.innerHTML =
      '<div class="problem-statement"><div class="header"><div class="title"><span>0:03 Note</span>J. Lock</div></div></div>';
    expect(readProblemTitle()).toBe('J. Lock');
  });

  it('returns an empty string when the page has no statement', () => {
    document.body.innerHTML = '';
    expect(readProblemTitle()).toBe('');
  });
});

describe('draftStatus', () => {
  it('names the line count and the size in bytes, then in kilobytes', () => {
    expect(draftStatus('int main() {}')).toBe('Draft saved in this browser. 1 line, 13 B.');
    expect(draftStatus('a\n'.repeat(1024))).toBe('Draft saved in this browser. 1025 lines, 2.0 KB.');
  });
});

describe('problemHead without the status bar', () => {
  it('keeps the tools and the note, and draws no facts', () => {
    document.body.innerHTML = '<div id="sidebar"><span class="tag-box" title="dp">dp</span></div>';
    const head = problemHead({
      problem: parseProblemRoute('/problemset/problem/4/A')!,
      settings: { ...DEFAULT_SETTINGS, quickLinks: false },
    });
    const { root } = head;
    head.showState({ progress: null, solved: false, ability: null });
    expect(root.querySelector('.oc-zen-toggle')).not.toBeNull();
    expect(root.querySelector('.oc-note-line')).not.toBeNull();
    expect(root.querySelector('.oc-facts, .oc-problem-head__crumb, .oc-problem-head__nav')).toBeNull();
  });
});

describe('problemHead tools', () => {
  it('draws every tool as a 28 px toolbar control with a 16 px icon', () => {
    document.body.innerHTML = '';
    const { root } = problemHead({
      problem: parseProblemRoute('/problemset/problem/4/A'),
      settings: DEFAULT_SETTINGS,
    } as Parameters<typeof problemHead>[0]);
    const tools = [...root.querySelectorAll('.oc-problem-head__tools button')];
    expect(tools.length).toBeGreaterThan(0);
    for (const tool of tools) {
      expect(tool.classList.contains('oc-button--sm')).toBe(true);
      expect(tool.querySelector('svg')?.getAttribute('width')).toBe('16');
    }
  });
});

describe('problemHead tag list focus', () => {
  function openHeadWithHiddenTags(): HTMLElement {
    document.body.innerHTML =
      '<div id="sidebar"><span class="tag-box" title="dp">dp</span><span class="tag-box" title="math">math</span></div>';
    const head = problemHead({
      problem: parseProblemRoute('/problemset/problem/4/A')!,
      settings: { ...DEFAULT_SETTINGS, hideTags: true },
    });
    document.body.append(head.root);
    const popover = head.root.querySelector<HTMLElement>('.oc-tagpop')!;
    let open = false;
    const matches = popover.matches.bind(popover);
    popover.showPopover = () => {
      open = true;
    };
    popover.hidePopover = () => {
      open = false;
    };
    Object.defineProperty(popover, 'matches', {
      value: (selector: string) => (selector === ':popover-open' ? open : matches(selector)),
    });
    head.root.querySelector<HTMLElement>('.oc-veil--tags')!.click();
    return popover;
  }

  it('moves focus from a hidden tag chip to the tag it reveals', () => {
    const popover = openHeadWithHiddenTags();
    const second = [...popover.querySelectorAll<HTMLElement>('.oc-chip')][1]!;
    second.focus();
    second.click();
    expect(document.activeElement?.tagName).toBe('A');
    expect(document.activeElement?.textContent).toBe('math');
  });

  it('moves focus from Reveal all to the first revealed tag', () => {
    const popover = openHeadWithHiddenTags();
    const revealAll = popover.querySelector<HTMLElement>('.oc-tagpop__all')!;
    revealAll.focus();
    revealAll.click();
    expect(popover.querySelector('.oc-tagpop__all')).toBeNull();
    expect(document.activeElement?.textContent).toBe('dp');
  });
});

describe('problemHead rating and solve chance', () => {
  const ability = { m: 1500, v: 3600, tl: Date.now() / 1000 };

  function headWith(settings: Partial<typeof DEFAULT_SETTINGS>, solved = false): HTMLElement {
    document.body.innerHTML = '<div id="sidebar"><span class="tag-box" title="Difficulty">*1400</span></div>';
    const head = problemHead({
      problem: parseProblemRoute('/problemset/problem/4/A')!,
      settings: { ...DEFAULT_SETTINGS, ...settings },
    });
    head.showState({ progress: null, solved, ability });
    return head.root;
  }

  it('renders no rating and no way to reveal it while ratings are hidden', () => {
    const root = headWith({ ratingDisplay: 'hidden', solveChance: true });
    expect(root.textContent).not.toContain('1400');
    expect(root.textContent).not.toContain('chance');
    expect(root.querySelector('.oc-veil:not(.oc-veil--tags), button[aria-label*="rating" i]')).toBeNull();
    expect(root.innerHTML).not.toContain('1400');
  });

  it('shows the level of the rating in the color mode, without the number or a forecast built from it', () => {
    const root = headWith({ ratingDisplay: 'color', solveChance: true });
    expect(root.querySelector('.oc-facts .oc-rating-level')?.getAttribute('title')).toBe('Specialist level');
    expect(root.outerHTML).not.toContain('1400');
    expect(root.textContent).not.toContain('chance');
    expect(headWith({ ratingDisplay: 'color' }, true).textContent).toContain('1400');
  });

  it('shows the rating of a solved problem when reveal after solve is on', () => {
    expect(headWith({ ratingDisplay: 'hidden', revealAfterSolve: true }, true).textContent).toContain('1400');
  });

  it('shows the solve chance only while the setting is on', () => {
    expect(headWith({}).textContent).not.toContain('% chance');
    expect(headWith({ solveChance: true }).textContent).toContain('% chance');
  });
});

describe('problemHead Save button', () => {
  const saveButton = (sidebar: string): Element | null => {
    document.body.innerHTML = sidebar;
    return problemHead({
      problem: parseProblemRoute('/problemset/problem/4/A')!,
      settings: DEFAULT_SETTINGS,
    }).root.querySelector('.oc-favourite');
  };

  it('is there for a signed-in user only', () => {
    expect(saveButton('<div class="lang-chooser"><a href="/profile/me">me</a></div>')).not.toBeNull();
    expect(saveButton('<div class="lang-chooser"><a href="/enter">Enter</a></div>')).toBeNull();
  });
});
