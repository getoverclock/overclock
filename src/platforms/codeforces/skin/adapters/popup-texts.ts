import { el } from '@/core/dom/create-element';
import { currentHandle } from '@/platforms/codeforces/session';

import type { SkinAdapter } from './adapter';

/** What one popup held when it was last changed. It lives in the session of the tab and ends with it. */
interface KeptPopup {
  /** The changed fields by their name: what stood there when the popup opened, and what the person wrote. */
  readonly fields: Readonly<Record<string, { readonly before: string; readonly text: string }>>;
  /** The person pressed the button that sends, and no answer was seen. */
  readonly wasSent: boolean;
}

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const PREFIX = 'oc-popup-text:';
const FIELDS = `textarea[name], select[name], input[name]:not(${[
  'hidden',
  'password',
  'file',
  'button',
  'submit',
  'checkbox',
  'radio',
]
  .map((type) => `[type=${type}]`)
  .join(', ')})`;
/** Private messages are never kept, and the comment editor keeps its own texts. */
const KEEP_OUT = '.send-talk-form, [data-oc-editor-place], [data-oc-editor-waits]';
/** Codeforces fills this field with the comment after the popup opened, and starts its editor right then. */
const NOT_FILLED_YET = 'textarea[name=editContent]:not(.markItUpEditor)';
const SENDS = 'input[type=submit], button[type=submit], input.submit, input[name=save]';
const CLOSES = '#facebox_overlay, #facebox a.close';

function readKept(key: string): KeptPopup | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as KeptPopup | null;
  } catch {
    return null;
  }
}

function writeKept(key: string, kept: KeptPopup | null): void {
  try {
    if (kept) sessionStorage.setItem(key, JSON.stringify(kept));
    else sessionStorage.removeItem(key);
  } catch {
    // A full storage: the text still stands in the popup.
  }
}

/** Follows the one popup that is open and keeps what is written in it, whatever closes it. */
class OpenPopup {
  readonly #before = new Map<Field, string>();
  readonly #key: string;
  #wasSent = false;
  #note: HTMLElement | null = null;
  #isPut = false;

  constructor(
    readonly content: HTMLElement,
    subject: string,
  ) {
    for (const field of content.querySelectorAll<Field>(FIELDS)) this.#before.set(field, field.value);
    const names = [...this.#before.keys()].map(({ name }) => name).join(',');
    this.#key = [
      PREFIX + currentHandle(),
      location.pathname,
      content.firstElementChild?.className,
      names,
      subject,
    ].join('|');
    this.#bringBack();
  }

