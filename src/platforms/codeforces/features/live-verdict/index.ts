import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import { whenDocumentReady, whenElementParsed } from '@/core/dom/document-ready';
import { keepUntranslated } from '@/core/dom/untranslated';
import type { ContentFeature } from '@/core/features/content-feature';
import { isExtensionGone, onExtensionGone, reloadUnlessTextIsLost } from '@/core/features/extension-context';
import { playSound } from '@/core/sound/sound-player';
import { isShownInBox, onBoxVerdictChanged } from '@/platforms/codeforces/box-verdicts';
import {
  knownRoundEnds,
  readRoundEnds,
  type RoundEndOf,
  roundEndsWithFirstList,
} from '@/platforms/codeforces/contest-clock';
import { rememberFailed } from '@/platforms/codeforces/live-judged';
import { startLivePoller } from '@/platforms/codeforces/live-poller';
import {
  canShowFailedTest,
  dropFinishedSubmissions,
  isSentBy,
  type LiveState,
  type LiveSubmission,
  liveSubmissionLink,
  readLiveState,
  updateLiveState,
} from '@/platforms/codeforces/live-submissions';
import { onPageEvent } from '@/platforms/codeforces/page-events';
import { rememberedRoundEnds } from '@/platforms/codeforces/round-times';
import { currentHandle } from '@/platforms/codeforces/session';
import { onAccountChanged } from '@/platforms/codeforces/signed-in-account';
import { readNativeRow, updateFromRow } from '@/platforms/codeforces/status-rows';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { closeSideSheet } from '@/platforms/codeforces/ui/side-sheet';
import { dismissToast, toastStack } from '@/platforms/codeforces/ui/toast-stack';
import { playRowBloom, playVerdictBloom, TONE_ICONS, verdictTone } from '@/platforms/codeforces/verdict-motion';
import { noticedVerdict, onVerdictNoticed } from '@/platforms/codeforces/verdict-notice';
import { playVerdictSoundOnce } from '@/platforms/codeforces/verdict-sound';
import { getSettings, onSettingsChanged } from '@/settings/settings';
import { count } from '@/telemetry/count';

import { type FailedSubmission, openFailedTestSheet } from './failed-test-sheet';
import { markJudgedRow } from './judged-rows';
import { liveFactsText, liveStatusText, newVerdictSound } from './live-status';
import { applyRowPatch, observeStatusRows, rowPatchFor, statusRows } from './native-rows';
import { failedSubmissionFromVerdict, findWaitingSubmissions } from './native-submissions';
import { TabSignalController } from './tab-signal';
import { isSubmissionOfPage, judgingSignal } from './verdict-signals';

/** Pages with a table of submissions: the status of a contest or the problemset, "My submissions", one person's. */
const SUBMISSIONS_PATH = /\/(?:status|my)(?:\/|$)|^\/submissions\//;
/** What the parser reaches once that table is complete. The wait asks after every piece of the page, so no `:has()`. */
const AFTER_SUBMISSIONS = '.datatable ~ *, #pageContent ~ *, #footer';

/** The live verdict pills: follow pending submissions across pages and tabs until Codeforces judges them. */
export const liveVerdict: ContentFeature = {
  name: 'live-verdict',
  topFrameOnly: true,
  matches: () => true,
  async start({ pathname }) {
    if (SUBMISSIONS_PATH.test(pathname)) {
      const roundEnds = readRoundEnds();
      // A button takes room from its verdict, so it comes before its row is painted, or every row below moves. The
      // settings can come after that, so the buttons do not wait for them.
      const stopAdding = addTestButtonsToParsedRows(roundEnds);
      await whenElementParsed(AFTER_SUBMISSIONS);
      stopAdding();
      if (currentHandle()) {
        addTestButtons(knownRoundEnds());
        addTestButtons(await roundEnds);
      }
    }
    await whenDocumentReady();
    openTestsOnRequest();
    const handle = currentHandle();
    if (!handle || !(await getSettings()).liveVerdict) {
      for (const button of document.querySelectorAll('.oc-show-test')) button.remove();
      return;
    }
    await startLiveVerdict(handle);
  },
};

onAccountChanged(() => {
  if (document.querySelector('.oc-sheet[data-oc-sheet] .oc-test-body')) closeSideSheet();
});

