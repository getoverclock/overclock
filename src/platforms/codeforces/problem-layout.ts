import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { areSingleKeysOn, followKeyHints } from '@/platforms/codeforces/shortcut-keys';
import { attachBarMenu } from '@/platforms/codeforces/ui/bar-menu';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { showNoticePill } from '@/platforms/codeforces/ui/notice-pill';
import { getSettings, onSettingsChanged, saveSettings, type Settings } from '@/settings/settings';

export type ProblemLayout = Settings['problemLayout'];
export type SplitLayout = Settings['problemLastSplit'];
/** The settings that keep a dragged line of a split, each a share; `null` is the default share. */
export type SplitRatio = 'problemDeskRatio' | 'problemBenchRatio' | 'problemSamplesRatio';

/** The key that switches between Column and the split used last (listed in the palette's shortcuts). */
export const PROBLEM_LAYOUT_KEY = 'd';

/** Two sides fit from this window width on. `problem-desk.css` holds the same number. */
const SPLIT_QUERY = '(min-width: 1120px)';
const TOO_NARROW = 'Desk and Bench need a window of 1120 px or wider';

/** Held arrow keys move a line many times a second; browsers allow 120 writes to sync storage per minute. */
const RATIO_SAVE_DELAY_MS = 400;

/** The site's own `localStorage` keeps the layout and the dragged lines, so the first paint already has them. */
const LAYOUT_CACHE_KEY = 'oc-problem-layout';

const RATIOS: Readonly<
  Record<SplitRatio, { cacheKey: string; property: string; min: number; max: number; rest: number }>
> = {
  problemDeskRatio: { cacheKey: 'oc-desk-ratio', property: '--oc-desk-ratio', min: 0.3, max: 0.7, rest: 0.5 },
  problemBenchRatio: { cacheKey: 'oc-bench-ratio', property: '--oc-bench-ratio', min: 0.15, max: 0.6, rest: 0.25 },
  problemSamplesRatio: {
    cacheKey: 'oc-samples-ratio',
    property: '--oc-samples-ratio',
    min: 0.04,
    max: 0.85,
    // Not a share: without a drag the samples are as tall as their content, as far as the code box leaves room.
    rest: 1,
  },
};

const CHEVRON_ICON = ['m6 9 6 6 6-6'];
const FRAME =
  'M5.5 4h13A2.5 2.5 0 0 1 21 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11A2.5 2.5 0 0 1 5.5 4z';

const LAYOUTS: readonly {
  readonly layout: ProblemLayout;
  readonly name: string;
  readonly tip: string;
  readonly icon: readonly string[];
}[] = [
  { layout: 'column', name: 'Column', tip: 'Column: statement over code', icon: [FRAME, 'M3 15h18', 'M7 9.5h7'] },
  {
    layout: 'desk',
    name: 'Desk',
    tip: 'Desk: samples over code',
    icon: [FRAME, 'M12 4v16', 'M6.5 10h2', 'M6.5 14h2', 'm15.5 10 2 2-2 2'],
  },
  {
    layout: 'bench',
    name: 'Bench',
    tip: 'Bench: code over tests',
    icon: [FRAME, 'M12 4v16', 'M6.5 10h2', 'M6.5 14h2', 'M12 15h9'],
  },
];

let current: ProblemLayout = 'column';
let lastSplit: SplitLayout = 'desk';
let layoutBeforePreview: { readonly current: ProblemLayout; readonly lastSplit: SplitLayout } | null = null;
let isOffered = false;
let wideWindow: MediaQueryList | null = null;
const ratioSaves = new Map<SplitRatio, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();
let aroundChange = (change: () => void): void => {
  change();
};

const known = (value: string | null | undefined): ProblemLayout | null =>
  LAYOUTS.find(({ layout }) => layout === value)?.layout ?? null;

const readCopy = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    // The site may block storage; the choice then applies a moment later from extension storage.
    return null;
  }
};