  get isGone(): boolean {
    return ![...this.#before.keys()].some((field) => this.content.contains(field));
  }

  keep(): void {
    if (this.content.querySelector(KEEP_OUT)) {
      this.remove();
      return;
    }
    const changed = [...this.#before].filter(([field, before]) => field.value !== before);
    // A field that got its text back counts as unchanged only when it is empty again.
    if (!changed.some(([field]) => !(field instanceof HTMLSelectElement) && field.value.trim())) {
      if (this.#before.size && !this.#note) writeKept(this.#key, null);
      return;
    }
    writeKept(this.#key, {
      fields: Object.fromEntries(changed.map(([field, before]) => [field.name, { before, text: field.value }])),
      wasSent: this.#wasSent,
    });
  }

  written(): void {
    this.#wasSent = false;
    // A text that is only offered stays on offer.
    if (this.#isPut) this.remove();
    this.keep();
  }

  pressedSend(): void {
    this.#wasSent = true;
    this.keep();
  }

  /** Codeforces closes the popup by itself after a text arrived; every other end keeps it. */
  closed(byPerson: boolean): void {
    if (this.#wasSent && !byPerson) writeKept(this.#key, null);
    else this.keep();
  }

  remove(): void {
    this.#note?.remove();
    this.#note = null;
  }

  #bringBack(): void {
    const kept = readKept(this.#key);
    if (!kept) return;
    const put = (): void => {
      for (const field of this.#before.keys()) {
        const text = kept.fields[field.name]?.text;
        if (text === undefined) continue;
        field.value = text;
        for (const type of ['input', 'change']) field.dispatchEvent(new Event(type, { bubbles: true }));
      }
    };
    const isAsBefore = [...this.#before].every(
      ([{ name }, before]) => (kept.fields[name]?.before ?? before) === before,
    );
    const isPut = isAsBefore && !kept.wasSent;
    this.#isPut = isPut;
    if (isPut) put();
    const say = kept.wasSent ? 'You sent a text here before.' : 'You have a text here from before.';
    const button = el(
      'button',
      {
        type: 'button',
        class: 'oc-button oc-button--sm',
        onclick: () => {
          if (isPut) for (const [field, before] of this.#before) field.value = before;
          else put();
          this.remove();
          this.keep();
        },
      },
      isPut ? 'Remove it' : 'Put it back',
    );
    this.#note = el('div', { class: 'oc oc-popup-text-note', role: 'status' }, [
      isPut ? 'Your text from before is here again.' : say,
      button,
    ]);
    this.content.append(this.#note);
  }
}

const lives = new WeakMap<HTMLElement, () => void>();

/**
 * Codeforces has one popup for everything. It closes on Escape and on a press beside it, and the next popup empties it,
 * also one that the site opens by itself, such as an announcement during a round. This keeps what a person wrote in any
 * of them and puts it back when the same popup opens again in this tab (D274).
 */
export const popupTexts: SkinAdapter = {
  name: 'popup-texts',
  selector: '#facebox',
  reason:
    'Codeforces drops the text of a popup when it closes or when another one opens, and a stylesheet keeps no text.',
  looks: 'skinned',
  adapt(box) {
    const content = box.querySelector<HTMLElement>('.content');
    if (!content || lives.has(box)) return;
    const life = new AbortController();
    const { signal } = life;
    let popup: OpenPopup | null = null;
    let isClosedByPerson = false;
    let subject = '';

    const look = (): void => {
      if (popup?.isGone) popup = null;
      const isShown = box.style.display !== 'none';
      if (!isShown) {
        popup?.closed(isClosedByPerson);
        popup = null;
      } else if (!popup && content.querySelector(FIELDS) && !content.querySelector(`${KEEP_OUT}, ${NOT_FILLED_YET}`)) {
        isClosedByPerson = false;
        popup = new OpenPopup(content, content.querySelector('[name=editContent]') ? subject : '');
      }
    };
    const watcher = new MutationObserver(look);
    watcher.observe(content, { childList: true, subtree: true });
    watcher.observe(box, { attributes: true, attributeFilter: ['style'] });

    for (const type of ['input', 'change'] as const) {
      box.addEventListener(
        type,
        ({ isTrusted }) => {
          if (isTrusted) popup?.written();
          else popup?.keep();
        },
        { signal },
      );
    }
    document.addEventListener(
      'click',
      ({ target }) => {
        if (!(target instanceof Element)) return;
        subject = target.closest('a.editCommentLink')?.getAttribute('commentId') ?? subject;
        if (target.closest(CLOSES)) isClosedByPerson = true;
        else if (box.contains(target) && target.closest(SENDS)) {
          isClosedByPerson = false;
          popup?.pressedSend();
        }
      },
      { signal, capture: true },
    );
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape') return;
        const drafts = document.querySelector<HTMLElement>('div.drafts-popup');
        if (box.style.display !== 'none' && drafts?.checkVisibility()) {
          // The site closes both layers for one Escape, and the text with them.
          event.preventDefault();
          event.stopImmediatePropagation();
          drafts.querySelector<HTMLElement>('div.drafts-close')?.click();
          return;
        }
        isClosedByPerson = true;
      },
      { signal, capture: true },
    );
    window.addEventListener(
      'pagehide',
      () => {
        // The site loads the page again while its popup still fades.
        if (box.style.opacity) popup?.closed(isClosedByPerson);
        else popup?.keep();
      },
      { signal },
    );
    lives.set(box, () => {
      life.abort();
      watcher.disconnect();
      popup?.keep();
      popup?.remove();
    });
    look();
  },
  revert(box) {
    lives.get(box)?.();
    lives.delete(box);
  },
};