function showFailedTest(submission: FailedSubmission): void {
  const opener = document.activeElement;
  count('verdict.failed_test_open');
  void openFailedTestSheet(submission, () => {
    requestAnimationFrame(() => {
      const back =
        opener?.isConnected && opener.matches('.oc-live-view') ? opener : document.querySelector('.oc-live-view');
      if (back instanceof HTMLElement) back.focus();
    });
  });
}

/**
 * Gives each row of a long table its button as the parser delivers it: a slow computer paints the first rows long
 * before the last one is read. A round not known yet leaves its button to the call after the table. The parser has closed a verdict once anything follows it in its cell or its row.
 */
function addTestButtonsToParsedRows(roundEnds: Promise<RoundEndOf>): () => void {
  let roundEndOf = knownRoundEnds();
  void roundEnds.then((stored) => {
    roundEndOf = stored;
  });
  const observer = new MutationObserver((records) => {
    const parsed = new Set<Element>();
    for (const { target } of records) {
      if (!(target instanceof Element) || !target.matches('td.status-verdict-cell, tr[data-submission-id]')) continue;
      const wrapper = target.querySelector('.submissionVerdictWrapper');
      const row = target.closest('tr');
      if (row && wrapper && (wrapper.nextSibling ?? wrapper.closest('td')?.nextSibling)) parsed.add(row);
    }
    if (parsed.size && currentHandle()) for (const row of parsed) addTestButtons(roundEndOf, row);
  });
  if (document.readyState === 'loading') observer.observe(document, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
  };
}

/** Puts "Show test 3" after each verdict that failed on a numbered test and has no button yet. */
function addTestButtons(roundEndOf: RoundEndOf, within: ParentNode = document): void {
  for (const wrapper of within.querySelectorAll('.submissionVerdictWrapper[submissionverdict]')) {
    const failed = failedSubmissionFromVerdict(wrapper, roundEndOf);
    if (!failed || wrapper.nextElementSibling?.matches('.oc-show-test')) continue;
    wrapper.after(
      el(
        'button',
        {
          class: 'oc oc-button oc-button--xs oc-show-test',
          title: 'Show the input, expected answer and your output for this test',
          onclick: (event) => {
            event.preventDefault();
            showFailedTest(failed);
          },
        },
        `Show test ${failed.passed + 1}`,
      ),
    );
  }
}

/** Opens a failed test for the submit box and the palette, also while the pill is switched off. */
function openTestsOnRequest(): void {
  onPageEvent('oc-open-test', async (request) => {
    let submission: FailedSubmission | null = (await readLiveState()).subs[String(request.id)] ?? null;
    if (!submission && request.id) {
      const stored = await browser.storage.local.get<Record<string, LiveSubmission | undefined>>(STORAGE_KEYS.lastFail);
      const lastFail = stored[STORAGE_KEYS.lastFail];
      if (lastFail && String(lastFail.id) === String(request.id)) submission = lastFail;
    }
    if (!submission && request.key && request.cid && request.verdict) {
      submission = {
        id: request.id ?? '',
        key: request.key,
        cid: request.cid,
        verdict: request.verdict,
        passed: request.passed ?? 0,
      };
    }
    if (submission) showFailedTest(submission);
  });
}

