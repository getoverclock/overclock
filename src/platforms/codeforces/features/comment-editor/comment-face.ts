import { el } from '@/core/dom/create-element';
import { ariaKeyShortcuts, IS_MAC, shortcutKey, shortcutKeys } from '@/core/dom/keyboard';
import { insertManyLines, isComposingText } from '@/core/dom/text-area-editing';
import {
  copyToDrafts,
  dropKeptComment,
  keepComment,
  keepWhileLeaving,
  type KeptComment,
  keptCommentId,
  readKeptComments,
  setAside,
} from '@/platforms/codeforces/kept-comments';
import { notSentWords, type SentText, unknownWords, wordsAfterSend } from '@/platforms/codeforces/send-outcome';
import { MAX_SENT_PRINTS, printOf, restAfter } from '@/platforms/codeforces/sent-print';
import { currentHandle } from '@/platforms/codeforces/session';

import { CaretRuler } from './caret-place';
import { type CommentAnswer, dropOpenCheck, onCommentAnswer } from './comment-answers';
import { dressForm, type Dressing } from './dressing';
import { editorIcon } from './icons';
import { type Message, messageRow, messageText } from './messages';
import {
  authorOf,
  chooseLocale,
  commentTable,
  formErrors,
  labelOf,
  type Locale,
  localeOf,
  type NativeForm,
  NO_FORMULAS,
} from './native-form';
import { addressPanel, clockTime, draftsPanel, type HandleHit, keysPanel, tagPanel } from './panels';
import { PeopleList } from './people-list';
import { type PostState, PostWatch } from './post-watch';
import { PreviewArea } from './preview-area';
import { commentSource } from './quote';
import { codeforcesTag, type TagKind } from './site-address';
import {
  bold,
  boxCode,
  bulletList,
  closingBrace,
  codeBlock,
  codeInLine,
  continueLine,
  fenceAt,
  formula,
  formulaOnOwnLine,
  indentCode,
  italic,
  link,
  newParagraph,
  numberList,
  picture,
  quoteText,
  replaceRange,
  spoiler,
  tag,
  type TextEdit,
  type TextState,
} from './text-edits';
import { findCode, findProblems, lineOf, looksLikeCode, looksRussian, type TextProblem } from './text-problems';
import { type Arrival, lookIntoThread, ownAt } from './thread-look';
import { buildToolbar, type Toolbar, type ToolName } from './tools';
import { writeWords } from './written-words';

/** Saving and the checks of the text wait for this pause, so a key press does only the work of its own frame. */
const PAUSE_MS = 500;
/** Codeforces switches its Post off for one second after a press. */
const POST_READY_TRIES = 12;
const LANGUAGE: Readonly<Record<Locale, string>> = { en: 'English', ru: 'Russian' };
const FEWEST_CODE_LINES = 3;
const MANY_PROBLEMS = 3;

const EDITS: Partial<Record<ToolName, (state: TextState) => TextEdit>> = {
  bold,
  italic,
  bulletList,
  numberList,
  codeBlock,
  codeInLine,
  formula,
  formulaOnOwnLine,
  spoiler,
};
const LETTER_KEYS: Readonly<Record<string, ToolName>> = { b: 'bold', i: 'italic', k: 'link', e: 'codeInLine' };
const SHIFT_CODES: Readonly<Record<string, ToolName>> = {
  KeyE: 'codeBlock',
  Digit8: 'bulletList',
  Digit7: 'numberList',
};

export interface FaceHooks {
  /** This visit of the page, whose texts have records of their own. */
  readonly tab: string;
  readonly page: string;
  readonly handle: string;
  readonly findPeople: (query: string) => readonly HandleHit[];
  /** Runs `work`; an error in it removes the face and gives the native form back. */
  readonly guard: (work: () => void) => void;
  /** The text is kept and the person wants the form closed. */
  readonly onCancel: () => void;
  readonly onPosted: (commentId: string, keptId: string, keepsRecord: boolean) => void;
}

/** The same text can be sent twice, and one answer ends one of them. */
function withoutOne(prints: readonly string[], print: string): string[] {
  const at = prints.indexOf(print);
  return prints.filter((_, index) => index !== at);
}

/** The face of one native form: it presses the buttons of Codeforces and edits the text in Codeforces' own box. */
export class CommentFace {
  readonly place: string;
  readonly label: string;
  readonly #dressing: Dressing;
  readonly #life = new AbortController();
  readonly #toolbar: Toolbar;
  readonly #preview: PreviewArea;
  readonly #watch: PostWatch;
  readonly #people: PeopleList;
  readonly #ruler: CaretRuler;
  readonly #parent: HTMLElement | null;

  readonly #live = el('div', { class: 'oc-comment-editor__live', role: 'status' });
  readonly #dock = el('div', { class: 'oc-comment-editor__dock' });
  readonly #low = el('div', {});
  readonly #talk = el('div', { class: 'oc-comment-editor__talk', role: 'group', 'aria-label': 'Messages' });
  readonly #saved = el('span', { class: 'oc-comment-editor__saved' });
  readonly #hint = el('span', { class: 'oc-comment-editor__hint' });
  readonly #postButton: HTMLButtonElement;
  readonly #previewButton: HTMLButtonElement;
  readonly #cancelButton: HTMLButtonElement;
  readonly #draftsButton: HTMLButtonElement;
  readonly #aboveButton: HTMLButtonElement | null = null;
  #above: HTMLElement | null = null;
  readonly #top: HTMLElement;
  readonly #foot: HTMLElement;

  #message: (Message & { readonly isOffer?: () => void; readonly stays?: boolean }) | null = null;
  #problems: readonly TextProblem[] = [];
  #asksAboutProblems = false;
  #panel: ToolName | 'drafts' | null = null;
  /** Where Tab goes next, counted from the end of the text, which typing in the marks does not move. */
  #next: readonly [number, number] | null = null;
  #leavesOnTab = false;
  /** The text for which the person said "Post anyway". */
  #passed: string | null = null;
  #pastedCode: string[] = [];
  #leftCode: string[] = [];
  #swallowDollars = 0;
  #pause = 0;
  #accountFailed = false;
  #isPosted = false;
  /** What the storage holds of this text; at the start the text of an earlier visit. */
  #kept: KeptComment | undefined;
  /** When the text was last changed. A tab can hear of an update long after that. */
  #writtenAt: number;
  /** The text of the last press. */
  #pressed = '';
  /** The prints of the presses that may have arrived or may still do it. */
  #sentPrints: string[] = [];
  /** The text of such a press, until it stands in Drafts or its end is known. */
  #sentText = '';
  /** The print that went with each request, by its number, and the number of the last press once it left. */
  readonly #requests = new Map<number | undefined, string>();
  #request: number | undefined;
  /** The print whose good answer came. */
  #answered = '';
  /** Set while one of them has no known end, see {@link KeptComment.sent}. */
  #sent: readonly string[] | undefined;
  /** The next press of Post looks into the thread, so that nobody posts twice without a look. */
  #looksFirst = false;
  /** The words on Codeforces of a comment that is being edited; null for a comment that is not there yet. */
  readonly #posted: string | null;
  #work = '';