const writeCopy = (key: string, value: string | null): void => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // As above.
  }
};

/** The saved layout of this page; Column on a page that has no statement to split. */
export const problemLayout = (): ProblemLayout => (isOffered ? current : 'column');

const isWindowWide = (): boolean => wideWindow?.matches ?? matchMedia(SPLIT_QUERY).matches;

/** True while the page is drawn in two sides: a split is chosen, the window is wide enough and Zen is off. */
export function isSplitDrawn(): boolean {
  const root = document.documentElement;
  return (
    problemLayout() !== 'column' &&
    isWindowWide() &&
    root.hasAttribute('data-oc-ds') &&
    !root.hasAttribute('data-oc-zen')
  );
}

/** Calls `redraw` after every change of the layout, and when the window passes the width two sides need. */
export function onProblemLayoutChanged(redraw: () => void): void {
  listeners.add(redraw);
}

/** Lets the problem page run code around a change of the layout, to keep the reader's place. */
export function runAroundLayoutChange(run: (change: () => void) => void): void {
  aroundChange = run;
}

function redraw(): void {
  for (const button of document.querySelectorAll<HTMLElement>('.oc-problem-layout > button')) paint(button);
  for (const button of document.querySelectorAll<HTMLElement>('.oc-layout-menu-button')) paintMenuButton(button);
  for (const listener of listeners) listener();
}

function setLayoutAttribute(): void {
  const root = document.documentElement;
  if (problemLayout() === 'column') delete root.dataset.ocProblemLayout;
  else root.dataset.ocProblemLayout = current;
}

function apply(layout: ProblemLayout): void {
  if (layout !== 'column') lastSplit = layout;
  if (layout !== current) {
    current = layout;
    if (isOffered) aroundChange(setLayoutAttribute);
  }
  redraw();
}

/** The layout the page is drawn in, which under 1120 px is Column whatever is saved. */
const drawnLayout = (): ProblemLayout => (isWindowWide() ? current : 'column');

function paintMenuButton(button: HTMLElement): void {
  const option = LAYOUTS.find(({ layout }) => layout === drawnLayout());
  if (!option) return;
  button.replaceChildren(lineIcon(option.icon, 16), lineIcon(CHEVRON_ICON, 14));
  button.setAttribute('aria-label', `Layout: ${option.name}`);
  button.title = `Layout: ${option.name}`;
}

function paint(button: HTMLElement): void {
  const option = LAYOUTS.find(({ layout }) => layout === button.dataset.value);
  if (!option) return;
  const isWide = isWindowWide();
  const on = option.layout === drawnLayout();
  const isOut = !isWide && option.layout !== 'column';
  const keyTarget = current === 'column' ? lastSplit : 'column';
  button.setAttribute('aria-checked', String(on));
  button.tabIndex = on ? 0 : -1;
  if (isOut) button.setAttribute('aria-disabled', 'true');
  else button.removeAttribute('aria-disabled');
  const key = option.layout === keyTarget && areSingleKeysOn() ? ` (${PROBLEM_LAYOUT_KEY.toUpperCase()})` : '';
  button.title = isOut ? 'Returns when the window is 1120 px or wider' : `${option.tip}${key}`;
}

/** Development builds only: `#oc-layout=desk` pins the layout for the tab, so the lab can load each one. */
function readDevPin(): ProblemLayout | null {
  if (!import.meta.env.DEV) return null;
  try {
    const pinned = new URLSearchParams(location.hash.slice(1)).get('oc-layout');
    if (pinned) sessionStorage.setItem('oc-dev-layout', pinned);
    return known(sessionStorage.getItem('oc-dev-layout'));
  } catch {
    return null;
  }
}

/** `ratio` inside the limits of `setting`. */
export function clampRatio(setting: SplitRatio, ratio: number): number {
  const { min, max } = RATIOS[setting];
  return Math.min(max, Math.max(min, ratio));
}

export const defaultRatio = (setting: SplitRatio): number => RATIOS[setting].rest;

