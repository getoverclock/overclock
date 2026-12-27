import { whenDocumentReady, whenElementParsed } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { logError } from '@/core/features/error-log';
import { readStoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import { getUserSummary, peekUserSummary } from '@/platforms/codeforces/api/queries';
import { EDIT_HASH, setAcceptedDraftAside } from '@/platforms/codeforces/drafts';
import { offerSubmitBox } from '@/platforms/codeforces/editor-submit/submit-box';
import { noteSeenSubmit } from '@/platforms/codeforces/open-submit';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { parseEduProblemRoute, parseProblemRoute, type ProblemRoute } from '@/platforms/codeforces/page-routes';
import { pageProblemRating } from '@/platforms/codeforces/rating-tag';
import { recordVisit } from '@/platforms/codeforces/recent-visits';
import { currentHandle } from '@/platforms/codeforces/session';
import { loadFirstScreenFonts } from '@/platforms/codeforces/skin/early-fonts';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { readProblemTitle } from '@/platforms/codeforces/ui/problem-title';
import { addSkipLink } from '@/platforms/codeforces/ui/skip-link';
import { DEFAULT_SETTINGS, getSettings, onSettingsChanged } from '@/settings/settings';

import type { ProblemPageContext } from './context';
import { type ProblemHead, problemHead } from './head';
import { asksForMore, takesCode } from './native-form';
import { isHomeOfFormInCard } from './site-check';
import { solutionsSidebar } from './solutions-sidebar';
import { mountSubmitPageEditor, showWordsOfHiddenForm } from './submit-pages';
import { sidebarSubmitForm, submitPanel } from './submit-panel';

/** Codeforces' submit and custom test pages, which draw the same editor card as the problem page. */
function isSubmitEditorPath(path: string): boolean {
  return /\/(submit|customtest)(\/|$)/.test(path);
}

/** A cached submission summary younger than this is used without asking the API again. */
const SUMMARY_FRESH_MS = 10 * 60_000;

/** The problem page: the head tools, inline submit with sample runs, and the solutions block in the sidebar. */
export const problemPage: ContentFeature = {
  name: 'problem-page',
  matches: (url) =>
    parseProblemRoute(url.pathname) !== null ||
    parseEduProblemRoute(url.pathname) !== null ||
    isSubmitEditorPath(url.pathname),
  async start(url) {
    if (isSubmitEditorPath(url.pathname)) {
      await mountSubmitPageEditor(url);
      return;
    }
    const eduProblem = parseEduProblemRoute(url.pathname);
    if (eduProblem) {
      await startEduProblem(eduProblem);
      return;
    }
    const problem = parseProblemRoute(url.pathname);
    if (!problem) return;
    // A palette theme requested its fonts already. In Classic the head is the one early part with Overclock's text.
    if (!document.documentElement.hasAttribute('data-oc-ds')) loadFirstScreenFonts('classic');
    const context: ProblemPageContext = { problem, settings: DEFAULT_SETTINGS };
    onSettingsChanged((settings) => {
      context.settings = settings;
      for (const node of document.querySelectorAll('[data-oc-refresh]')) node.dispatchEvent(new Event('oc-refresh'));
    });
    context.settings = await getSettings();
    await whenElementParsed('#pageContent');
    // The aside is complete here. On a slow computer it is painted before the statement arrives.
    const showSolvedInSolutions = solutionsSidebar(context, currentHandle(), false, () => {
      markSidebarBoxes(context);
    });
    markSidebarBoxes(context);
    // The sidebar is parsed before the statement, and the head needs the title parsed, so every change lands
    // before the first paint and nothing jumps.
    await whenElementParsed('.problem-statement .header .time-limit');
    const statement = document.querySelector('.problem-statement');
    const head = statement ? problemHead(context) : null;
    if (statement && head) (statement.closest('.problemindexholder') ?? statement).before(head.root);
    await whenDocumentReady();
    try {
      await startProblemPage(context, head, showSolvedInSolutions);
    } finally {
      // Whatever happened, a box of the site is hidden only when ours stands on the page.
      markSidebarBoxes(context);
    }
  },
};

/**
 * A practice problem of an Edu course gets the submit box alone. Without a form that the box can send, or a statement
 * to stand under, Codeforces' form stays as it is.
 */
async function startEduProblem(problem: ProblemRoute): Promise<void> {
  const context: ProblemPageContext = { problem, settings: await getSettings() };
  onSettingsChanged((settings) => {
    context.settings = settings;
  });
  if (!context.settings.inlineSubmit) return;
  await whenDocumentReady();
  const statement = document.querySelector('.problem-statement');
  const form = sidebarSubmitForm();
  if (!statement || !currentHandle() || !form?.querySelector('[name=source]')) return;
  const panel = submitPanel(context, currentHandle());
  (statement.closest('.problemindexholder') ?? statement).after(panel);
  showWordsOfHiddenForm(form, panel);
  // Only this box: nothing here stands in for the other ones of the sidebar.
  const box = form.closest<HTMLElement>('.roundbox.sidebox');
  box?.classList.add('oc-native-submit');
  box?.style.setProperty('display', 'var(--oc-clean-replaced-display, block)');
}

async function startProblemPage(
  context: ProblemPageContext,
  head: ProblemHead | null,
  showSolvedInSolutions: ((solved: boolean) => void) | null,
): Promise<void> {
  const { problem } = context;
  const statement = document.querySelector('.problem-statement');
  if (!statement) return;
  const handle = currentHandle();
  const holder = statement.closest('.problemindexholder') ?? statement;

  // Before the first await: the clean page option already hid Codeforces' own submit form, and the progress below
  // can wait seconds in the API queue.
  const siteForm = sidebarSubmitForm();
  if (context.settings.inlineSubmit && siteForm && !takesCode(siteForm)) {
    if (import.meta.env.OC_EDITOR_SUBMIT)
      offerSubmitBox({ refusal: 'This problem takes a file. Submit it with the form of Codeforces.' });
  } else if (context.settings.inlineSubmit) {
    try {
      const panel = submitPanel(context, handle);
      holder.after(panel);
      if (siteForm) {
        showWordsOfHiddenForm(siteForm, panel);
        // Codeforces' script can mark the form only after the page is loaded.
        new MutationObserver(() => {
          panel.hidden = !takesCode(siteForm);
          markSidebarBoxes(context);
        }).observe(siteForm, { attributeFilter: ['class'] });
      }
      openEditorOnRequest();
    } catch (error) {
      logError('problem-page', error);
    }
  } else if (import.meta.env.OC_EDITOR_SUBMIT) {
    offerSubmitBox({ refusal: 'Turn on "Submit box under the statement" in Customize, then submit it again.' });
  }
  markSidebarBoxes(context);
  new MutationObserver(() => {
    markSidebarBoxes(context);
  }).observe(document.querySelector('#sidebar') ?? document.body, { childList: true, subtree: true });

  const progress = !handle
    ? null
    : problem.kind === 'group'
      ? progressOnGroupPage(problem)
      : await findProgress(handle, problem.key);
  const solved = !!progress?.solvedAt;
  if (progress && handle) {
    void setAcceptedDraftAside(progress, handle);
    void noteSeenSubmit(progress, handle);
  }
  // The practice timer reads only the cached summary, so it learns of a solve found by this fetch here.
  emitPageEvent('oc-problem-progress', {
    key: problem.key,
    // The page of a group does not say when.
    solvedAt: problem.kind === 'group' ? 0 : (progress?.solvedAt ?? 0),
  });
  if (solved && context.settings.revealAfterSolve)
    document.documentElement.classList.add('oc-show-rating', 'oc-show-tags');

  const title = readProblemTitle() || problem.key;
  void recordVisit({
    href: location.pathname,
    key: problem.key,
    title,
    rating: pageProblemRating(),
  });
  const ability = handle ? await readStoredAbility(handle) : null;
  if (head) {
    head.showState({ progress, solved, ability });
    addSkipLink('Skip to problem', head.root);
  }
  showSolvedInSolutions?.(solved);
}

/** Puts the focus in the submit box when "Edit and resubmit" opened the page, and drops the mark from the address. */
function openEditorOnRequest(): void {
  if (location.hash !== EDIT_HASH) return;
  history.replaceState(history.state, '', location.pathname + location.search);
  emitPageEvent('oc-focus-editor');
}

/**
 * The signed-in user's progress on the problem, from the cached summary while it is fresh. `undefined` when no
 * summary is stored and none loads.
 */
async function findProgress(handle: string, problemKey: string): Promise<ProblemProgress | null | undefined> {
  const hit = await peekUserSummary(handle);
  let summary = hit?.value;
  if (!hit || Date.now() - hit.at > SUMMARY_FRESH_MS) {
    try {
      summary = (await getUserSummary(handle)).value;
    } catch {
      // Offline: keep the cached summary.
    }
  }
  if (!summary) return undefined;
  return summary.problems.find((progress) => progress.key === problemKey) ?? null;
}

/**
 * The API knows nothing about the contests of groups, so only the "Last submissions" box of the page can say that the
 * person solved the problem. `undefined` when it does not: the box leaves out older submissions.
 */
function progressOnGroupPage(problem: ProblemRoute): ProblemProgress | undefined {
  const isAccepted = [...document.querySelectorAll('#sidebar table.rtable .verdict-accepted')].some(
    (verdict) => !/pretest|претест|partial/i.test(verdict.textContent),
  );
  if (!isAccepted) return undefined;
  return {
    key: problem.key,
    contestId: problem.contestId,
    index: problem.index,
    name: '',
    rating: 0,
    tags: [],
    problemsetName: undefined,
    solvedAt: Math.floor(Date.now() / 1000),
    tries: 0,
    triesBeforeAc: 0,
    lastAt: 0,
    contestSolve: false,
    lastVerdict: 'OK',
  };
}

/**
 * Tags the sidebar boxes that Overclock replaces, which the clean page option hides, and takes the tag back from a box
 * that shows or does something ours cannot. While the page still loads a box is hidden for the part to come, or it
 * would jump away a moment after the first paint.
 */
function markSidebarBoxes({ problem, settings }: ProblemPageContext): void {
  const isLoading = document.readyState === 'loading';
  const submitForm = sidebarSubmitForm();
  const isDrawn = (selector: string): boolean => isLoading || document.querySelector(selector) !== null;
  for (const box of document.querySelectorAll<HTMLElement>('#sidebar .roundbox.sidebox')) {
    if (isHomeOfFormInCard(box)) continue;
    const caption = box.querySelector('.caption')?.textContent ?? '';
    const isReplacedBy = {
      'oc-tagsbox':
        (/Problem tags/i.test(caption) || box.querySelector(':scope > .tag-box') !== null) &&
        !box.querySelector('#addTagLink, select, button, input:not([type=hidden]), .tag-box img') &&
        (!settings.quickLinks || isDrawn('.oc-problem-head')),
      'oc-foreign-rating': /GetRating|Problem rating|Difficulty/i.test(caption),
      'oc-native-submit':
        settings.inlineSubmit &&
        submitForm !== undefined &&
        box.contains(submitForm) &&
        takesCode(submitForm) &&
        !asksForMore(submitForm) &&
        isDrawn('.oc-submit--problem:not([hidden]) .oc-editor__text'),
      // The API does not know the contests of groups, so there the site's list is the one that is sure to be right.
      'oc-native-last':
        settings.solutionsBox &&
        problem.kind !== 'group' &&
        /Last submissions/i.test(caption) &&
        document.querySelector('.oc-solutions:not([data-oc-mine-failed])') !== null,
    };
    for (const [name, isReplaced] of Object.entries(isReplacedBy)) box.classList.toggle(name, isReplaced);
    // Inline, so the kit's box rules cannot show a replaced box again; the token is none only with the clean option.
    if (Object.values(isReplacedBy).some(Boolean))
      box.style.setProperty('display', 'var(--oc-clean-replaced-display, block)');
    else if (box.style.display.includes('--oc-clean-replaced-display')) box.style.removeProperty('display');
  }
}
