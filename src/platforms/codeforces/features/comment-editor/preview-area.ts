import { el } from '@/core/dom/create-element';
import { NO_ANSWER_AFTER_MS } from '@/platforms/codeforces/send-outcome';

import { type CommentAnswer, onCommentAnswer } from './comment-answers';
import { messageRow } from './messages';
import { localeOf, type NativeForm, pressPreview } from './native-form';
import { PreviewPacer } from './preview-pacer';
import { writeWords } from './written-words';

const SLOW_AFTER_MS = 2500;
const WAITING = 'Waiting for Codeforces…';
const SAFE = 'Your text is still here.';

interface PreviewHooks {
  /** The preview became older than the text, or is of the present text again. */
  readonly onStale: (isStale: boolean) => void;
  readonly onReady: () => void;
  readonly onHide: () => void;
  readonly announce: (words: string) => void;
}

/**
 * The preview: the answer of the site, drawn by the site in its own box, under or beside the text. This is its head,
 * its waiting line and its failures. `refreshNow` and `refreshAfterPause` never ask more than once in 3 seconds.
 */
export class PreviewArea {
  readonly root: HTMLElement;
  readonly #status = el('small', {});
  readonly #body = el('div', {});
  readonly #pacer: PreviewPacer;
  #timers: number[] = [];
  #isWaiting = false;
  /** The text and language of the preview that is shown; null without one. */
  #shown: string | null = null;
  #asked = '';

  constructor(
    private readonly native: NativeForm,
    private readonly hooks: PreviewHooks,
  ) {
    this.#pacer = new PreviewPacer(this.#press);
    this.root = el('div', { class: 'oc-comment-editor__preview', role: 'region', 'aria-label': 'Codeforces preview' }, [
      el('div', { class: 'oc-comment-editor__preview-head' }, [
        el('strong', {}, 'Codeforces preview'),
        this.#status,
        el(
          'button',
          { type: 'button', class: 'oc-button oc-button--sm oc-button--ghost', onclick: hooks.onHide },
          'Hide',
        ),
      ]),
      this.#body,
    ]);
    this.#show('off');
  }

  get isOpen(): boolean {
    return this.native.form.getAttribute('data-oc-preview') !== 'off';
  }

  refreshNow(): void {
    this.#waiting();
    this.hooks.announce('Preview is loading');
    this.#pacer.refreshNow();
  }

  refreshAfterPause(pauseMs: number): void {
    this.#pacer.refreshAfterPause(pauseMs);
  }

  hide(): void {
    this.#stop();
    this.#pacer.stop();
    this.#shown = null;
    this.#show('off');
    this.hooks.onStale(false);
  }

  hear({ phase, refusal, status }: CommentAnswer): void {
    if (phase === 'sent') return;
    this.#pacer.settled();
    if (!this.#isWaiting) return;
    if (phase === 'failed') {
      this.#fail(status === 200 ? `Codeforces sent a page and no preview. You may be signed out. ${SAFE}` : null);
    } else if (refusal) this.#fail(`Codeforces says: ${refusal}`);
    else {
      this.#stop();
      this.#shown = this.#asked;
      this.#body.replaceChildren();
      this.#show('shown');
      this.textChanged();
      this.hooks.announce('Preview is ready. Only you can see it.');
      this.hooks.onReady();
    }
  }

  /** Marks a preview that is older than the text. Runs on every key press, so it only compares. */
  textChanged(): void {
    if (this.#shown === null || this.#isWaiting) return;
    const isStale = this.#shown !== this.#present();
    this.native.form.toggleAttribute('data-oc-preview-old', isStale);
    writeWords(this.#status, isStale ? 'Your text changed after this preview.' : 'Only you can see this.');
    this.hooks.onStale(isStale);
  }

  stop(): void {
    this.#stop();
    this.#pacer.stop();
  }

  readonly #press = (): void => {
    this.#asked = this.#present();
    this.#waiting();
    const sent: CommentAnswer[] = [];
    const press = new AbortController();
    onCommentAnswer((answer) => sent.push(answer), press.signal);
    pressPreview(this.native);
    press.abort();
    if (!sent.length) {
      this.#pacer.settled();
      this.#fail(null);
      return;
    }
    this.#timers.push(
      window.setTimeout(() => {
        writeWords(this.#status, 'Codeforces is slow. Still waiting. You can go on writing.');
      }, SLOW_AFTER_MS),
      window.setTimeout(() => {
        this.#pacer.settled();
        this.#fail(null);
      }, NO_ANSWER_AFTER_MS),
    );
  };

  #present(): string {
    return localeOf(this.native) + this.native.textarea.value;
  }

  #waiting(): void {
    this.#stop();
    this.#isWaiting = true;
    writeWords(this.#status, WAITING);
    this.#body.replaceChildren(
      ...(this.#shown === null
        ? [el('div', { class: 'oc-comment-editor__waiting' }, el('span', { class: 'oc-spinner' }))]
        : []),
    );
    this.native.form.toggleAttribute('data-oc-preview-old', this.#shown !== null);
    this.#show(this.#shown === null ? 'waiting' : 'shown');
  }

  #fail(words: string | null): void {
    const text = words ?? `Codeforces did not answer. ${SAFE}`;
    this.#stop();
    this.#shown = null;
    writeWords(this.#status, '');
    this.#body.replaceChildren(
      messageRow({
        kind: 'bad',
        text,
        actions: [
          {
            label: 'Try again',
            run: () => {
              this.refreshNow();
            },
          },
        ],
      }),
    );
    this.#show('failed');
    this.hooks.onStale(false);
    this.hooks.announce(text);
  }

  #show(state: 'off' | 'waiting' | 'shown' | 'failed'): void {
    this.native.form.setAttribute('data-oc-preview', state);
    this.root.hidden = state === 'off';
  }

  #stop(): void {
    this.#timers.forEach(clearTimeout);
    this.#timers = [];
    this.#isWaiting = false;
  }
}
