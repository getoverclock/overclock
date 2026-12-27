import { restAfter } from './sent-print';

/**
 * What Overclock may say about a text that a person sent to Codeforces (D300). A text is "not posted" only when
 * Codeforces refused it or when the request that carries it can no longer start. While a request is open, or after it
 * ended without an answer, nobody knows, and the words say so. No other file writes such words
 * (`send-outcome.test.ts`).
 */
export type SentText = 'comment' | 'edit' | 'message';

/** A request that has no answer after this time is treated as one without an answer. It stays open and can still arrive. */
export const NO_ANSWER_AFTER_MS = 30_000;

const NOT_SENT: Readonly<Record<SentText, string>> = {
  comment: 'Not posted',
  edit: 'Not saved on Codeforces',
  message: 'Not sent',
};

/** Only for a text that is certain not to arrive. `yet`: nothing was sent, and the next step is with the person. */
export const notSentWords = (what: SentText, yet = ''): string => `${NOT_SENT[what]}${yet && ` ${yet}`}.`;

/** For a text whose request got no answer. */
export const unknownWords = (what: SentText): string =>
  ({
    comment: 'We do not know whether your comment was posted.',
    edit: 'We do not know whether your change was saved.',
    message: 'Your message can still arrive.',
  })[what];

/** What was written after the press, when the text of the print `sent` arrived. An edit is one whole text, so any change of it counts whole. */
export function wordsAfterSend(what: SentText, sent: string, now: string): string {
  const rest = restAfter(sent, now);
  return rest === '' || (rest && what !== 'edit') ? rest : now;
}