async function startLiveVerdict(handle: string): Promise<void> {
  // The stored catalog has thousands of contests, so a page without submissions does not read it.
  const hasSubmissions = document.querySelector('.submissionVerdictWrapper, tr[data-submission-id]') !== null;
  let roundEndOf = hasSubmissions ? await readRoundEnds() : knownRoundEnds();
  addTestButtons(roundEndOf);
  if (hasSubmissions && !rememberedRoundEnds())
    void roundEndsWithFirstList().then((withList) => {
      roundEndOf = withList;
      addTestButtons(withList);
    });
  const stack = toastStack();
  const toasts = new Map<string, { readonly node: HTMLElement; shown: string }>();
  let state: LiveState = await readLiveState();
  let showInTabTitle = (await getSettings()).verdictInTabTitle;
  let animate = (await getSettings()).verdictAnimation;

  const tabSignal = new TabSignalController({
    onSeen: () => {
      if (!isExtensionGone()) void browser.runtime.sendMessage({ type: 'oc-verdict-seen' }).catch(() => undefined);
    },
  });
  let isOld = false;
  onExtensionGone(() => {
    isOld = true;
    tabSignal.stop();
    draw();
  });
  onAccountChanged(() => {
    tabSignal.stop();
  });
  const showJudging = (): void => {
    tabSignal.setJudging(showInTabTitle ? judgingSignal(state, location.pathname, handle) : null);
  };
  onSettingsChanged((settings) => {
    showInTabTitle = settings.verdictInTabTitle;
    animate = settings.verdictAnimation;
    if (!showInTabTitle) tabSignal.stop();
    showJudging();
  });
  document.addEventListener('visibilitychange', () => {
    tabSignal.attentionChanged();
  });
  for (const type of ['focus', 'blur'])
    window.addEventListener(type, () => {
      tabSignal.attentionChanged();
    });
  browser.runtime.onMessage.addListener(
    (message: { type?: string } | null, _sender, sendResponse: (response: unknown) => void) => {
      if (message?.type !== 'oc-attention') return undefined;
      sendResponse({ visible: document.visibilityState === 'visible', focused: document.hasFocus() });
      return true;
    },
  );

  const save = async (mutate: (state: LiveState) => void): Promise<void> => {
    state = await updateLiveState(mutate);
  };

  // The page knows of a round that was made longer after the submission was sent.
  const hasTestToShow = (submission: LiveSubmission): boolean =>
    canShowFailedTest(submission) && !roundEndOf(submission.cid ?? 0);

  const fillToast = (node: HTMLElement, submission: LiveSubmission): void => {
    const isLost = isOld && !submission.doneAt;
    const verdict = submission.doneAt ? submission.verdict : noticedVerdict(submission)?.verdict;
    const look = isLost ? 'plain' : verdict === undefined ? 'run' : verdictTone(verdict);
    const markPaths = look === 'run' ? null : TONE_ICONS[look];
    node.className = `oc oc-toast oc-live-pill${look === 'plain' ? '' : ` oc-toast--${look}`}`;
    node.replaceChildren(
      el('span', { class: 'oc-toast__mark' }, markPaths ? lineIcon(markPaths, 14) : null),
      isLost
        ? el('div', { class: 'oc-toast__body' }, [
            keepUntranslated(el('div', { class: 'oc-toast__title' }, liveFactsText(submission))),
            el('div', { class: 'oc-toast__text' }, 'Reload the page to see the verdict.'),
          ])
        : el('a', { class: 'oc-toast__body', href: liveSubmissionLink(submission), title: 'Open the submission' }, [
            keepUntranslated(el('div', { class: 'oc-toast__title' }, liveStatusText(submission, state))),
            keepUntranslated(el('div', { class: 'oc-toast__text' }, liveFactsText(submission))),
          ]),
      isLost
        ? el(
            'button',
            {
              class: 'oc-button oc-button--sm',
              'data-oc-works-alone': 'verdict-reload',
              onclick: () => void reloadUnlessTextIsLost(),
            },
            'Reload',
          )
        : '',
      ...(hasTestToShow(submission) && !isOld
        ? [
            el(
              'button',
              {
                class: 'oc-button oc-button--sm oc-live-view',
                title: `Show the input, expected answer and your output of test ${submission.passed + 1}`,
                onclick: () => {
                  showFailedTest(submission);
                },
              },
              'View test',
            ),
          ]
        : []),
      el(
        'button',
        {
          class: 'oc-button oc-button--ghost oc-button--icon oc-button--sm',
          title: 'Dismiss',
          'aria-label': 'Dismiss',
          'data-oc-works-alone': 'verdict-dismiss',
          onclick: () => {
            if (isExtensionGone()) {
              Reflect.deleteProperty(state.subs, String(submission.id));
              draw();
              return;
            }
            void save((current) => {
              const followed = current.subs[String(submission.id)];
              if (!followed) return;
              if (followed.doneAt) Reflect.deleteProperty(current.subs, String(submission.id));
              else followed.pillClosed = true;
            }).then(draw);
          },
        },
        lineIcon(['M18 6 6 18', 'M6 6l12 12']),
      ),
    );
  };

  // A toast that is still shown keeps its element, so it does not enter again each time the state is saved.
  function draw(): void {
    const shown = Object.values(state.subs)
      .filter((submission) => isSentBy(submission, handle) && !submission.pillClosed && !isShownInBox(submission.id))
      .sort((a, b) => a.t - b.t);
    const shownIds = new Set(shown.map((submission) => String(submission.id)));
    for (const [id, toast] of toasts) {
      if (shownIds.has(id)) continue;
      toasts.delete(id);
      dismissToast(toast.node);
    }
    for (const submission of shown) {
      const id = String(submission.id);
      const text = JSON.stringify({
        ...submission,
        status: liveStatusText(submission, state),
        test: hasTestToShow(submission),
        isOld,
      });
      const toast = toasts.get(id);
      if (toast?.shown === text) continue;
      const node = toast?.node ?? el('div', { role: 'status', 'data-id': id });
      const landed = !!toast && !!submission.doneAt && !(JSON.parse(toast.shown) as LiveSubmission).doneAt;
      fillToast(node, submission);
      if (toast) toast.shown = text;
      else {
        toasts.set(id, { node, shown: text });
        stack.append(node);
      }
      if (landed && animate && document.visibilityState === 'visible') {
        playVerdictBloom(node, submission.verdict, {
          word: node.querySelector('.oc-toast__title'),
          dot: node.querySelector('.oc-toast__mark'),
        });
      }
    }
  }

  /**
   * Status pages: Codeforces' own rows are a free live signal, read into the pill and the title at once (D96). A row
   * that still waits after the API gave the verdict lost Codeforces' push connection and gets the verdict written in.
   */
  const rowsShown = new Map<string, boolean>();
  function syncRows(): void {
    const failed: LiveSubmission[] = [];
    const updates: [string, Partial<LiveSubmission>][] = [];
    for (const rowElement of statusRows().slice(0, 20)) {
      const row = readNativeRow(rowElement);
      if (!row) continue;
      const wasWaiting = rowsShown.get(row.id);
      rowsShown.set(row.id, row.waiting);
      const followed = state.subs[row.id];
      if (!followed) continue;
      const patch = rowPatchFor(row, followed);
      if (patch) {
        applyRowPatch(rowElement, patch);
        continue;
      }
      if (wasWaiting && !row.waiting && animate && document.visibilityState === 'visible') {
        playRowBloom(rowElement, row.verdict);
      }
      const update = updateFromRow(followed, row, Date.now());
      if (update) updates.push([row.id, update]);
    }
    if (!updates.length) return;
    void save((current) => {
      for (const [id, update] of updates) {
        const followed = current.subs[id];
        if (!followed || followed.doneAt) continue;
        Object.assign(followed, update);
        if (followed.doneAt && followed.verdict !== 'OK') failed.push({ ...followed });
      }
    }).then(() => rememberFailed(failed));
  }

  const waiting = findWaitingSubmissions(handle, roundEndOf);
  if (waiting.length) {
    void save((current) => {
      for (const submission of waiting) {
        const id = String(submission.id);
        if (current.subs[id]) continue;
        dropFinishedSubmissions(current, submission.key);
        current.subs[id] = { ...submission, handle, t: Date.now(), verdict: '', passed: 0 };
      }
    });
  }
  draw();
  showJudging();
  onBoxVerdictChanged(draw);
  onVerdictNoticed(draw);
  await startLivePoller(handle);
  if (/\/(status|my)\b|\/submissions\//.test(location.pathname)) {
    syncRows();
    observeStatusRows(syncRows);
  }
  browser.storage.onChanged.addListener((changes, area) => {
    const change = changes[STORAGE_KEYS.liveVerdicts];
    if (area !== 'local' || !change) return;
    const before = state.subs;
    state = (change.newValue as LiveState | undefined) ?? { subs: {}, owner: null };
    for (const [id, submission] of Object.entries(state.subs)) {
      if (!isSentBy(submission, handle)) continue;
      const previous = before[id];
      const verdictSound = newVerdictSound(previous, submission, isShownInBox(id));
      if (verdictSound && document.visibilityState === 'visible')
        void playVerdictSoundOnce(id, verdictSound, liveStatusText(submission));
      if (
        previous &&
        !submission.doneAt &&
        !noticedVerdict(submission) &&
        submission.passed > previous.passed &&
        !isShownInBox(id) &&
        document.hasFocus()
      )
        playSound('judging-progress');
      if (submission.doneAt && previous && !previous.doneAt) {
        markJudgedRow(submission);
        if (showInTabTitle && isSubmissionOfPage(submission, location.pathname)) {
          tabSignal.showResult({
            kind: 'result',
            id,
            verdict: submission.verdict,
            passed: submission.passed,
            testset: submission.testset,
          });
        } else {
          tabSignal.restartLookTimer();
        }
      }
    }
    draw();
    showJudging();
    if (rowsShown.size) syncRows();
  });
}
