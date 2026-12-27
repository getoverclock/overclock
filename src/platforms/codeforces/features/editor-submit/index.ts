import type { ContentFeature } from '@/core/features/content-feature';
import { logError } from '@/core/features/error-log';
import { isExtensionGone } from '@/core/features/extension-context';
import { codeSize } from '@/core/format/code-size';
import { askEditorKeeper, onEditorNews, type WaitingRequest } from '@/platforms/codeforces/editor-submit/messages';
import { onEditorSubmitOptionsChanged, readEditorSubmitOptions } from '@/platforms/codeforces/editor-submit/options';
import { languageDoubt } from '@/platforms/codeforces/editor-submit/request';
import type { drawRequestCard, NotSent, RequestCard } from '@/platforms/codeforces/editor-submit/request-card';
import { type NoSubmitBox, type SubmitBox, submitBoxOfPage } from '@/platforms/codeforces/editor-submit/submit-box';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { focusedElement, isTypingField } from '@/platforms/codeforces/shortcut-keys';
import { loadTabScript } from '@/platforms/codeforces/tab-scripts';
import { languagePicker } from '@/platforms/codeforces/ui/language-picker';
import { readProblemTitle } from '@/platforms/codeforces/ui/problem-title';
import { showToast } from '@/platforms/codeforces/ui/toast-stack';

declare global {
  interface Window {
    /** Set by the script of the card, which a tab loads when its first code arrives. */
    ocDrawEditorRequestCard?: typeof drawRequestCard;
  }
}

const BOX_WAIT_MS = 15_000;

async function loadCard(): Promise<typeof drawRequestCard> {
  if (!window.ocDrawEditorRequestCard) await loadTabScript('editor-request-card');
  if (!window.ocDrawEditorRequestCard) throw new Error('The card script did not load');
  return window.ocDrawEditorRequestCard;
}

const boxOrReason = (): Promise<SubmitBox | NoSubmitBox> =>
  Promise.race([
    submitBoxOfPage(),
    new Promise<NoSubmitBox>((resolve) => {
      setTimeout(() => {
        resolve({ refusal: 'This page has no submit box of Overclock.' });
      }, BOX_WAIT_MS);
    }),
  ]);

/** The box's language list with its choice, for the card; the box takes the choice only when the person submits. */
function copyOfLanguages(box: SubmitBox): HTMLSelectElement {
  const copy = box.languageSelect.cloneNode(true) as HTMLSelectElement;
  copy.value = box.languageSelect.value;
  return copy;
}

/** Asks the worker for the one use of this code. Null when the submit box may send it now. */
async function takeRequest({ id }: WaitingRequest, box: SubmitBox): Promise<NotSent | null> {
  if (box.isBusy()) return { text: 'The submit box still works on the last code. Submit again when it is done.' };
  const answer = await askEditorKeeper('take', id).catch(() => null);
  if (!answer)
    return { text: 'Overclock did not answer. Reload the page and submit from VS Code again.', isOver: true };
  if (answer.taken) return null;
  if ('waitMs' in answer) {
    const seconds = Math.ceil(answer.waitMs / 1000);
    return {
      text: `Your last submission from the editor was a moment ago. Submit again in ${String(seconds)} ${seconds === 1 ? 'second' : 'seconds'}.`,
    };
  }
  return { text: 'This code no longer waits. Submit it from VS Code again.', isOver: true };
}

/**
 * Submitting from VS Code: tells the service worker that a Codeforces tab is open or looked at, and shows the code
 * that waits for this problem in a card over the submit box.
 */
export const editorSubmit: ContentFeature = {
  name: 'editor-submit',
  topFrameOnly: true,
  matches: () => true,
  start(url) {
    const isProblemPage = parseProblemRoute(url.pathname) !== null;
    let card: RequestCard | null = null;
    let shownId = '';
    let round = 0;
    let expiry: ReturnType<typeof setTimeout> | undefined;

    const removeCard = (): void => {
      clearTimeout(expiry);
      card?.root.remove();
      card = null;
      shownId = '';
    };

    const show = async (request: WaitingRequest, isLatest: () => boolean): Promise<void> => {
      const box = await boxOrReason();
      if (!isLatest()) return;
      if ('refusal' in box) {
        await askEditorKeeper('no-box', request.id);
        showToast({ title: `${request.key} from VS Code was not submitted`, text: box.refusal, failed: true });
        return;
      }
      const draw = await loadCard();
      if (!isLatest()) return;
      const select = copyOfLanguages(box);
      const next = draw({
        problemKey: request.key,
        problemName: readProblemTitle(),
        code: request.code,
        size: codeSize(request.code),
        isNewer: card !== null,
        languagePicker: languagePicker(select, 'start').root,
        languageSelect: select,
        doubt: (language) => languageDoubt(request.code, language),
        submit: async () => {
          const notSent = await takeRequest(request, box);
          if (notSent) return notSent;
          removeCard();
          box.panel.focus({ preventScroll: true });
          void box.submit(request.code, select.value);
          return null;
        },
        cancel: () => {
          removeCard();
          box.panel.focus({ preventScroll: true });
          void askEditorKeeper('cancel', request.id);
        },
      });
      removeCard();
      card = next;
      card.showPassedOver(request.passedOver);
      shownId = request.id;
      expiry = setTimeout(() => {
        removeCard();
        showToast({ title: `The code for ${request.key} waited 10 minutes and was dropped` });
      }, request.expiresAt - Date.now());
      const isTyping = isTypingField(focusedElement());
      box.panel.prepend(card.root);
      card.root.scrollIntoView({ block: 'nearest' });
      // On the card and not on Submit, so a key pressed for VS Code cannot send the code.
      if (!isTyping) card.root.focus({ preventScroll: true });
    };

    const sync = async (): Promise<void> => {
      if (isExtensionGone()) return;
      const thisRound = ++round;
      const request = (await readEditorSubmitOptions()).on ? await askEditorKeeper('request') : null;
      if (thisRound !== round || !isProblemPage) return;
      if (!request) removeCard();
      else if (request.id === shownId) card?.showPassedOver(request.passedOver);
      else await show(request, () => thisRound === round);
    };
    const queueSync = (): void => {
      sync().catch((error: unknown) => {
        logError('editor-submit', error);
      });
    };

    onEditorNews((news) => {
      if (news.news === 'refused') showToast({ title: 'Nothing was submitted', text: news.text, failed: true });
      else queueSync();
    });
    onEditorSubmitOptionsChanged(queueSync);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') queueSync();
    });
    window.addEventListener('focus', queueSync);
    queueSync();
  },
};