  constructor(
    readonly native: NativeForm,
    private readonly hooks: FaceHooks,
    kept: KeptComment | undefined,
  ) {
    this.place = native.place;
    this.#parent = native.isEdit ? null : commentTable(this.place);
    this.#posted = native.isEdit ? native.textarea.value : null;
    const author = this.#parent && authorOf(this.#parent);
    this.label = labelOf(native);
    this.#kept = kept;
    this.#writtenAt = kept?.at ?? Date.now();
    this.#sent = kept?.sent;
    this.#sentPrints = kept?.sent ? [...(kept.sentPrints ?? [])] : [];
    this.#sentText = kept && this.#sentPrints.some((print) => restAfter(print, kept.text) === '') ? kept.text : '';
    this.#ruler = new CaretRuler(native.textarea);
    this.#people = new PeopleList(
      native.textarea,
      this.#ruler,
      hooks.findPeople,
      (change) => {
        this.edit(change);
      },
      this.#announce,
    );
    this.#watch = new PostWatch((state) => {
      hooks.guard(() => {
        this.#showPost(state);
      });
    });
    this.#toolbar = buildToolbar(
      this.#guarded((name: ToolName) => {
        this.use(name);
      }),
    );
    this.#preview = new PreviewArea(native, {
      onStale: (isStale) => {
        writeWords(this.#previewButton, isStale ? 'Preview again' : 'Preview');
      },
      onReady: () => {
        this.#check();
        this.#bringPreviewIn();
      },
      onHide: this.#guarded(() => {
        this.#preview.hide();
        this.#focusText();
      }),
      announce: this.#announce,
    });

    this.#aboveButton = this.#parent && this.#buildAboveButton(author);
    this.#top = el('div', { class: `oc-comment-editor__top ${NO_FORMULAS}` }, [
      this.#buildHead(),
      this.#toolbar.root,
      this.#dock,
      this.#live,
    ]);
    this.#postButton = this.#button('oc-button--primary', 'Mod-Enter', () => {
      this.post();
    });
    this.#previewButton = this.#button('', 'Alt-Enter', () => {
      this.preview();
    });
    this.#previewButton.prepend('Preview');
    this.#cancelButton = el(
      'button',
      { type: 'button', class: 'oc-button oc-button--ghost', onclick: this.#guarded(hooks.onCancel) },
      'Cancel',
    );
    this.#draftsButton = el(
      'button',
      {
        type: 'button',
        class: 'oc-button oc-button--sm oc-button--ghost',
        'aria-expanded': 'false',
        onclick: this.#guarded(() => {
          void this.#openDrafts();
        }),
      },
      [editorIcon('drafts'), 'Drafts'],
    );
    this.#foot = el('div', { class: `oc-comment-editor__foot ${NO_FORMULAS}` }, [
      this.#talk,
      this.#low,
      el('div', { class: 'oc-comment-editor__last' }, [
        this.#draftsButton,
        this.#saved,
        this.#hint,
        el('div', { class: 'oc-comment-editor__go' }, [this.#postButton, this.#previewButton, this.#cancelButton]),
      ]),
    ]);

    const { form, textarea } = native;
    const isEarlierEdit = !!kept && this.#posted !== null && kept.text !== this.#posted;
    if (kept && (isEarlierEdit || !textarea.value)) {
      if (native.hasLanguages && (kept.locale === 'ru' || kept.locale === 'en')) chooseLocale(native, kept.locale);
      // The starting value and not an edit: undo must never empty the box.
      textarea.value = kept.text;
    }
    this.#dressing = dressForm(native);
    form.append(this.#top, this.#preview.root, this.#foot);
    this.#drawWork('');
    textarea.setAttribute('aria-label', this.label);
    textarea.setAttribute('dir', 'auto');
    textarea.placeholder = 'Write your comment. Paste code as it is. @ finds a person.';
    this.#listen();
    if (kept) this.#showSaved(kept.at, true);
    this.#check();
    if (kept?.sent) {
      this.#sayUnknown(`You sent ${this.#isSentText ? 'this' : 'another text here'} before, and no answer came.`);
    } else if (isEarlierEdit) this.#sayEarlierEdit(kept);
  }

  get text(): string {
    return this.native.textarea.value;
  }
  /** A popup scrolls inside itself. */
  get #scroller(): Window | HTMLElement {
    return this.native.isEdit ? this.native.table : window;
  }
  get #viewEnd(): number {
    return this.native.isEdit ? this.native.table.getBoundingClientRect().bottom : innerHeight;
  }
  get isBusy(): boolean {
    return this.#work !== '';
  }
  get keptId(): string {
    return keptCommentId(this.hooks.page, this.place);
  }

  /** Gives the form back to Codeforces with the text in it. */
  remove(): void {
    this.#life.abort();
    clearTimeout(this.#pause);
    this.#watch.stop();
    this.#people.remove();
    this.#ruler.remove();
    this.#preview.stop();
    this.#dressing.undress();
    for (const node of [this.#top, this.#preview.root, this.#foot]) node.remove();
    const { textarea } = this.native;
    textarea.readOnly = false;
    textarea.removeAttribute('aria-label');
    textarea.removeAttribute('dir');
    textarea.removeAttribute('placeholder');
    document.documentElement.removeAttribute('data-oc-writing');
  }

  /** Brings the editor on the screen with the caret at the end of the text. */
  open(): void {
    const { textarea, form } = this.native;
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(this.text.length, this.text.length);
    form.scrollIntoView({ block: 'nearest' });
  }

  /** The text as it is now; null when it is empty or posted. */
  get unposted(): KeptComment | null {
    if (this.#isPosted || !this.text.trim() || this.text === this.#posted) return null;
    return { ...this.#comment(), at: this.#writtenAt };
  }

  /** Keeps the text now, before the form goes away. Resolves to whether it is stored. */
  async keep(): Promise<boolean> {
    clearTimeout(this.#pause);
    if (this.#isPosted) return false;
    this.#keepSentText();
    const comment = this.#comment();
    const isKept = (!comment.text.trim() && !this.#kept) || (await keepComment(comment, this.#kept));
    if (isKept && (this.#kept?.at ?? 0) <= comment.at) this.#kept = comment;
    if (!this.#life.signal.aborted) this.#showSaved(comment.at, isKept);
    return isKept;
  }

  /** A text that is stored already is not written again: another tab may have gone on with it or posted it. */
  keepOnLeave(): void {
    const comment = this.#comment();
    const { text, locale } = comment;
    const { text: keptText, locale: keptLocale, sent } = this.#kept ?? {};
    const isKept = text === keptText && locale === keptLocale && comment.sent === sent;
    if (this.#isPosted || !text.trim() || isKept) return;
    this.#keepSentText();
    this.#kept = comment;
    void keepWhileLeaving(comment);
  }

  /** Another text stands in the box now. Nobody knows yet whether the sent one arrived, so it goes to Drafts once. */
  #keepSentText(): void {
    const text = this.#sentText;
    if (!text.trim() || this.text.includes(text.trim())) return;
    this.#sentText = '';
    void copyToDrafts({ ...this.#comment(), text });
  }

  /* ---------- the text ---------- */

  #comment(): KeptComment {
    const { page, tab, handle } = this.hooks;
    return {
      id: this.keptId,
      page,
      place: this.place,
      label: this.label,
      // An edit that changes nothing is no text to keep.
      text: this.text === this.#posted ? '' : this.text,
      locale: localeOf(this.native),
      at: Date.now(),
      tab,
      handle,
      ...(this.#sent && { sent: this.#sent, sentPrints: [...this.#sentPrints] }),
    };
  }

  #state(): TextState {
    const { selectionStart: start, selectionEnd: end } = this.native.textarea;
    return { text: this.text, start, end };
  }

  /** Makes an edit in the text as one step of undo. */
  edit({ from, to, insert, select, next }: TextEdit): void {
    const { textarea } = this.native;
    const wanted = this.text.slice(0, from) + insert + this.text.slice(to);
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(from, to);
    if (from !== to || insert) insertManyLines(textarea, insert);
    if (this.text !== wanted) {
      textarea.value = wanted;
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }
    textarea.setSelectionRange(...select);
    this.#next = next ? [wanted.length - next[0], wanted.length - next[1]] : null;
    this.#showHint();
  }

  sayBusy(): void {
    this.#say(
      { kind: 'warn', text: 'This comment is being sent. Wait for the answer, then reply there.' },
      { stays: true },
    );
  }

  quote(source: string): void {
    this.closePanel();
    this.#showAbove(false);
    this.edit(quoteText(this.#state(), source));
  }

  use(name: ToolName): void {
    if (this.isBusy) return;
    this.#leavesOnTab = false;
    this.#people.close();
    const state = this.#state();
    const selected = state.text.slice(state.start, state.end).trim();
    const change = EDITS[name];
    const wasOpen = this.#panel;
    this.closePanel();
    if (change) {
      this.edit(change(state));
      if (name === 'spoiler' && this.#next) this.#announce('Type what readers see. Tab goes to the hidden text.');
      return;
    }
    if (wasOpen === name) {
      this.#focusText();
      return;
    }
    if (name === 'keys') this.#openPanel(name, keysPanel());
    else if (name === 'link' || name === 'picture') {
      this.#openPanel(
        name,
        addressPanel(
          name,
          selected,
          this.#guarded((address: string, words: string) => {
            this.closePanel();
            this.edit((name === 'link' ? link : picture)(this.#state(), address, words));
          }),
        ),
      );
    } else {
      const kind = codeforcesTag(selected)?.kind;
      this.#openTag(name === 'more' ? (kind && kind !== 'user' ? kind : 'problem') : (name as TagKind), selected);
    }
  }

  #openTag(kind: TagKind, typed: string): void {
    this.#openPanel(
      kind,
      tagPanel(
        kind,
        typed,
        this.hooks.findPeople,
        this.#guarded((other: TagKind, text: string) => {
          this.#openTag(other, text);
        }),
        this.#guarded((value: string) => {
          this.closePanel();
          this.edit(tag(this.#state(), kind, value));
        }),
      ),
    );
  }

  #openPanel(name: ToolName, panel: HTMLElement): void {
    this.closePanel();
    this.#panel = name;
    this.#dock.replaceChildren(panel);
    this.#toolbar.markOpen(name);
    const field = panel.querySelector('input');
    (field ?? panel).focus();
    field?.select();
    const over = panel.getBoundingClientRect().bottom + this.#foot.offsetHeight + 24 - this.#viewEnd;
    if (over > 0) this.#scroller.scrollBy(0, over);
  }

  closePanel(): void {
    this.#panel = null;
    this.#dock.replaceChildren();
    this.#low.replaceChildren();
    this.#toolbar.markOpen(null);
    this.#draftsButton.setAttribute('aria-expanded', 'false');
  }

  /* ---------- keys and typing ---------- */

  #listen(): void {
    const { form, textarea } = this.native;
    const { signal } = this.#life;
    const on = <K extends keyof HTMLElementEventMap>(
      target: HTMLElement,
      type: K,
      work: (event: HTMLElementEventMap[K]) => void,
      capture = false,
    ): void => {
      target.addEventListener(type, this.#guarded(work), { signal, capture });
    };
    // In the capture phase, because Codeforces' toolbar script listens on the same element and types its own marks.
    on(
      textarea,
      'keydown',
      (event) => {
        this.#key(event);
      },
      true,
    );
    on(textarea, 'beforeinput', (event) => {
      this.#beforeInput(event);
    });
    on(textarea, 'input', (event) => {
      this.#writtenAt = Date.now();
      this.#changed();
      if (!event.isComposing) this.#people.update();
    });
    on(textarea, 'paste', (event) => {
      this.#paste(event);
    });
    on(textarea, 'drop', (event) => {
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      this.#sayNoFiles();
    });
    on(textarea, 'click', () => {
      this.#leavesOnTab = false;
      this.#people.update();
      this.#showHint();
    });
    on(textarea, 'keyup', () => {
      if (this.#people.isOpen) this.#people.update();
      this.#showHint();
    });
    on(textarea, 'focus', () => {
      document.documentElement.setAttribute('data-oc-writing', '');
    });
    on(textarea, 'blur', () => {
      document.documentElement.removeAttribute('data-oc-writing');
      this.#people.close();
    });
    on(form, 'keydown', (event) => {
      if (event.key !== 'Escape' || event.target === textarea || isComposingText(event)) return;
      event.stopPropagation();
      this.#showAbove(false);
      this.closePanel();
      if (this.#message?.kind !== 'bad') this.#hush();
      this.#focusText();
    });
    document.addEventListener(
      'keydown',
      this.#guarded((event: KeyboardEvent) => {
        if (!event.altKey || event.key !== 'F10') return;
        event.preventDefault();
        this.#toolbar.focus();
      }),
      { signal },
    );
    document.addEventListener(
      'mousedown',
      ({ target }) => {
        if (target instanceof Element && !target.closest('.oc-comment-editor__above, .oc-comment-editor__to')) {
          this.#showAbove(false);
        }
      },
      { signal },
    );
    // "Use it" of Codeforces' own list writes over the text without an event of the browser.
    document.addEventListener(
      'click',
      this.#guarded(({ target }: MouseEvent) => {
        if (!(target instanceof Element) || !target.closest('.drafts-popup .drafts-button')) return;
        if (this.text.trim()) {
          this.#kept = undefined;
          void setAside(this.#comment());
        }
        setTimeout(
          this.#guarded(() => {
            this.#changed();
          }),
        );
      }),
      { signal, capture: true },
    );
    onCommentAnswer(
      this.#guarded((answer: CommentAnswer) => {
        this.#hear(answer);
      }),
      signal,
    );
    this.#watchParent(signal);
    this.#watchKeyboard(signal);
  }

  /** Runs on every key press: it writes words and hides boxes, but takes nothing out of the page (`writeWords`). */
  #changed(): void {
    if (this.#message && !this.#message.stays && this.#message.kind !== 'bad') {
      this.#message = null;
      this.#asksAboutProblems = false;
      this.#showTalk(false);
    }
    this.#preview.textChanged();
    this.#showHint();
    this.#setSaved('Saving…');
    clearTimeout(this.#pause);
    this.#pause = window.setTimeout(
      this.#guarded(() => {
        void this.keep();
        this.#check();
      }),
      PAUSE_MS,
    );
  }

  #showHint(): void {
    const { text, start } = this.#state();
    let hint = '';
    if (this.#leavesOnTab) hint = 'Tab leaves the text.';
    else if (this.#next) hint = 'Tab goes on.';
    else if (fenceAt(text, start)) hint = 'Tab indents. Esc, then Tab, leaves.';
    writeWords(this.#hint, hint);
  }

  #key(event: KeyboardEvent): void {
    if (isComposingText(event)) return;
    const { key } = event;
    const isTool = event.ctrlKey || event.metaKey;
    if (key === 'Enter' || key === 'Tab' || (isTool && /^[bilp]$/.test(shortcutKey(event).toLowerCase())))
      event.stopImmediatePropagation();
    if (this.isBusy) {
      if (key === 'Enter' && isTool) event.preventDefault();
      return;
    }
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(key)) return;
    const take = (): void => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    if (!isTool && !event.altKey && this.#people.key(event)) take();
    else if (key === 'Enter' && isTool) {
      take();
      if (!event.repeat) this.post();
    } else if (key === 'Enter' && event.altKey) {
      take();
      if (!event.repeat) this.preview();
    } else if (isTool && !event.altKey) this.#toolKey(event, take);
    else if (key === 'Escape') {
      // In a popup Escape closes the window, as everywhere on the site, and the text is kept.
      if (this.native.isEdit && !this.#message?.isOffer && !this.#panel) return;
      take();
      this.#escape();
    } else if (key === 'Tab') this.#tab(event, take);
    else {
      this.#leavesOnTab = false;
      if (key !== 'Enter') return;
      const change = event.shiftKey ? newParagraph(this.#state()) : continueLine(this.#state());
      if (!change) return;
      take();
      this.edit(change);
    }
  }

  #toolKey(event: KeyboardEvent, take: () => void): void {
    const letter = shortcutKey(event).toLowerCase();
    let tool: ToolName | undefined;
    if (event.shiftKey) tool = SHIFT_CODES[event.code];
    // Ctrl+L and Ctrl+P are the site's keys. With Cmd they belong to the browser.
    else if (event.ctrlKey && !event.metaKey && letter === 'l') tool = 'link';
    else if (event.ctrlKey && !event.metaKey && letter === 'p') tool = 'picture';
    else if (letter === 'b' || letter === 'i' || (IS_MAC ? event.metaKey : event.ctrlKey)) tool = LETTER_KEYS[letter];
    if (!tool) return;
    take();
    this.use(tool);
  }

  #escape(): void {
    if (this.#message?.isOffer) this.#leaveOffer();
    else if (this.#panel) this.closePanel();
    else {
      this.#next = null;
      this.#leavesOnTab = true;
      this.#showHint();
    }
  }

  #tab(event: KeyboardEvent, take: () => void): void {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (this.#leavesOnTab) {
      this.#leavesOnTab = false;
      return;
    }
    const state = this.#state();
    if (!event.shiftKey && this.#message?.isOffer) {
      take();
      this.#message.isOffer();
      return;
    }
    if (!event.shiftKey && this.#next) {
      const [from, to] = [state.text.length - this.#next[0], state.text.length - this.#next[1]];
      this.#next = null;
      if (from >= state.start) {
        take();
        this.native.textarea.setSelectionRange(from, to);
        this.#showHint();
        return;
      }
    }
    if (!fenceAt(state.text, state.start)) return;
    take();
    const change = indentCode(state, event.shiftKey);
    if (change) this.edit(change);
  }

  /** A closing brace goes one step left; `$` and a backtick over selected text wrap it. Who types all three `$` gets the same as after the first. */
  #beforeInput(event: InputEvent): void {
    const { text, start, end } = this.#state();
    const isDollar = event.data === '$';
    const isTyped = event.inputType === 'insertText' && !event.isComposing;
    const brace = isTyped && event.data === '}' ? closingBrace(this.#state()) : null;
    if (brace) {
      event.preventDefault();
      this.edit(brace);
      return;
    }
    const isMark = isTyped && (isDollar || event.data === '`');
    if (!isMark) {
      this.#swallowDollars = 0;
      return;
    }
    if (isDollar && this.#swallowDollars > 0) {
      this.#swallowDollars -= 1;
      event.preventDefault();
      return;
    }
    const line = text.slice(text.lastIndexOf('\n', start - 1) + 1, start);
    if (start === end || fenceAt(text, start) || (line.split('`').length - 1) % 2) return;
    event.preventDefault();
    const change = isDollar ? formula(this.#state()) : codeInLine(this.#state());
    this.edit(change);
    if (isDollar) this.#swallowDollars = 2;
  }

  /* ---------- paste: the text goes in as it is, then one offer ---------- */

  #paste(event: ClipboardEvent): void {
    const data = event.clipboardData;
    const pasted = data?.getData('text/plain').replace(/\r\n?/g, '\n') ?? '';
    if (!pasted) {
      if (!data?.files.length) return;
      event.preventDefault();
      this.#sayNoFiles();
      return;
    }
    const { text, start, end } = this.#state();
    const replaced = text.slice(start, end);
    const isFromEditor = data?.types.includes('vscode-editor-data') ?? false;
    setTimeout(
      this.#guarded(() => {
        this.offer(start, pasted, replaced, isFromEditor);
      }),
    );
  }

  /** One offer for a piece that was just pasted at `from`. */
  offer(from: number, pasted: string, replaced = '', isFromEditor = false): void {
    const to = from + pasted.length;
    if (this.text.slice(from, to) !== pasted || fenceAt(this.text, from)) return;
    const lines = pasted.trim().split('\n').length;
    if (looksLikeCode(pasted) || (isFromEditor && lines > 1)) {
      this.#pastedCode.push(pasted.trim());
      this.#sayOffer(
        `This looks like code, ${lines} lines. Without a code block it loses its spaces.`,
        'Put it in a code block',
        () => {
          this.#box(from, to);
        },
      );
      return;
    }
    const address = pasted.trim();
    if (!/^https?:\/\/\S+$/.test(address)) return;
    const put = (change: TextEdit) => () => {
      this.edit(change);
    };
    const found = codeforcesTag(address);
    const state = { text: this.text, start: from, end: to };
    if (replaced.trim() && !replaced.includes('\n')) {
      this.#sayOffer(
        `Link “${replaced.trim().slice(0, 40)}” to this address?`,
        'Make the link',
        put(link(state, address, replaced.trim())),
      );
    } else if (found) {
      const what = { user: 'profile', standings: 'standings page' }[found.kind as string] ?? found.kind;
      const mark = `[${found.kind}:${found.value}]`;
      this.#sayOffer(`This is a Codeforces ${what}.`, `Use ${mark}`, put(replaceRange(from, to, mark)));
    } else if (/\.(?:png|jpe?g|gif|webp|svg)(?:\?.*)?$/i.test(address)) {
      this.#sayOffer('This is the address of a picture.', 'Show the picture', put(picture(state, address, '')));
    }
  }

  #sayOffer(text: string, label: string, take: () => void): void {
    const run = this.#guarded(() => {
      this.#hush();
      take();
    });
    this.#message = {
      kind: 'info',
      text,
      isOffer: run,
      actions: [
        { label, run, isMain: true, key: 'Tab' },
        {
          label: 'Leave it',
          key: 'Esc',
          run: this.#guarded(() => {
            this.#leaveOffer();
          }),
        },
      ],
    };
    this.#draw();
    this.#announce(`${text} Press Tab: ${label}. Press Escape to leave it.`);
  }

  #leaveOffer(): void {
    const code = this.#pastedCode.at(-1);
    if (code && !this.#leftCode.includes(code)) this.#leftCode.push(code);
    this.#hush();
    this.#focusText();
  }

  /** Puts a code block around exactly this piece. */
  #box(from: number, to: number): void {
    this.edit(boxCode(this.text, from, to));
    this.#problems = [];
    this.#say({ kind: 'ok', text: 'Done. The ~~~~~ lines keep your code in shape. Readers do not see them.' });
  }

  #sayNoFiles(): void {
    this.#say({
      kind: 'warn',
      text: 'Codeforces takes no picture files in a comment. A picture needs an address on the web.',
      actions: [
        {
          label: 'Add an address',
          run: () => {
            this.#hush();
            this.use('picture');
          },
        },
      ],
    });
  }

  /* ---------- what the text needs ---------- */

  /** Code outside a code block: first exactly what was pasted, else what the text shows. */
  #bareCode(text: string): TextProblem[] {
    const isLeft = (code: string): boolean => this.#leftCode.some((left) => left.includes(code) || code.includes(left));
    const pasted = this.#pastedCode.find((code) => {
      const at = text.indexOf(code);
      return at >= 0 && !fenceAt(text, at) && !this.#leftCode.includes(code);
    });
    let range = pasted === undefined ? null : { from: text.indexOf(pasted), to: text.indexOf(pasted) + pasted.length };
    if (!range) {
      const found = findCode(text);
      if (found && found.lines >= FEWEST_CODE_LINES && !isLeft(text.slice(found.from, found.to).trim())) range = found;
    }
    if (!range) return [];
    const { from, to } = range;
    return [
      {
        key: 'code',
        from,
        to,
        message: `Lines ${lineOf(text, from)} to ${lineOf(text, to)} look like code. Without a code block they lose their spaces.`,
        fix: { label: 'Put it in a code block', edit: boxCode(text, from, to) },
      },
    ];
  }

  #allProblems(): TextProblem[] {
    return [...this.#bareCode(this.text), ...findProblems(this.text)];
  }

  /** Looks at the text, but says nothing yet about the piece that is being written. */
  #check(): void {
    const { textarea } = this.native;
    const { text, start } = this.#state();
    const isWriting = document.activeElement === textarea;
    const from = text.lastIndexOf('\n', start - 1) + 1;
    const end = text.indexOf('\n', start);
    const to = end < 0 ? text.length : end;
    const problems = this.#allProblems().filter((problem) => {
      if (!isWriting || problem.key === 'emoji') return true;
      if (problem.key === 'fence' || problem.key === 'spoiler') return start < problem.from;
      if (problem.key === 'code') return start < problem.from || start >= problem.to;
      return problem.from > to || problem.to < from;
    });
    const isSame = JSON.stringify(problems) === JSON.stringify(this.#problems);
    this.#problems = problems;
    if (!this.#message && (!isSame || this.#talk.hidden || this.native.hasLanguages)) this.#draw();
  }

  #problemRow(problem: TextProblem): HTMLElement {
    const { key, from, to, message, fix } = problem;
    return messageRow({
      kind: 'warn',
      text: message,
      actions: [
        ...(fix
          ? [
              {
                label: fix.label,
                run: this.#guarded(() => {
                  this.#message = null;
                  if (key === 'code') this.#box(from, to);
                  else {
                    this.edit(fix.edit);
                    this.#problems = this.#allProblems();
                    this.#draw();
                  }
                }),
              },
            ]
          : []),
        {
          label: 'Show',
          run: this.#guarded(() => {
            this.#show(from, to);
          }),
        },
        ...(key === 'code' && !this.#asksAboutProblems
          ? [
              {
                label: 'Leave it',
                run: this.#guarded(() => {
                  this.#leftCode.push(this.text.slice(from, to).trim());
                  this.#check();
                  this.#draw();
                  this.#focusText();
                }),
              },
            ]
          : []),
      ],
    });
  }

  #languageRow(): HTMLElement | null {
    if (!this.native.hasLanguages || localeOf(this.native) === 'ru' || !looksRussian(this.text)) return null;
    return messageRow({
      kind: 'warn',
      text: 'The text looks Russian. The comment is set to English.',
      actions: [
        {
          label: 'Set to Russian',
          run: this.#guarded(() => {
            this.#pickLocale('ru');
          }),
        },
      ],
    });
  }

  #show(from: number, to: number): void {
    const { textarea } = this.native;
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(from, to);
    this.#scroller.scrollBy(
      0,
      textarea.getBoundingClientRect().top + this.#ruler.pointOf(from).top - innerHeight * 0.35,
    );
  }

  /* ---------- one place for everything the editor has to say ---------- */

  #say(message: Message, options: { readonly focus?: boolean; readonly stays?: boolean } = {}): void {
    const actions = message.actions?.map((action) => ({ ...action, run: this.#guarded(action.run) }));
    this.#message = { ...message, actions, stays: options.stays };
    this.#draw();
    this.#announce(messageText(message));
    if (options.focus) this.#talk.querySelector('button')?.focus({ preventScroll: true });
  }

  #hush(): void {
    this.#message = null;
    this.#asksAboutProblems = false;
    this.#draw();
  }

  #draw(): void {
    const rows: (HTMLElement | null)[] = this.#message ? [messageRow(this.#message)] : [];
    if (!this.#message || this.#asksAboutProblems) {
      const many = this.native.form.clientWidth < 560 && !this.#message ? 1 : MANY_PROBLEMS;
      rows.push(...this.#problems.slice(0, many).map((problem) => this.#problemRow(problem)));
      if (!this.#message) rows.push(this.#languageRow());
    }
    const shown = rows.filter((row) => row !== null);
    if (shown.length) this.#talk.replaceChildren(...shown);
    this.#showTalk(shown.length > 0);
  }

  #showTalk(isShown: boolean): void {
    this.#talk.hidden = !isShown;
    // One blue button at a time: a message with a main step takes it from Post.
    const hasMain = isShown && !!this.#talk.querySelector('.oc-button--primary');
    this.#postButton.classList.toggle('oc-button--primary', !hasMain);
  }

  readonly #announce = (words: string): void => {
    writeWords(this.#live, '');
    requestAnimationFrame(() => {
      writeWords(this.#live, words);
    });
  };

  #setSaved(words: string, kind: '' | 'warn' | 'bad' = ''): void {
    writeWords(this.#saved, words);
    this.#saved.dataset.kind = kind;
  }

  #showSaved(at: number, isKept: boolean): void {
    const time = clockTime(at);
    if (!this.text.trim() || this.text === this.#posted) this.#setSaved('');
    else if (!isKept) {
      if (this.#accountFailed) this.#setSaved('Not saved. Copy your text before you leave.', 'bad');
      else this.#setSaved('Not kept in this browser. Your account keeps a draft.', 'warn');
    } else if (this.#accountFailed)
      this.#setSaved(`Your account did not save it. Kept in this browser ${time}`, 'warn');
    else this.#setSaved(`Saved ${time}, only for you`);
  }

  /* ---------- preview and post ---------- */

  preview(): void {
    if (this.isBusy) return;
    this.closePanel();
    this.#preview.refreshNow();
    this.#bringPreviewIn();
  }

  #bringPreviewIn(): void {
    const { preview } = this.native;
    const head = this.#preview.root.getBoundingClientRect();
    const bottom = Math.max(head.bottom, preview.checkVisibility() ? preview.getBoundingClientRect().bottom : 0);
    const wanted = Math.min(bottom - head.top, innerHeight * 0.55);
    const over = head.top + wanted + this.#foot.offsetHeight + 8 - this.#viewEnd;
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (over > 0) this.#scroller.scrollBy({ top: over, behavior: isStill ? 'auto' : 'smooth' });
  }

  post(): void {
    if (this.isBusy || this.#isPosted) return;
    if (this.#looksFirst) {
      void this.#look();
      return;
    }
    this.closePanel();
    this.#showAbove(false);
    this.dropCheck();
    this.#hush();
    this.#problems = this.#allProblems();
    if (this.#problems.length && this.#passed !== this.text) {
      this.#asksAboutProblems = true;
      void this.keep();
      this.#say(
        {
          kind: 'warn',
          lead: this.#notSent('yet'),
          text: 'Please look at this first.',
          actions: [
            {
              label: this.native.isEdit ? 'Save anyway' : 'Post anyway',
              run: () => {
                this.#passed = this.text;
                this.post();
              },
            },
            this.#keepWriting(),
          ],
        },
        { stays: false },
      );
      this.#talk.children[1]?.querySelector('button')?.focus({ preventScroll: true });
      return;
    }
    this.#pressed = this.text;
    this.#markSent();
    this.#drawWork('Checking…');
    this.#pressPost(POST_READY_TRIES);
  }

  /** One press of the native Post. Codeforces ignores a press while its button is off, so this waits for it. */
  #pressPost(tries: number): void {
    const { post } = this.native;
    if (post.disabled && tries > 0) {
      setTimeout(
        this.#guarded(() => {
          if (!this.#life.signal.aborted) this.#pressPost(tries - 1);
        }),
        100,
      );
      return;
    }
    this.#request = undefined;
    this.#watch.pressed();
    post.click();
  }

  get #what(): SentText {
    return this.native.isEdit ? 'edit' : 'comment';
  }

  #notSent(yet = ''): string {
    return notSentWords(this.#what, yet);
  }

  /** Remembers the text of a press before it leaves, so a reload in the middle does not call it unposted. */
  #markSent(): void {
    if (!this.#sent) this.#sentPrints = [];
    this.#keepSentText();
    this.#sentText = this.#pressed;
    this.#sentPrints = [...this.#sentPrints, printOf(this.#pressed)].slice(-MAX_SENT_PRINTS);
    this.#sent ??= ownAt(document, currentHandle(), this.place);
    void this.keep();
  }

  /** The last press is certain not to arrive. An earlier one may still be open. */
  #forgetLastSend(): void {
    this.#sentPrints.pop();
    this.#sentText = '';
    if (this.#sentPrints.length) return;
    this.#sent = undefined;
    this.#looksFirst = false;
    void this.keep();
  }

  /** Ends a check without an answer, after which the site would still send the text of that press. */
  dropCheck(): void {
    if (this.#watch.hasOpenCheck) dropOpenCheck();
  }

  /**
   * Ends this text, of which the one of `print` arrived, and gives what the box holds beyond it, with the record that
   * keeps it. The other presses stay in the record without an answer. `mark` is what a look finds from now on.
   */
  #endPosted(print: string, mark: string): { readonly record: KeptComment; readonly later: string } {
    const later = wordsAfterSend(this.#what, print, this.text);
    const { sent, ...record } = { ...this.#comment(), sentPrints: undefined };
    this.#isPosted = true;
    clearTimeout(this.#pause);
    const open = withoutOne(this.#sentPrints, print);
    const mayFollow = open.length > 0 && sent;
    return { record: { ...record, ...(mayFollow && { sent: [...sent, mark], sentPrints: open }) }, later };
  }

  /** Codeforces answered that the comment is posted, and loads the page again. */
  #endAsPosted(commentId: string): void {
    const version = Number(this.#sent?.at(-1)) + 1;
    const mark = this.native.isEdit ? String(version) : commentId.replace('comment-', '');
    const { record, later } = this.#endPosted(this.#answered, mark);
    if (later) void keepWhileLeaving({ ...record, text: later });
    else void dropKeptComment(this.keptId, this.hooks.tab);
    this.hooks.onPosted(commentId, this.keptId, !!later);
  }

  /** A look found the sent text in the thread. It goes to Drafts and is not deleted, and later words stay in its place. */
  async #seenInThread(mark: string, print: string): Promise<{ readonly hasNewWords: boolean }> {
    const now = this.text;
    const { record, later } = this.#endPosted(print, mark);
    const rest = restAfter(print, now);
    const sentText = { ...record, text: rest ? now.slice(0, now.lastIndexOf(rest)).trim() : now };
    // First over the record of this place, or the text with the later words would go to Drafts too.
    await keepComment(sentText);
    await setAside(sentText);
    if (later) await keepComment({ ...record, text: later });
    return { hasNewWords: !!later };
  }

  /** The words of an edit that was not saved stand in the box; the posted ones are one press away. */
  #sayEarlierEdit({ at }: KeptComment): void {
    this.#say(
      {
        kind: 'info',
        text: `This is your edit from ${clockTime(at)}. It waits here until you press Save.`,
        actions: [
          {
            label: 'Use the posted text',
            run: () => {
              this.#hush();
              this.edit(replaceRange(0, this.text.length, this.#posted ?? ''));
            },
          },
        ],
      },
      { stays: true },
    );
  }

  #keepWriting() {
    return {
      label: 'Keep writing',
      run: () => {
        this.#hush();
        this.#focusText();
      },
    };
  }

  #hear(answer: CommentAnswer): void {
    if (answer.call === 'preview') this.#preview.hear(answer);
    else if (answer.call === 'draft') {
      const hasFailed = answer.phase === 'failed';
      if (answer.phase === 'sent' || hasFailed === this.#accountFailed) return;
      this.#accountFailed = hasFailed;
      if (this.text.trim() && !this.isBusy) void this.keep();
    } else if (answer.call === 'check') this.#watch.hear(answer);
    else this.#hearPost(answer);
  }

  /** The answer of an earlier press can come late, when a later text is on its way already. */
  #hearPost(answer: CommentAnswer): void {
    const { phase, request, newCommentId, refusal } = answer;
    if (phase === 'sent') {
      this.#request = request;
      this.#watch.hear(answer);
      this.#requests.set(request, this.#sentPrints.at(-1) ?? '');
      return;
    }
    const print = this.#requests.get(request) ?? this.#sentPrints.at(-1) ?? '';
    const isPosted = phase === 'answered' && !!newCommentId && !refusal;
    if (request === this.#request || isPosted) {
      this.#answered = print;
      this.#watch.hear(answer);
    } else if (phase === 'answered') {
      this.#sentPrints = withoutOne(this.#sentPrints, print);
      void this.keep();
    }
  }

  #showPost(state: PostState): void {
    const { stage } = state;
    this.#drawWork(stage === 'checking' ? 'Checking…' : stage === 'sending' || stage === 'posted' ? 'Sending…' : '');
    // "Yes" in the site's question about the language sends a text that counted as not sent.
    if (stage === 'sending' && !this.#sent) this.#markSent();
    if (stage === 'sending' && state.isSlow) {
      this.#say(
        {
          kind: 'info',
          text: 'Codeforces is slow. Your comment is on its way, once. Your text is safe in this browser.',
        },
        { stays: true },
      );
    } else if (stage === 'posted') {
      this.#endAsPosted(state.commentId);
      this.#announce(this.native.isEdit ? 'Saved' : 'Posted');
    } else if (stage === 'refused') {
      this.#forgetLastSend();
      const words = state.words || formErrors(this.native);
      this.#say({
        kind: 'bad',
        lead: this.#notSent(),
        text: words ? `Codeforces says: ${words}` : 'Codeforces gave no reason. Your text is still here.',
      });
      this.#focusText();
    } else if (stage === 'asked') {
      this.#forgetLastSend();
      if (state.about === 'code') this.#sayBareCode();
    } else if (stage === 'not-sent') {
      this.#forgetLastSend();
      this.#say(
        state.isPage
          ? this.#signedOut(this.#notSent())
          : {
              kind: 'bad',
              lead: this.#notSent(),
              text: 'Codeforces did not answer. Your text is still here.',
              actions: [
                {
                  label: 'Try again',
                  run: () => {
                    this.post();
                  },
                },
              ],
            },
        { focus: true },
      );
    } else if (stage === 'unknown') {
      this.#sayUnknown(state.isPage ? 'Codeforces sent a page and no answer.' : 'No answer from Codeforces.');
    }
  }

  #sayUnknown(lead: string): void {
    this.#looksFirst = true;
    this.#say(
      {
        kind: 'warn',
        lead,
        text: `${unknownWords(this.#what)} Your text is still here.`,
        actions: [
          {
            label: 'Look for it in the thread',
            isMain: true,
            run: () => {
              void this.#look();
            },
          },
        ],
      },
      { focus: true, stays: true },
    );
  }

  #signedOut(lead: string): Message {
    return {
      kind: 'bad',
      lead,
      text: 'Codeforces sent a page and no answer. You may be signed out. Sign in, then load this page again: your text will be here.',
      actions: [
        {
          label: 'Sign in in a new tab',
          run: () => {
            window.open('/enter', '_blank', 'noopener');
          },
        },
      ],
    };
  }

  #sayBareCode(): void {
    const code = findCode(this.text);
    if (code) this.native.textarea.setSelectionRange(code.from, code.to);
    this.#say({
      kind: 'warn',
      lead: this.#notSent('yet'),
      text: 'Codeforces sees code outside a code block.',
      actions: [
        ...(code
          ? [
              {
                label: 'Put it in a code block',
                isMain: true,
                run: () => {
                  this.#hush();
                  this.#box(code.from, code.to);
                },
              },
            ]
          : []),
        this.#keepWriting(),
      ],
    });
  }

  /** Loads the thread once and looks for the comment, so that nobody has to post twice to be sure. */
  async #look(): Promise<void> {
    this.#hush();
    this.#drawWork('Looking…');
    let arrival: Arrival | null;
    try {
      arrival = await lookIntoThread(this.place, this.#sent ?? [], this.#sentPrints);
    } catch {
      if (this.#hasEndedMeanwhile) return;
      this.#drawWork('');
      this.#say(
        {
          kind: 'bad',
          text: `The thread did not load, so we do not know. Your text is still here. ${this.#riskOfTwice}`,
          actions: [{ ...this.#lookAgain, isMain: true }, this.#sendAnyway],
        },
        { focus: true, stays: true },
      );
      return;
    }
    if (this.#hasEndedMeanwhile) return;
    this.#drawWork('');
    if (!arrival) this.#sayNotThere();
    else if (!arrival.print) this.#sayUncertain(arrival);
    else if (restAfter(arrival.print, this.text) === null) this.#sayEarlierArrived(arrival, arrival.print);
    else await this.#sayArrived(arrival, arrival.print);
  }

  get #riskOfTwice(): string {
    return this.native.isEdit
      ? 'You can save it again: your text then replaces what is there.'
      : 'If you post now, your comment can stand there twice.';
  }

  /** Whether the text in the box went with a press, alone or with words written after it. */
  get #isSentText(): boolean {
    return this.#sentPrints.some((print) => restAfter(print, this.text) !== null);
  }

  get #lookAgain() {
    return {
      label: 'Look again',
      run: () => {
        void this.#look();
      },
    };
  }

  /** The deliberate way out of a look that gives no certain answer. */
  get #sendAnyway() {
    return {
      label: this.native.isEdit ? 'Save anyway' : 'Post anyway',
      run: () => {
        this.#looksFirst = false;
        this.post();
      },
    };
  }

  #sayNotThere(): void {
    this.#looksFirst = false;
    const isOpen = this.#watch.hasOpenPost;
    const verb = this.native.isEdit ? 'Save' : 'Post';
    const lead = this.native.isEdit ? 'The thread shows no change.' : 'It is not in the thread.';
    this.#say(
      {
        kind: 'warn',
        lead: this.#isSentText ? lead : 'Your earlier text is not in the thread.',
        text: isOpen
          ? 'Codeforces may still be working on it. Wait a little and look again, or send it again.'
          : this.#isSentText
            ? 'You can send it again.'
            : 'You can send the one in the box.',
        actions: [
          ...(isOpen ? [this.#lookAgain] : []),
          {
            label: this.#isSentText ? `${verb} again` : `${verb} this one`,
            isMain: true,
            run: () => {
              this.post();
            },
          },
        ],
      },
      { focus: true },
    );
  }

  /** Something new of this person is there and its words are others, or cannot be compared. Nothing moves on a guess. */
  #sayUncertain({ id }: Arrival): void {
    this.#say(
      {
        kind: 'warn',
        lead: this.native.isEdit ? 'Your comment has changed.' : 'There is a new comment of yours here.',
        text: `We cannot tell whether it is the text you sent. Your text is still here. ${this.#riskOfTwice}`,
        actions: [
          {
            label: 'Show it in a new tab',
            isMain: true,
            run: () => {
              window.open(`${location.pathname}${location.search}#${id}`, '_blank', 'noopener');
            },
          },
          this.#lookAgain,
          this.#sendAnyway,
        ],
      },
      { focus: true, stays: true },
    );
  }

  /** An earlier text arrived, and the box holds another one, which stays. */
  #sayEarlierArrived({ id, mark }: Arrival, print: string): void {
    this.#sentPrints = this.#sentPrints.filter((one) => one !== print);
    this.#sent = this.#sentPrints.length ? [...(this.#sent ?? []), mark] : undefined;
    this.#looksFirst = false;
    void this.keep();
    this.#say(
      {
        kind: 'ok',
        lead: 'Your earlier text is there.',
        text: `The one in the box is ${this.#isSentText ? 'not there yet' : 'another text'}. It waits here.`,
        actions: [
          {
            label: `${this.native.isEdit ? 'Save' : 'Post'} ${this.#isSentText ? 'again' : 'this one'}`,
            isMain: true,
            run: () => {
              this.post();
            },
          },
          this.#goTo(id),
        ],
      },
      { focus: true, stays: true },
    );
  }

  async #sayArrived({ id, mark }: Arrival, print: string): Promise<void> {
    this.native.textarea.readOnly = true;
    const { hasNewWords } = await this.#seenInThread(mark, print);
    if (this.#life.signal.aborted) return;
    this.#say(
      {
        kind: 'ok',
        lead: 'It is there.',
        text: `Your ${this.native.isEdit ? 'change' : 'comment'} arrived. The text is also kept under Drafts.${hasNewWords ? ' The words you wrote after it wait here.' : ''}`,
        actions: [{ ...this.#goTo(id), isMain: true }],
      },
      { focus: true },
    );
  }

  #goTo(commentId: string) {
    return {
      label: 'Go to it',
      run: () => {
        this.hooks.onPosted(commentId, this.keptId, true);
        location.hash = commentId;
        location.reload();
      },
    };
  }

  /** The form closed, or an answer came while the thread was loading. */
  get #hasEndedMeanwhile(): boolean {
    return this.#life.signal.aborted || this.#isPosted || this.#watch.isBusy || !this.#sent;
  }

  /** The words on Post while something runs; empty when the person can press again. */
  #drawWork(work: string): void {
    const isChange = work !== this.#work;
    this.#work = work;
    this.native.textarea.readOnly = this.isBusy;
    for (const button of [this.#postButton, this.#previewButton, this.#cancelButton]) {
      button.setAttribute('aria-disabled', this.isBusy ? 'true' : 'false');
    }
    this.#postButton.replaceChildren(
      ...(work
        ? [el('span', { class: 'oc-spinner' }), work]
        : [this.native.isEdit ? 'Save' : 'Post', el('kbd', { class: 'oc-kbd' }, shortcutKeys('Mod-Enter').join(''))]),
    );
    if (work && isChange) this.#announce(work);
  }

  /* ---------- drafts ---------- */

  async #openDrafts(): Promise<void> {
    if (this.#panel === 'drafts') {
      this.closePanel();
      this.#focusText();
      return;
    }
    this.closePanel();
    this.#panel = 'drafts';
    this.#draftsButton.setAttribute('aria-expanded', 'true');
    const { current, older } = await readKeptComments(this.hooks.tab, this.hooks.handle);
    if (this.#draftsButton.getAttribute('aria-expanded') !== 'true') return;
    const others = [...Object.values(current).filter(({ id }) => id !== this.keptId), ...older].sort(
      (a, b) => b.at - a.at,
    );
    const panel = draftsPanel(
      others,
      this.#guarded((comment: KeptComment) => {
        void this.#useDraft(comment);
      }),
      this.#guarded(() => {
        this.#openAccountList();
      }),
    );
    this.#low.replaceChildren(panel);
    panel.querySelector('button')?.focus({ preventScroll: true });
  }

  async #useDraft({ text, locale }: KeptComment): Promise<void> {
    const before = this.#comment();
    this.closePanel();
    if (before.text.trim() && (await setAside(before))) this.#kept = undefined;
    if (this.native.hasLanguages && (locale === 'en' || locale === 'ru')) this.#pickLocale(locale);
    this.edit(replaceRange(0, this.text.length, text));
    if (!before.text.trim()) return;
    this.#say({
      kind: 'ok',
      text: 'The draft is in. Your earlier text is kept in Drafts.',
      actions: [
        {
          label: 'Undo',
          run: () => {
            this.#hush();
            this.edit(replaceRange(0, this.text.length, before.text));
          },
        },
      ],
    });
  }

  #openAccountList(): void {
    const button = this.native.form.querySelector<HTMLElement>('.drafts-show-drafts');
    this.closePanel();
    if (button) button.click();
    else this.#say({ kind: 'info', text: 'Codeforces is still making its list ready. Try again in a few seconds.' });
  }

  /* ---------- head ---------- */

  #buildHead(): HTMLElement {
    const picture = this.native.table.querySelector<HTMLImageElement>('.avatar img');
    const avatar = picture && el('img', { class: 'oc-comment-editor__avatar', src: picture.src, alt: '' });
    if (this.#aboveButton) {
      const locale = localeOf(this.native);
      return el('div', { class: 'oc-comment-editor__who' }, [
        avatar,
        this.#aboveButton,
        el('span', { class: 'oc-comment-editor__peek', dir: 'auto', 'aria-hidden': 'true' }, this.#peekWords()),
        el(
          'button',
          {
            type: 'button',
            class: 'oc-button oc-button--sm oc-button--ghost',
            title: 'Select a part of a comment first to quote only that',
            onmousedown: (event) => {
              event.preventDefault();
            },
            onclick: this.#guarded(() => {
              const parent = this.#parentText();
              if (parent) this.quote(commentSource(parent));
            }),
          },
          [editorIcon('quote'), 'Quote'],
        ),
        el('span', { class: 'oc-comment-editor__same' }, [
          LANGUAGE[locale],
          el('span', {}, ', like the comment above'),
        ]),
      ]);
    }
    return el('div', { class: 'oc-comment-editor__who' }, [
      avatar,
      el('strong', {}, this.label),
      el('span', { class: 'oc-comment-editor__peek' }),
      this.native.hasLanguages && this.#buildLanguages(),
    ]);
  }

  #buildLanguages(): HTMLElement {
    const root = el(
      'div',
      { class: 'oc-comment-editor__languages', role: 'radiogroup', 'aria-label': 'Language of the comment' },
      (['en', 'ru'] as const).map((locale) =>
        el(
          'button',
          {
            type: 'button',
            role: 'radio',
            class: 'oc-comment-editor__language',
            'data-locale': locale,
            onclick: this.#guarded(() => {
              this.#pickLocale(locale);
            }),
          },
          `In ${LANGUAGE[locale]}`,
        ),
      ),
    );
    root.addEventListener('keydown', (event) => {
      if (!event.key.startsWith('Arrow')) return;
      event.preventDefault();
      this.#pickLocale(localeOf(this.native) === 'en' ? 'ru' : 'en', false);
      root.querySelector<HTMLElement>('[aria-checked=true]')?.focus();
    });
    this.#markLocale(root);
    return root;
  }

  #markLocale(root: HTMLElement): void {
    const locale = localeOf(this.native);
    for (const button of root.querySelectorAll<HTMLElement>('[role=radio]')) {
      const isChosen = button.dataset.locale === locale;
      button.setAttribute('aria-checked', String(isChosen));
      button.tabIndex = isChosen ? 0 : -1;
    }
  }

  #pickLocale(locale: Locale, goesToText = true): void {
    if (this.isBusy) return;
    chooseLocale(this.native, locale);
    const root = this.#top.querySelector<HTMLElement>('.oc-comment-editor__languages');
    if (root) this.#markLocale(root);
    this.#preview.textChanged();
    void this.keep();
    this.#draw();
    if (goesToText) this.#focusText();
  }

  #buildAboveButton(author: ReturnType<typeof authorOf>): HTMLButtonElement {
    return el(
      'button',
      {
        type: 'button',
        class: 'oc-comment-editor__to',
        'aria-expanded': 'false',
        'aria-label': `${this.label}. Show that comment`,
        onclick: this.#guarded(() => {
          this.#showAbove(!this.#above);
        }),
      },
      [
        el('span', {}, ['Reply to ', el('span', { class: author?.rankClass }, author?.handle ?? 'a comment')]),
        editorIcon('down', 14),
      ],
    );
  }

  /** As source, because the text of a drawn formula holds it two or three times. */
  #peekWords(): string {
    const parent = this.#parentText();
    return parent ? commentSource(parent).slice(0, 300) : '';
  }

  #parentText(): HTMLElement | null {
    return this.#parent?.querySelector<HTMLElement>('.comment-content .ttypography, .comment-content') ?? null;
  }

  /** The comment that this one answers, over the text. */
  #showAbove(isOpen: boolean): void {
    if (isOpen === !!this.#above) return;
    this.#above?.remove();
    this.#above = null;
    this.#aboveButton?.setAttribute('aria-expanded', String(isOpen));
    const source = this.#parentText();
    if (!isOpen || !source) return;
    const copy = el(
      'div',
      {
        class: 'oc-comment-editor__above ttypography',
        tabindex: 0,
        role: 'region',
        'aria-label': 'The comment you answer',
      },
      [...source.childNodes].map((node) => node.cloneNode(true)),
    );
    for (const node of copy.querySelectorAll('[id]')) node.removeAttribute('id');
    // See `editorIcon`: no svg may stand in the form.
    for (const node of copy.querySelectorAll('svg')) node.remove();
    // A copy has none of the listeners that Codeforces puts on a spoiler.
    copy.addEventListener('click', ({ target }) => {
      const title = target instanceof Element ? target.closest('.spoiler-title') : null;
      const content = title?.parentElement?.querySelector<HTMLElement>('.spoiler-content');
      if (content) content.style.display = content.style.display === 'none' ? 'block' : 'none';
    });
    this.#above = copy;
    this.#top.append(copy);
  }

  /** Shows the start of the answered comment in the head once that comment has left the screen. */
  #watchParent(signal: AbortSignal): void {
    const source = this.#parentText();
    if (!source) return;
    const observer = new IntersectionObserver(([entry]) => {
      this.#top.toggleAttribute('data-oc-away', !!entry && !entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(source);
    signal.addEventListener('abort', () => {
      observer.disconnect();
    });
  }

  /** Keeps the foot over the keyboard of a phone, which covers the page without resizing it. */
  #watchKeyboard(signal: AbortSignal): void {
    const view = window.visualViewport;
    if (!view) return;
    const fit = (): void => {
      const covered = Math.max(0, Math.round(innerHeight - view.height - view.offsetTop));
      const { form } = this.native;
      form.style.setProperty('--oc-editor-keyboard', `${covered}px`);
      form.toggleAttribute('data-oc-keyboard', covered > 120);
    };
    view.addEventListener('resize', fit, { signal });
    view.addEventListener('scroll', fit, { signal });
    signal.addEventListener('abort', () => {
      this.native.form.style.removeProperty('--oc-editor-keyboard');
      this.native.form.removeAttribute('data-oc-keyboard');
    });
  }

  #button(extra: string, shortcut: string, run: () => void): HTMLButtonElement {
    return el(
      'button',
      {
        type: 'button',
        class: `oc-button ${extra}`.trim(),
        'aria-keyshortcuts': ariaKeyShortcuts(shortcut),
        onclick: this.#guarded(run),
      },
      el('kbd', { class: 'oc-kbd' }, shortcutKeys(shortcut).join('')),
    );
  }

  #focusText(): void {
    this.native.textarea.focus({ preventScroll: true });
  }

  #guarded<A extends unknown[]>(work: (...values: A) => void): (...values: A) => void {
    return (...values) => {
      this.hooks.guard(() => {
        work(...values);
      });
    };
  }
}