/** Draws a dragged line at `ratio`, or at its default place for `null`. */
export function showSplitRatio(setting: SplitRatio, ratio: number | null): void {
  const { property } = RATIOS[setting];
  // "Fit samples" shows only while a dragged height is in use.
  if (setting === 'problemSamplesRatio')
    document.documentElement.toggleAttribute('data-oc-samples-dragged', ratio !== null);
  if (ratio === null) document.documentElement.style.removeProperty(property);
  else document.documentElement.style.setProperty(property, String(clampRatio(setting, ratio)));
}

/** Draws a dragged line and keeps its place, for this page at once and for every browser through the settings. */
export function saveSplitRatio(setting: SplitRatio, ratio: number | null): void {
  const kept = ratio === null ? null : clampRatio(setting, ratio);
  showSplitRatio(setting, kept);
  writeCopy(RATIOS[setting].cacheKey, kept === null ? null : String(kept));
  clearTimeout(ratioSaves.get(setting));
  ratioSaves.set(
    setting,
    setTimeout(() => {
      ratioSaves.delete(setting);
      void saveSettings({ [setting]: kept });
    }, RATIO_SAVE_DELAY_MS),
  );
}

const RATIO_SETTINGS: readonly SplitRatio[] = ['problemDeskRatio', 'problemBenchRatio', 'problemSamplesRatio'];

/** On a problem page, applies the saved layout and lines before the first paint and follows changes from every tab. */
export function startProblemLayoutController(pathname = location.pathname): void {
  // Without the feature that fills the second side, a kept split would draw half of it empty.
  const isProblem = parseProblemRoute(pathname) !== null;
  document.documentElement.toggleAttribute('data-oc-problem-page', isProblem);
  isOffered = isProblem && !flagsOnPage().has(featureFlag('problem-desk'));
  if (!isOffered) return;
  const pin = readDevPin();
  current = 'column';
  apply(pin ?? known(readCopy(LAYOUT_CACHE_KEY)) ?? 'column');
  for (const setting of RATIO_SETTINGS) {
    const copy = Number(readCopy(RATIOS[setting].cacheKey));
    showSplitRatio(setting, copy || null);
  }
  const remember = (settings: Settings): void => {
    writeCopy(LAYOUT_CACHE_KEY, settings.problemLayout);
    for (const setting of RATIO_SETTINGS) {
      // A line that moved a moment ago is not in the settings yet, and another change must not put it back.
      if (ratioSaves.has(setting)) continue;
      const ratio = settings[setting];
      writeCopy(RATIOS[setting].cacheKey, ratio === null ? null : String(ratio));
      showSplitRatio(setting, ratio);
    }
    // A pinned tab keeps its own layout, and still switches from its control.
    if (pin) return;
    lastSplit = settings.problemLastSplit;
    apply(settings.problemLayout);
  };
  void getSettings().then(remember);
  onSettingsChanged(remember);
  wideWindow = matchMedia(SPLIT_QUERY);
  wideWindow.addEventListener('change', redraw);
  followKeyHints(redraw);
}

/** For a page that turns out to have no statement (a PDF): Column, with the saved choice kept for the next problem. */
export function withholdProblemLayout(): void {
  isOffered = false;
  setLayoutAttribute();
  redraw();
}

/** Shows `layout` and saves nothing, for a picker; null shows the layout from before again. */
export function previewProblemLayout(layout: ProblemLayout | null): void {
  layoutBeforePreview ??= { current, lastSplit };
  apply(layout ?? layoutBeforePreview.current);
  lastSplit = layoutBeforePreview.lastSplit;
  if (layout === null) layoutBeforePreview = null;
}

/** Saves `layout` and shows it at once; other tabs follow through the storage event. */
export function switchProblemLayout(layout: ProblemLayout): void {
  layoutBeforePreview = null;
  apply(layout);
  writeCopy(LAYOUT_CACHE_KEY, layout);
  void saveSettings({ problemLayout: layout, ...(layout !== 'column' && { problemLastSplit: layout }) });
}

