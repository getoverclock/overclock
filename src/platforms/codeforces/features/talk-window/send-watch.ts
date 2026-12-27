import { NO_ANSWER_AFTER_MS } from '@/platforms/codeforces/send-outcome';

/** The site asks here, before it sends, whether the person must confirm the message. */
const QUESTION = '/data/usertalk';
/** The site's code runs right after the answer, and its question to the person blocks every timer. */
const SETTLE_MS = 1000;

export interface SendSteps {
  /** The message goes to Codeforces with the page that leaves. Codeforces has not accepted it yet. */
  readonly onLeave: () => void;
  readonly onNotSent: () => void;
  /** The request is still open after a long time. Its answer can still send the message. */
  readonly onNoAnswer: () => void;
  /** The person came back to this page. Only the conversation can tell whether the message arrived. */
  readonly onReturn: () => void;
}

/**
 * Codeforces switches Send off for its question to the server and never on again when the person answers "Cancel" or
 * the request fails. Once that request has ended and the page does not leave, `onNotSent` may switch it on. While the
 * request is open nothing happens, so a message is never sent twice.
 */
export function watchSend(
  send: HTMLInputElement,
  signal: AbortSignal,
  { onLeave, onNotSent, onNoAnswer, onReturn }: SendSteps,
): void {
  let isLeaving = false;
  let slow = 0;
  send.addEventListener(
    'click',
    () => {
      clearTimeout(slow);
      slow = window.setTimeout(() => {
        if (!signal.aborted && send.disabled) onNoAnswer();
      }, NO_ANSWER_AFTER_MS);
    },
    { signal },
  );
  window.addEventListener(
    'beforeunload',
    () => {
      if (!send.disabled) return;
      isLeaving = true;
      onLeave();
    },
    { signal },
  );
  window.addEventListener(
    'pageshow',
    ({ persisted }) => {
      if (!persisted || !isLeaving) return;
      isLeaving = false;
      onReturn();
    },
    { signal },
  );
  const answers = new PerformanceObserver((list) => {
    if (!list.getEntries().some(({ name }) => new URL(name).pathname === QUESTION)) return;
    window.setTimeout(() => {
      if (!signal.aborted && send.disabled && !isLeaving) onNotSent();
    }, SETTLE_MS);
  });
  answers.observe({ type: 'resource' });
  signal.addEventListener('abort', () => {
    answers.disconnect();
    clearTimeout(slow);
  });
}
