import { el } from '@/core/dom/create-element';
import { IS_MAC, shortcutLabel } from '@/core/dom/keyboard';
import { RICH_ICONS } from '@/platforms/codeforces/rich-editor/icons';
import { RichActions } from '@/platforms/codeforces/rich-editor/rich-actions';
import { buildRichTools, type RichTools } from '@/platforms/codeforces/rich-editor/rich-tools';
import { WritingFrame } from '@/platforms/codeforces/rich-editor/writing-frame';
import { notSentWords, unknownWords } from '@/platforms/codeforces/send-outcome';
import { textFontRule } from '@/platforms/codeforces/skin/early-fonts';
import { maskIcon } from '@/platforms/codeforces/ui/mask-icon';

import { type Dressing, dressTalk } from './dressing';
import { isSourceShown, type NativeTalk } from './native-talk';
import { watchSend } from './send-watch';

/** Codeforces adds its Drafts button 2.5 s after the form. */
const DRAFTS_CHECK_MS = 500;

export interface TalkContext {
  readonly handle: string;
  /** Runs an event handler; an error in it gives the form back to Codeforces. */
  readonly guard: (work: () => void) => void;
  readonly isExtensionGone: () => boolean;
}

/**
 * The message window on Codeforces' own form: its tools press the site's buttons, and the site's editor stays the owner
 * of the text and of what is sent.
 */
export class TalkFace {
  readonly native: NativeTalk;
  readonly #context: TalkContext;
  readonly #page: Document;
  readonly #dressing: Dressing;
  readonly #writing: WritingFrame;
  readonly #tools: RichTools;
  readonly #actions: RichActions;
  readonly #life = new AbortController();
  readonly #own: HTMLElement[] = [];
  readonly #hint: HTMLElement;
  readonly #question: HTMLElement;
  readonly #questionWords = el('p', { id: 'oc-talk-question' });
  readonly #stay: HTMLButtonElement;
  readonly #leave: HTMLButtonElement;
  readonly #status: HTMLElement;
  readonly #again: HTMLButtonElement;
  readonly #talks: HTMLAnchorElement;
  readonly #rules: HTMLButtonElement;
  readonly #drafts: HTMLButtonElement;
  readonly #format: HTMLButtonElement;
  readonly #historySize: ResizeObserver;
  readonly #draftsTimer: number;
  readonly #textAtStart: string;
  #isClosing = false;
  #takeSendingAway: (() => void) | null = null;

