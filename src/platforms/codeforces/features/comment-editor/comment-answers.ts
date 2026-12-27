/** What the page listener (`src/entrypoints/comment-answers.ts`) says about one request of the comment form. */
export interface CommentAnswer {
  readonly call: 'preview' | 'check' | 'post' | 'draft';
  readonly phase: 'sent' | 'answered' | 'failed';
  /** HTTP status; 0 without an answer. */
  readonly status: number;
  /** The words Codeforces gives for a refusal; never a text of the user. */
  readonly refusal: string;
  readonly hasBareCode?: boolean;
  readonly isRussian?: boolean;
  readonly newCommentId?: string;
  /** The number of a `post` request on this page. The answer of an earlier one can come after a later one was sent. */
  readonly request?: number;
}

const COMMENT_ANSWER_EVENT = 'oc-comment-answer';

/** Tells the editor about a request. Runs in the page's own world, where `page-events.ts` does not reach. */
export function sayCommentAnswer(answer: CommentAnswer): void {
  document.dispatchEvent(new CustomEvent(COMMENT_ANSWER_EVENT, { detail: JSON.stringify(answer) }));
}

/** Calls `listener` for every request of the comment form until `signal` ends. */
export function onCommentAnswer(listener: (answer: CommentAnswer) => void, signal: AbortSignal): void {
  document.addEventListener(
    COMMENT_ANSWER_EVENT,
    (event) => {
      // A string, because Firefox and Chrome hide objects of the page's world from the extension's.
      const { detail } = event as CustomEvent<unknown>;
      if (typeof detail === 'string') listener(JSON.parse(detail) as CommentAnswer);
    },
    { signal },
  );
}

const DROP_CHECK_EVENT = 'oc-comment-drop-check';

/**
 * Ends the open check of a text. The site sends the comment only after a good answer to the check, so that comment can
 * then never arrive. The answer, a failed check, is heard before this returns.
 */
export function dropOpenCheck(): void {
  document.dispatchEvent(new CustomEvent(DROP_CHECK_EVENT));
}

/** Runs in the page's own world. */
export function onDropOpenCheck(listener: () => void): void {
  document.addEventListener(DROP_CHECK_EVENT, listener);
}
