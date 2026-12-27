import { NO_ANSWER_AFTER_MS } from '@/platforms/codeforces/send-outcome';

import type { CommentAnswer } from './comment-answers';

/** Where one Post stands. `stage` drives what the foot of the editor shows. */
export type PostState =
  | { readonly stage: 'idle' }
  | { readonly stage: 'checking' }
  | { readonly stage: 'sending'; readonly isSlow: boolean }
  | { readonly stage: 'posted'; readonly commentId: string }
  /** Codeforces shows its own question about the code or the language, and nothing was sent. */
  | { readonly stage: 'asked'; readonly about: 'code' | 'language' }
  /** The form itself or Codeforces said no. */
  | { readonly stage: 'refused'; readonly words: string }
  /**
   * The check failed, and the site sends the comment only after a good answer to it, so nothing can arrive.
   * `isPage`: the answer was a page instead of data, as after a sign out.
   */
  | { readonly stage: 'not-sent'; readonly isPage: boolean }
  /** `open`: the request that still runs. A late answer to the check makes the site send the comment. */
  | { readonly stage: 'unknown'; readonly isPage: boolean; readonly open: 'check' | 'post' | null };

export const SLOW_AFTER_MS = 3000;
/** The site's submit handler sends in the same turn; this is only the margin of a slow computer. */
const NOTHING_SENT_AFTER_MS = 400;

/**
 * Follows a Post through the site's requests: the check of the text, then the comment itself. It never sends anything.
 * An answer that comes after `unknown` still counts, so a late success ends well.
 */
export class PostWatch {
  #state: PostState = { stage: 'idle' };
  #timers: number[] = [];

  constructor(private readonly onChange: (state: PostState) => void) {}

  get isBusy(): boolean {
    return ['checking', 'sending', 'posted'].includes(this.#state.stage);
  }

  /** The check has no answer yet, so the site has not sent the comment and may still do it. */
  get hasOpenCheck(): boolean {
    return this.#state.stage === 'checking' || (this.#state.stage === 'unknown' && this.#state.open === 'check');
  }

  /** The comment left and has no answer yet. */
  get hasOpenPost(): boolean {
    return this.#state.stage === 'unknown' && this.#state.open === 'post';
  }

  /** Call right before the native Post is pressed. */
  pressed(): void {
    this.#go({ stage: 'checking' });
    this.#after(NOTHING_SENT_AFTER_MS, { stage: 'refused', words: '' });
  }

  hear({ call, phase, status, refusal, ...answer }: CommentAnswer): void {
    if (this.#state.stage === 'posted') return;
    if (call === 'check') {
      if (phase === 'sent') {
        this.#go({ stage: 'checking' });
        this.#after(NO_ANSWER_AFTER_MS, { stage: 'unknown', isPage: false, open: 'check' });
      } else if (!this.hasOpenCheck) {
        // The comment is sent inside the success handler of the check, before the check is reported as answered.
        return;
      } else if (phase === 'failed') this.#go({ stage: 'not-sent', isPage: status === 200 });
      else this.#go({ stage: 'asked', about: answer.hasBareCode ? 'code' : 'language' });
    }
    if (call !== 'post') return;
    if (phase === 'sent') {
      this.#go({ stage: 'sending', isSlow: false });
      this.#after(SLOW_AFTER_MS, { stage: 'sending', isSlow: true });
      this.#after(NO_ANSWER_AFTER_MS, { stage: 'unknown', isPage: false, open: 'post' });
    } else if (phase === 'failed') this.#go({ stage: 'unknown', isPage: status === 200, open: null });
    else if (answer.newCommentId && !refusal) this.#go({ stage: 'posted', commentId: answer.newCommentId });
    else this.#go({ stage: 'refused', words: refusal });
  }

  stop(): void {
    this.#timers.forEach(clearTimeout);
    this.#timers = [];
  }

  #go(state: PostState): void {
    this.stop();
    this.#state = state;
    this.onChange(state);
  }

  #after(ms: number, state: PostState): void {
    this.#timers.push(
      window.setTimeout(() => {
        this.#state = state;
        this.onChange(state);
      }, ms),
    );
  }
}