/** Switches like {@link switchProblemLayout} and says so in a pill, for the key and the palette. */
export function switchProblemLayoutWithNotice(layout: ProblemLayout): void {
  const words = `Layout: ${LAYOUTS.find((option) => option.layout === layout)?.name ?? ''}`;
  // Where nothing on the page shows the new layout, the pill says when it will.
  const isZen = document.documentElement.hasAttribute('data-oc-zen');
  if (isOffered && !isZen && !isWindowWide() && layout !== 'column') {
    showNoticePill(TOO_NARROW);
    return;
  }
  switchProblemLayout(layout);
  if (!isOffered) showNoticePill(`${words} on problem pages`);
  else if (isZen) showNoticePill(`${words}, when you leave Zen`);
  else showNoticePill(words, PROBLEM_LAYOUT_KEY);
}

/** The key: from Column to the split used last, and from a split to Column. Under 1120 px it only says why not. */
export function toggleProblemLayout(): void {
  if (!isOffered) return;
  if (document.documentElement.hasAttribute('data-oc-zen')) {
    showNoticePill('Leave Zen to change the layout');
    return;
  }
  if (!isWindowWide()) {
    showNoticePill(TOO_NARROW);
    return;
  }
  switchProblemLayoutWithNotice(current === 'column' ? lastSplit : 'column');
}

const ARROW_STEP: Readonly<Record<string, number | undefined>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/**
 * The Column, Desk and Bench choice at the end of the tab row: three buttons, or one button with a menu where the row
 * is short of room. problem-desk.css shows one of the two forms, and hides both in Classic.
 */
export function problemLayoutSwitch(): HTMLElement {
  const choose = (layout: ProblemLayout): void => {
    if (!isWindowWide()) return;
    switchProblemLayout(layout);
  };
  const group = el(
    'span',
    {
      class: 'oc-segmented oc-segmented--sm oc-problem-layout',
      role: 'radiogroup',
      'aria-label': 'Layout',
      onkeydown: byUser((event: KeyboardEvent) => {
        const step = ARROW_STEP[event.key];
        if (step === undefined) return;
        event.preventDefault();
        const at = LAYOUTS.findIndex(({ layout }) => layout === current);
        const next = LAYOUTS.at((at + step) % LAYOUTS.length);
        if (!next) return;
        choose(next.layout);
        group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
      }),
    },
    LAYOUTS.map(({ layout, name, icon }) =>
      el(
        'button',
        {
          type: 'button',
          role: 'radio',
          'data-value': layout,
          'aria-label': name,
          onclick: byUser(() => {
            choose(layout);
          }),
        },
        lineIcon(icon, 16),
      ),
    ),
  );
  for (const button of group.querySelectorAll('button')) paint(button);
  const menuButton = el('button', {
    class: 'oc-button oc-button--ghost oc-button--sm oc-layout-menu-button',
    type: 'button',
  });
  paintMenuButton(menuButton);
  const control = el('span', { class: 'oc oc-layout-control' }, [group, menuButton]);
  const menu = attachBarMenu(
    menuButton,
    (close) =>
      LAYOUTS.map(({ layout, name, icon }) => {
        const isOut = !isWindowWide() && layout !== 'column';
        return el(
          'button',
          {
            class: 'oc-barmenu__item',
            type: 'button',
            role: 'menuitem',
            'data-value': layout,
            'aria-current': layout === drawnLayout() ? 'page' : null,
            'aria-disabled': isOut ? 'true' : null,
            onclick: byUser(() => {
              if (isOut) return;
              close();
              choose(layout);
            }),
          },
          [lineIcon(icon, 16), name, isOut && el('span', { class: 'oc-layout-menu__hint' }, '1120 px or wider')],
        );
      }),
    'end',
  );
  menu.setAttribute('aria-label', 'Layout');
  return control;
}
