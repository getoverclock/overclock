import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { isProblemsetListPath, parseContestListRoute } from '@/platforms/codeforces/page-routes';
import { placeRowToolsForLook } from '@/platforms/codeforces/ui/problem-row-tools';
import { DEFAULT_SETTINGS, getSettings, onSettingsChanged } from '@/settings/settings';

import { startContestPage } from './contest-page';
import { placeSolveCountsForLook, syncSolverCountsWithLook } from './contest-solve-counts';
import type { ProblemListsContext } from './context';
import { startProblemsetPage, syncDuplicateTagsWithLook } from './problemset-page';

/** On `<html>` until the problemset toolbar is in the page: the filter bar keeps the toolbar's place free meanwhile. */
const BAR_WAITS_ATTRIBUTE = 'data-oc-problemset-bar-waits';

/** The problemset and contest problem lists:spoiler-safe tags and ratings, filters, solve chances and counts. */
export const problemLists: ContentFeature = {
  name: 'problem-lists',
  matches: (url) => isProblemsetListPath(url.pathname) || parseContestListRoute(url.pathname) !== null,
  async start(url) {
    const html = document.documentElement;
    if (!isProblemsetListPath(url.pathname)) return startLists(url);
    html.setAttribute(BAR_WAITS_ATTRIBUTE, '');
    try {
      await startLists(url);
    } finally {
      html.removeAttribute(BAR_WAITS_ATTRIBUTE);
    }
  },
};

async function startLists(url: URL): Promise<void> {
  const contest = parseContestListRoute(url.pathname);
  const context: ProblemListsContext = { settings: DEFAULT_SETTINGS };
  onSettingsChanged((settings) => {
    context.settings = settings;
    for (const node of document.querySelectorAll('[data-oc-refresh]')) node.dispatchEvent(new Event('oc-refresh'));
  });
  context.settings = await getSettings();
  await whenDocumentReady();
  const table = document.querySelector('table.problems');
  if (table) {
    const html = document.documentElement;
    const sync = (): void => {
      const paletteLook = html.hasAttribute('data-oc-ds');
      syncSolverCountsWithLook(table, paletteLook);
      placeSolveCountsForLook(table, paletteLook);
      placeRowToolsForLook(table);
      if (isProblemsetListPath(url.pathname)) syncDuplicateTagsWithLook(table, paletteLook);
    };
    sync();
    new MutationObserver(sync).observe(html, { attributes: true, attributeFilter: ['data-oc-ds'] });
  }
  if (isProblemsetListPath(url.pathname)) await startProblemsetPage(context);
  if (contest) await startContestPage(context, contest);
}
