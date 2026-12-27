/** The views of Overclock that open over a page and have an entry in the site bar or the account menu. */
export type OverclockView = 'practice' | 'notes';

const views = (): string[] => document.documentElement.dataset.ocView?.split(' ').filter(Boolean) ?? [];

function setViews(names: readonly string[]): void {
  if (names.length) document.documentElement.dataset.ocView = names.join(' ');
  else delete document.documentElement.dataset.ocView;
}

/**
 * Names an open view on `html`, so its entry can show as the current one: `html[data-oc-view~='practice']`. The
 * attribute is a list, because Notes also opens over My practice. The returned function takes the name back.
 */
export function markViewOpen(view: OverclockView): () => void {
  setViews([...views().filter((name) => name !== view), view]);
  return () => {
    setViews(views().filter((name) => name !== view));
  };
}
