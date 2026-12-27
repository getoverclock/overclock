import { getSettings, onSettingsChanged, type ProblemIdForm, type Settings } from '@/settings/settings';

/** On `<html>` while lists draw a problem's letter as a tile: in a palette look only, so Classic never has it. */
const FORM_ATTRIBUTE = 'data-oc-problem-id';

/** The site's own `localStorage` keeps the last choice, so the first paint already draws the right form. */
const CACHE_KEY = 'oc-problem-id';

let current: ProblemIdForm = 'tile';

/** The contest number and the index of a problem ID: "2294" and "A", or no number and "A" in a contest's own list. */
export interface ProblemIdParts {
  readonly number: string;
  readonly index: string;
}

/** The parts of a problem ID, or `null` for one without a letter, such as "100" of acm.sgu.ru. */
export function splitProblemId(id: string): ProblemIdParts | null {
  const [, number = '', index] = /^(\d*)([A-Z]\w*)$/.exec(id) ?? [];
  return index ? { number, index } : null;
}

/** Whether lists draw tiles now. Read from the page, because the My practice view runs in a script of its own. */
export function drawsProblemTiles(): boolean {
  return document.documentElement.getAttribute(FORM_ATTRIBUTE) === 'tile';
}

/** Calls `redraw` after the form changed, by the setting or by the look, before the next paint. Returns a stop. */
export function onProblemIdFormChanged(redraw: () => void): () => void {
  let drawn = drawsProblemTiles();
  const observer = new MutationObserver(() => {
    if (drawsProblemTiles() === drawn) return;
    drawn = !drawn;
    redraw();
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: [FORM_ATTRIBUTE] });
  return () => {
    observer.disconnect();
  };
}

function apply(): void {
  const root = document.documentElement;
  if (current === 'tile' && root.hasAttribute('data-oc-ds')) root.setAttribute(FORM_ATTRIBUTE, 'tile');
  else root.removeAttribute(FORM_ATTRIBUTE);
}

/**
 * Applies the saved form before the first paint and follows changes of the setting from every tab and of the look.
 * Starts after the design system controller, which marks a palette look, and before the skin adapters, which read it.
 */
export function startProblemIdController(): void {
  try {
    current = localStorage.getItem(CACHE_KEY) === 'plain' ? 'plain' : 'tile';
  } catch {
    // The site may block storage; the form then applies a moment later from extension storage.
  }
  apply();
  new MutationObserver(apply).observe(document.documentElement, { attributes: true, attributeFilter: ['data-oc-ds'] });
  const remember = (settings: Settings): void => {
    current = settings.problemId;
    try {
      localStorage.setItem(CACHE_KEY, current);
    } catch {
      // As above.
    }
    apply();
  };
  void getSettings().then(remember);
  onSettingsChanged(remember);
}