  constructor(native: NativeTalk, context: TalkContext) {
    this.native = native;
    this.#context = context;
    const { form, frame, tools } = native;
    const page = frame.contentDocument;
    if (!page) throw new Error('The frame of the message has no document');
    this.#page = page;
    this.#textAtStart = this.#html;
    this.#tools = buildRichTools(tools, (name, item) => {
      context.guard(() => {
        this.#actions.use(name, item);
      });
    });
    this.#actions = new RichActions({
      page,
      textarea: native.textarea,
      panelAfter: this.#tools.root,
      focus: () => {
        this.focus();
      },
      onChange: () => {
        this.#sync();
      },
    });
    this.#tools.root.classList.add('oc-talk-window__tools');
    this.#hint = el('span', { class: 'oc-talk-window__placeholder', 'aria-hidden': 'true' }, 'Write a message');
    this.#drafts = el(
      'button',
      {
        type: 'button',
        class: 'oc-talk-window__round',
        'aria-label': 'Drafts',
        'data-tip': 'Drafts of your account',
        hidden: true,
        onclick: () => {
          this.#nativeDrafts?.click();
        },
      },
      maskIcon(RICH_ICONS.drafts, 'oc-rich-editor__icon', 20),
    );
    this.#format = el(
      'button',
      {
        type: 'button',
        class: 'oc-talk-window__round',
        'aria-label': 'Formatting',
        'aria-expanded': 'false',
        'data-tip': 'Formatting',
        onclick: () => {
          this.#showTools(this.#format.ariaExpanded !== 'true');
          this.focus();
        },
      },
      maskIcon(RICH_ICONS.letters, 'oc-rich-editor__icon', 20),
    );
    this.#stay = el('button', {
      type: 'button',
      class: 'oc-button oc-button--primary',
      onclick: () => {
        this.#keepWriting();
      },
    });
    this.#leave = el('button', {
      type: 'button',
      class: 'oc-button',
      onclick: () => {
        this.#close();
      },
    });
    this.#question = el('div', { class: 'oc-talk-window__question', role: 'alertdialog', hidden: true }, [
      this.#questionWords,
      this.#stay,
      this.#leave,
    ]);
    this.#question.setAttribute('aria-labelledby', 'oc-talk-question');
    this.#status = el('span', { class: 'oc-talk-window__status', role: 'status' });
    const lead = el('div', { class: 'oc-talk-window__lead' }, [this.#format, this.#drafts]);
    const arrow = el(
      'span',
      { class: 'oc-talk-window__arrow', 'aria-hidden': 'true' },
      maskIcon(RICH_ICONS.send, 'oc-rich-editor__icon', 20),
    );
    this.#again = el(
      'button',
      {
        type: 'button',
        class: 'oc-talk-window__link',
        hidden: true,
        onclick: () => {
          native.send.click();
        },
      },
      'Try again',
    );
    // Its own tab, so the text here stays.
    this.#talks = el(
      'a',
      { class: 'oc-talk-window__link', href: '/usertalk', target: '_blank', rel: 'noopener', hidden: true },
      'Look in Talks',
    );
    this.#rules = el(
      'button',
      {
        type: 'button',
        class: 'oc-talk-window__link',
        'aria-expanded': 'false',
        onclick: () => {
          const isShown = form.toggleAttribute('data-oc-talk-rules');
          this.#rules.setAttribute('aria-expanded', String(isShown));
        },
      },
      'Rules for messages',
    );
    const foot = el('div', { class: 'oc-talk-window__foot' }, [
      this.#status,
      this.#again,
      this.#talks,
      el('span', { class: 'oc-talk-window__keys' }, `${shortcutLabel('Mod-Enter')} sends, Enter starts a new line`),
      this.#rules,
    ]);
    this.#dressing = dressTalk(native, context.handle);
    try {
      const { person, handle, picture, history } = this.#dressing;
      this.#rules.hidden = !history || !this.#dressing.hasRules;
      if (!person) this.#own.push(el('h2', { class: 'oc-talk-window__title' }, 'New message'));
      if (!history)
        this.#own.push(
          el('div', { class: 'oc-talk-window__hello' }, [
            picture ? el('img', { src: picture, alt: '' }) : null,
            el('p', {}, handle ? `Write to ${handle}` : 'Write a message'),
            el('span', {}, 'There are no messages here yet.'),
          ]),
        );
      this.#own.push(this.#tools.root, this.#hint, this.#question, lead, arrow, foot);
      this.#tools.root.hidden = true;
      form.append(...this.#own);
      this.#writing = new WritingFrame(frame, page, textFontRule);
      if (handle) this.#hint.textContent = `Write to ${handle}`;
      frame.title = handle ? `Message to ${handle}` : 'Message';
      this.#listen();
      this.#historySize = this.#keepNewestInView();
      this.#draftsTimer = window.setInterval(() => {
        context.guard(() => {
          this.#drafts.hidden = !this.#nativeDrafts;
        });
      }, DRAFTS_CHECK_MS);
      this.#sync();
    } catch (error) {
      this.#dressing.undress();
      for (const node of this.#own) node.remove();
      throw error;
    }
  }

  focus(): void {
    if (isSourceShown(this.native)) {
      this.native.textarea.focus();
      return;
    }
    this.native.frame.contentWindow?.focus();
    this.#page.body.focus();
  }

  /** After a change of the theme. */
  paint(): void {
    this.#writing.paint();
  }

  /** Gives the form back to Codeforces with the text as it stands. */
  remove(): void {
    this.#life.abort();
    window.clearInterval(this.#draftsTimer);
    this.#historySize.disconnect();
    this.#writing.remove();
    this.#actions.remove();
    for (const node of this.#own) node.remove();
    this.native.frame.removeAttribute('title');
    this.native.form.removeAttribute('data-oc-talk-written');
    this.native.form.removeAttribute('data-oc-talk-source');
    this.native.form.removeAttribute('data-oc-talk-rules');
    this.native.form.removeAttribute('data-oc-talk-sending');
    this.native.form.removeAttribute('data-oc-talk-stepped');
    this.#dressing.undress();
  }

  get #html(): string {
    return isSourceShown(this.native) ? this.native.textarea.value : this.#page.body.innerHTML;
  }

  get #isEmpty(): boolean {
    if (isSourceShown(this.native))
      return !this.native.textarea.value.replaceAll(/<\/?(?:p|br|div)\/?>|&nbsp;/g, '').trim();
    const { body } = this.#page;
    return !body.textContent.trim() && !body.querySelector('img, hr, table, li');
  }

  get #hasNewText(): boolean {
    return !this.#isEmpty && this.#html !== this.#textAtStart;
  }

  get #nativeDrafts(): HTMLElement | null {
    return this.native.form.querySelector<HTMLElement>('.drafts-show-drafts:not(.drafts-prototype)');
  }

  #listen(): void {
    const { signal } = this.#life;
    const { textarea, send } = this.native;
    const { guard } = this.#context;
    const sync = (): void => {
      guard(() => {
        this.#sync();
      });
    };
    for (const type of ['input', 'selectionchange', 'click']) this.#page.addEventListener(type, sync, { signal });
    // "Use it" of the drafts writes into the frame without an event.
    const changes = new MutationObserver(sync);
    changes.observe(this.#page.body, { childList: true, subtree: true, characterData: true });
    signal.addEventListener('abort', () => {
      changes.disconnect();
    });
    textarea.addEventListener('input', sync, { signal });
    this.#page.addEventListener(
      'keydown',
      (event) => {
        guard(() => {
          this.#onKey(event, true);
        });
      },
      { signal, capture: true },
    );
    window.addEventListener(
      'keydown',
      (event) => {
        guard(() => {
          this.#onKey(event, false);
        });
      },
      { signal, capture: true },
    );
    document.addEventListener(
      'click',
      (event) => {
        if (this.#isClosing || !(event.target instanceof Element)) return;
        if (!event.target.closest('#facebox_overlay, #facebox a.close') || !this.#hasNewText) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        guard(() => {
          this.#ask();
        });
      },
      { signal, capture: true },
    );
    send.addEventListener(
      'click',
      () => {
        this.#say('');
        // The site's own handlers run after this one, and switch Send off when they take the message.
        window.setTimeout(() => {
          guard(() => {
            if (send.disabled && !signal.aborted) this.#showSending(true);
          });
        });
      },
      { signal },
    );
    watchSend(send, signal, {
      onLeave: () => {
        guard(() => {
          this.#takeSendingAway?.();
          this.#takeSendingAway = this.#dressing.showSending(this.#words());
        });
      },
      onNotSent: () => {
        guard(() => {
          this.#endSending(`${notSentWords('message')} Your text is still here.`);
          this.#again.hidden = false;
        });
      },
      onNoAnswer: () => {
        guard(() => {
          this.#say(`No answer from Codeforces. ${unknownWords('message')}`);
          this.#talks.hidden = false;
        });
      },
      onReturn: () => {
        guard(() => {
          this.#endSending('Look in the conversation before you send this again.');
        });
      },
    });
    window.addEventListener(
      'beforeunload',
      (event) => {
        // Codeforces keeps drafts only now and then, and nothing of a private message is kept by us (D262).
        if (this.#hasNewText && !send.disabled && !this.#isClosing) event.preventDefault();
      },
      { signal },
    );
  }

  #onKey(event: KeyboardEvent, isInFrame: boolean): void {
    const { form, send, tools } = this.native;
    if (event.isComposing) return;
    const isInForm = isInFrame || (event.target instanceof Node && form.contains(event.target));
    const isMod = IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    const stop = (): void => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && isInForm && !this.#actions.holds(event.target)) {
      stop();
      if (event.repeat || !this.#question.hidden) return;
      if (this.#isEmpty) this.focus();
      else send.click();
    } else if (event.key === 'Escape') this.#onEscape(isInFrame, stop);
    else if (isInFrame && event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      stop();
      this.#moveFocus(this.native.frame, event.shiftKey);
    } else if (isInFrame && isMod && !event.shiftKey && !event.altKey && event.code === 'KeyK') {
      if (!tools.querySelector(':scope > li.createLink')) return;
      stop();
      this.#showTools(true);
      this.#actions.openLink();
    } else if (!isInFrame && event.key === 'Tab' && !document.querySelector('.drafts-popup')?.checkVisibility()) {
      stop();
      this.#moveFocus(document.activeElement, event.shiftKey);
    }
  }

  #onEscape(isInFrame: boolean, stop: () => void): void {
    const list = document.querySelector<HTMLElement>('.drafts-popup');
    if (list?.checkVisibility()) {
      // The site closes both layers for one Esc, and the message with them.
      stop();
      list.querySelector<HTMLElement>('.drafts-close')?.click();
      this.focus();
    } else if (this.#actions.close()) {
      stop();
    } else if (!this.#question.hidden) {
      stop();
      this.#keepWriting();
    } else if (this.#hasNewText) {
      stop();
      this.#ask();
    } else if (isInFrame) {
      stop();
      this.#close();
    }
  }

  /**
   * The popup covers the page, so Tab goes round inside it, in the order a person sees. The site's form stays in its
   * own order, because a frame that moves loses its text.
   */
  #moveFocus(from: Element | null, isBack: boolean): void {
    const { form, content, close, frame, textarea, send } = this.native;
    const { person, history } = this.#dressing;
    const order = [
      ...[close, person, history, null, this.#tools.root, null, this.#question],
      ...[this.#format, this.#drafts, frame, textarea],
    ];
    const rank = (node: Element): number => {
      if (node === send) return order.length;
      if (this.#actions.holds(node)) return 5;
      const at = order.findIndex((part) => part?.contains(node));
      return at < 0 ? 3 : at;
    };
    const root = content.parentElement ?? content;
    const stops = [
      ...root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, iframe, [tabindex]'),
    ]
      .filter((node) => node.tabIndex >= 0 && node.checkVisibility({ visibilityProperty: true }))
      .filter((node) => !(node instanceof HTMLInputElement && node.type === 'hidden'))
      .sort((one, other) => rank(one) - rank(other));
    const at = stops.findIndex((node) => node === from);
    const next = isBack ? stops.at(at < 0 ? -1 : at - 1) : stops[(at + 1) % stops.length];
    if (next === frame) this.focus();
    else next?.focus();
    // Chrome draws no focus ring after a key in another document, and the frame is one.
    if (from !== frame || !next || next === frame) return;
    form.setAttribute('data-oc-talk-stepped', '');
    next.addEventListener(
      'blur',
      () => {
        form.removeAttribute('data-oc-talk-stepped');
      },
      { once: true, signal: this.#life.signal },
    );
  }

  #sync(): void {
    const isSource = isSourceShown(this.native);
    this.native.form.toggleAttribute('data-oc-talk-source', isSource);
    this.native.form.toggleAttribute('data-oc-talk-written', !this.#isEmpty);
    this.#hint.hidden = isSource || !this.#isEmpty;
    this.#tools.sync(this.#page, isSource);
    // The notice about an update may have opened before there was a text to copy.
    if (!this.#isEmpty && !this.#status.textContent && this.#context.isExtensionGone())
      this.#say('Overclock was updated or turned off. Copy your message before you reload the page.');
  }

  #showTools(isShown: boolean): void {
    if (!isShown) this.#actions.remove();
    this.#tools.root.hidden = !isShown;
    this.#format.setAttribute('aria-expanded', String(isShown));
  }

  #say(words: string): void {
    this.#status.textContent = words;
    this.#again.hidden = true;
    this.#talks.hidden = true;
  }

  #showSending(isSending: boolean): void {
    this.native.form.toggleAttribute('data-oc-talk-sending', isSending);
    if (isSending) this.#say('Sending');
  }

  #endSending(words: string): void {
    this.#takeSendingAway?.();
    this.#takeSendingAway = null;
    this.#showSending(false);
    this.native.send.disabled = false;
    this.#say(words);
    this.#drawQuestion();
  }

  /** The text of the field for the message on its way: without anything that could run in the page. */
  #words(): Node {
    const box = document.createElement('div');
    box.append(...[...this.#page.body.childNodes].map((node) => document.importNode(node, true)));
    for (const node of box.querySelectorAll('script, style, iframe, object, embed, link, form, input, button'))
      node.remove();
    for (const node of box.querySelectorAll('*'))
      for (const name of node.getAttributeNames()) if (/^on|^id$/i.test(name)) node.removeAttribute(name);
    return box;
  }

  /** While the message is on its way, closing cannot stop it, and the question must not promise that. */
  #drawQuestion(): void {
    const isOnItsWay = this.native.send.disabled;
    this.#questionWords.textContent = isOnItsWay
      ? 'Your message is on its way. It can still arrive after you close this window.'
      : `${notSentWords('message', 'yet')} Closing drops your text.`;
    this.#stay.textContent = isOnItsWay ? 'Stay here' : 'Keep writing';
    this.#leave.textContent = isOnItsWay ? 'Close' : 'Close and drop it';
  }

  #ask(): void {
    this.#actions.remove();
    this.#drawQuestion();
    this.#question.hidden = false;
    this.#question.querySelector('button')?.focus();
  }

  #keepWriting(): void {
    this.#question.hidden = true;
    this.focus();
  }

  #close(): void {
    this.#isClosing = true;
    this.native.close.click();
  }

  /**
   * The newest message is in view, and stays there while pictures and fonts change the height, until a person scrolls.
   * An answer to an older message opens at that message, as on the site.
   */
  #keepNewestInView(): ResizeObserver {
    const { history, bubbles } = this.#dressing;
    const answered = new URLSearchParams(location.search).get('talk');
    const box = bubbles.find(({ message }) => message.id === answered)?.box;
    let isAtStart = true;
    const place = (): void => {
      if (!history) return;
      for (const code of history.querySelectorAll<HTMLElement>('[data-oc-talk-part="text"] pre'))
        code.tabIndex = code.scrollWidth > code.clientWidth ? 0 : -1;
      if (!isAtStart) return;
      history.scrollTop = history.scrollHeight;
      const above = box ? box.getBoundingClientRect().top - history.getBoundingClientRect().top : 0;
      // Room for the line of the day over it.
      if (above < 0) history.scrollTop += above - 56;
    };
    const sizes = new ResizeObserver(place);
    if (!history) return sizes;
    sizes.observe(history);
    for (const child of history.children) sizes.observe(child);
    for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) {
      history.addEventListener(
        type,
        () => {
          isAtStart = false;
        },
        { signal: this.#life.signal, passive: true },
      );
    }
    place();
    return sizes;
  }
}
