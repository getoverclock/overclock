import { getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

/** On `<html>` while lists fill the rows of solved and tried problems: in a palette look only, so Classic never has it. */
const FILL_ATTRIBUTE = 'data-oc-problem-rows';

/** The site's own `localStorage` keeps the last choice, so the first paint already has or lacks the fill. */
const CACHE_KEY = 'oc-problem-rows';

let isFilled = true;

function apply(): void {
  const root = document.documentElement;
  if (isFilled && root.hasAttribute('data-oc-ds')) root.setAttribute(FILL_ATTRIBUTE, 'filled');
  else root.removeAttribute(FILL_ATTRIBUTE);
}

/** Applies the saved choice before the first paint and follows changes of the setting from every tab and of the look. */
export function startProblemRowsController(): void {
  try {
    isFilled = localStorage.getItem(CACHE_KEY) !== 'plain';
  } catch {
    // The site may block storage; the choice then applies a moment later from extension storage.
  }
  apply();
  new MutationObserver(apply).observe(document.documentElement, { attributes: true, attributeFilter: ['data-oc-ds'] });
  const remember = (settings: Settings): void => {
    isFilled = settings.problemRowColours;
    try {
      localStorage.setItem(CACHE_KEY, isFilled ? 'filled' : 'plain');
    } catch {
      // As above.
    }
    apply();
  };
  void getSettings().then(remember);
  onSettingsChanged(remember);
}
