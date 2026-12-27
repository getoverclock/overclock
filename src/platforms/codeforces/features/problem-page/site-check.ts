import { type Children, el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { logError } from '@/core/features/error-log';
import { loadTabScript } from '@/platforms/codeforces/tab-scripts';

import { takesCode } from './native-form';

/** What can hold a check that a person completes. The real one is `.turnstile-container > .cf-turnstile`. */
const HOLDER = '.turnstile-container, .cf-turnstile, .g-recaptcha, .h-captcha';
const WIDGET = '.cf-turnstile, .g-recaptcha, .h-captcha';
const USUAL_ANSWERS =
  '[name="cf-turnstile-response"], [name="g-recaptcha-response"], [name="h-captcha-response"], [id^="cf-chl-widget"][id$="_response"]';
/** Fields that a wrapper around the check must not have, or the check would take them along when it moves. */
const OTHER_FIELDS = 'input:not([type="hidden"]), select, button, textarea:not([name$="-response"])';

/** Cloudflare takes an answer for 300 seconds. The rest is for the way to Codeforces. */
const ANSWER_LIVES_MS = 285_000;
/** An empty place for a check gets its widget from a script. After this, Codeforces decides whether it needs one. */
const WIDGET_COMES_WITHIN_MS = 5000;
const SLOW_MS = 12_000;
const LOOK_EVERY_MS = 200;

/** Where the site had each form that is in a card now. */
const homesOfForms = new Set<Comment>();

/**
 * True for a box of the site whose form is in the card for the check. Until the card gives the form back, nothing else
 * may move it, or show or hide its box: a frame that moves can start the check again under the person's hand.
 */
export function isHomeOfFormInCard(box: Element): boolean {
  return [...homesOfForms].some((home) => box.contains(home));
}

/** What the sentence of Codeforces says when the answer of the check is missing, old or used. */
export function isCheckRefusal(reason: string): boolean {
  return /anti-?\s?bot|captcha|turnstile|not a robot|антибот|анти-бот|капч/i.test(reason);
}

export interface SiteCheckOptions {
  readonly form: HTMLFormElement;
  /** `form`: the row stands outside the form, so the whole form comes along. `check`: the row stands in the form. */
  readonly moves: 'form' | 'check';
  /** What goes out by itself after the check, such as "Your code is sent". */
  readonly afterwards: string;
  /** The site's submit page, which opens with the code. */
  readonly submitPage: () => string;
  /** Lets the browser send the site's own form, with a change of the page. */
  readonly sendNatively: () => void;
}

export interface SiteCheck {
  /** The row for the card. It takes no room while the site asks for nothing. */
  readonly root: HTMLElement;
  /** Whether the form has a check or an empty place for one. */
  isOnPage(): boolean;
  /** Resolves with true once the form can be sent, with false when the person cancels. */
  whenAnswered(): Promise<boolean>;
  /** Notes that the answer went out. It is good for one time, so the widget is asked for a new one. */
  spend(): void;
  /** Puts everything back where the site had it. */
  release(): void;
}

/** Moves `node` without a reload of the frames in it. False when this Chrome cannot, so the frames started again. */
function moveAlive(parent: Element, node: Element, next: Node | null): boolean {
  // Chrome 133 and later.
  const { moveBefore } = parent as { moveBefore?: (node: Node, child: Node | null) => void };
  if (moveBefore && parent.isConnected && node.isConnected) {
    moveBefore.call(parent, node, next);
    return true;
  }
  parent.insertBefore(node, next);
  return false;
}

/**
 * The check against bots that Codeforces puts in its submit form for some people. The person completes the site's own
 * widget, and its answer goes out with the site's own form. When the look hides that form, the row in the card shows
 * the widget; the widget stays inside the form, where the site's scripts and its answer belong.
 */
export function followSiteCheck({ form, moves, afterwards, submitPage, sendNatively }: SiteCheckOptions): SiteCheck {
  const words = el('div', { class: 'oc-check__words', role: 'status' });
  const place = el('div', { class: 'oc-check__place' });
  const actions = el('div', { class: 'oc-check__actions' });
  const root = el('div', { class: 'oc-check', role: 'group', 'aria-label': 'Check by Cloudflare', hidden: true }, [
    words,
    place,
    actions,
  ]);
  const cameFrom = new Map<Element, Comment>();
  const firstSeen = new Map<string, number>();
  const spent = new Set<string>();
  let renewedFor: string | null = null;
  let waitingSince: number | null = null;
  /** Something else took the check out of the card while a person had to complete it. */
  let isLost = false;
  let cancel = (): void => undefined;
  let drawn = '';

  const answerFields = (): (HTMLInputElement | HTMLTextAreaElement)[] => {
    const names = [...form.querySelectorAll('[data-response-field-name]')].map(
      (widget) => `[name="${CSS.escape(widget.getAttribute('data-response-field-name') ?? '')}"]`,
    );
    return [...form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>([USUAL_ANSWERS, ...names].join())];
  };
  const holders = (): Element[] => {
    const known = [...form.querySelectorAll(HOLDER)].filter((holder) => !holder.parentElement?.closest(HOLDER));
    if (known.length) return known;
    return answerFields().flatMap(({ parentElement }) =>
      parentElement instanceof HTMLDivElement ? [parentElement] : [],
    );
  };
  const answerOnPage = (): string => answerFields().find(({ value }) => value !== '')?.value ?? '';
  const hasWidget = (): boolean => answerFields().length > 0 || form.querySelector(WIDGET) !== null;
  const isAnswered = (): boolean => {
    const answer = answerOnPage();
    if (!answer) return false;
    const now = Date.now();
    if (!firstSeen.has(answer)) firstSeen.set(answer, now);
    return !spent.has(answer) && now - (firstSeen.get(answer) ?? now) < ANSWER_LIVES_MS;
  };

  function startWidgetAgain(): void {
    loadTabScript('renew-check').catch((error: unknown) => {
      logError('problem-page', error);
    });
  }

  /** The widget of the site makes the new check. The script only calls the reset that the site calls itself. */
  function renew(): void {
    const answer = answerOnPage();
    if (renewedFor === answer) return;
    renewedFor = answer;
    startWidgetAgain();
  }

  /** The check with the elements around it that hold nothing else, so a sentence of the site beside it comes along. */
  function wholeCheck(holder: Element): Element {
    let whole = holder;
    for (let around = holder.parentElement; around instanceof HTMLDivElement; around = around.parentElement) {
      if (around === place || around.querySelector(OTHER_FIELDS)) break;
      whole = around;
    }
    return whole;
  }

  function move(node: Element, parent: Element): boolean {
    const mark = document.createComment('');
    node.before(mark);
    cameFrom.set(node, mark);
    if (node === form) homesOfForms.add(mark);
    else node.setAttribute('data-oc-check', '');
    return moveAlive(parent, node, null);
  }

  function release(): void {
    let stayedAlive = true;
    for (const [node, mark] of [...cameFrom].reverse()) {
      if (mark.parentElement) stayedAlive = moveAlive(mark.parentElement, node, mark) && stayedAlive;
      homesOfForms.delete(mark);
      mark.remove();
      node.removeAttribute('data-oc-check');
    }
    cameFrom.clear();
    if (!stayedAlive && hasWidget()) startWidgetAgain();
  }

  /** Where the site draws its form, also while the form is in the card. */
  const isSiteFormShown = (): boolean => {
    const home = cameFrom.get(form)?.parentElement ?? form;
    return moves === 'form' && home.checkVisibility({ visibilityProperty: true });
  };

  function putInPlace(): void {
    if (!root.isConnected || isLost) return;
    if (waitingSince !== null && [...cameFrom.keys()].some((node) => !place.contains(node))) {
      isLost = true;
      return;
    }
    // The form of a problem that turns out to take a file goes back at once.
    const isWanted = moves === 'check' || takesCode(form);
    if (!isWanted || isSiteFormShown()) {
      // A person may be at the check, so it stays where it is until it is done.
      if (cameFrom.size && (!isWanted || waitingSince === null)) release();
      return;
    }
    const fresh = holders().filter(
      (holder) => ![...cameFrom.keys()].some((moved) => moved !== form && moved.contains(holder)),
    );
    if (!fresh.length) return;
    root.hidden = false;
    let stayedAlive = true;
    if (moves === 'form' && !cameFrom.has(form)) stayedAlive = move(form, place);
    for (const holder of fresh) stayedAlive = move(wholeCheck(holder), moves === 'form' ? form : place) && stayedAlive;
    if (!stayedAlive) startWidgetAgain();
  }

  function button(label: string, onclick: () => void, look = ''): HTMLElement {
    return el('button', { class: `oc-button oc-button--sm ${look}`, type: 'button', onclick: byUser(onclick) }, label);
  }

  function draw(): void {
    const isShownBySite = isSiteFormShown() && !cameFrom.size;
    const isWaiting = waitingSince !== null;
    const isSlow = waitingSince !== null && Date.now() - waitingSince > SLOW_MS;
    const isDone = isAnswered();
    const isLoaded = answerFields().length > 0;
    root.hidden = !isWaiting && (isShownBySite || !holders().length || !hasWidget());
    const state = [isShownBySite, isWaiting, isSlow, isDone, isLoaded, isLost].join();
    if (state === drawn) return;
    drawn = state;
    root.toggleAttribute('data-oc-waiting', isWaiting);
    const where = isShownBySite ? 'in the Submit box of Codeforces' : 'here';
    const text: Children = isDone
      ? 'Check done.'
      : isLost && isWaiting
        ? 'The check left this box. Your code is safe. Submit it on the Submit page.'
        : isSlow && !isLoaded
          ? 'The check of Cloudflare did not load. An ad blocker or the network can stop it. Your code is safe in the box.'
          : isSlow
            ? `Complete the check ${where}. ${afterwards} right after it. If it already says Success, send the form of Codeforces.`
            : isWaiting
              ? `Complete the check ${where}. ${afterwards} right after it.`
              : 'Codeforces asks for this check first.';
    words.replaceChildren(text);
    actions.replaceChildren(
      ...(isWaiting && isShownBySite
        ? [
            button('Show the check', () => {
              form.scrollIntoView({ block: 'center', behavior: 'smooth' });
            }),
          ]
        : []),
      ...(isWaiting && (isLost || (isSlow && !isLoaded))
        ? [el('a', { class: 'oc-button oc-button--sm', href: submitPage(), target: '_blank' }, 'Open the Submit page')]
        : []),
      ...(isSlow && isLoaded && !isLost
        ? [
            button('Send with the form of Codeforces', () => {
              cancel();
              sendNatively();
            }),
          ]
        : []),
      ...(isWaiting
        ? [
            button(
              'Cancel',
              () => {
                cancel();
              },
              'oc-button--ghost',
            ),
          ]
        : []),
    );
  }

  const update = (): void => {
    isAnswered();
    putInPlace();
    draw();
  };
  const changes = new MutationObserver((records) => {
    // On the submit page the form holds the card, whose code changes with every key.
    const isOfSite = ({ target }: MutationRecord): boolean =>
      target instanceof Element && (place.contains(target) || !target.closest('.oc-submit'));
    if (records.some(isOfSite)) update();
  });
  changes.observe(form, { subtree: true, childList: true, attributeFilter: ['value', 'class'] });
  changes.observe(place, { childList: true });
  const looks = new MutationObserver(update);
  looks.observe(document.documentElement, {
    attributeFilter: ['class', 'data-oc-ds', 'data-oc-zen', 'data-oc-problem-layout'],
  });
  // The caller puts the card in the page after this returns.
  queueMicrotask(update);

  async function whenAnswered(): Promise<boolean> {
    const startedAt = Date.now();
    const canceled = new AbortController();
    cancel = () => {
      canceled.abort();
    };
    try {
      for (;;) {
        if (canceled.signal.aborted) return false;
        if (isAnswered()) return true;
        if (!hasWidget() && (!holders().length || Date.now() - startedAt > WIDGET_COMES_WITHIN_MS)) return true;
        if (waitingSince === null) {
          waitingSince = startedAt;
          update();
          root.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
        // An answer that is there and does not count is used or old.
        if (answerOnPage()) renew();
        draw();
        await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
      }
    } finally {
      waitingSince = null;
      cancel = () => undefined;
      // The look may have changed while the check had to stay where it was.
      putInPlace();
      draw();
    }
  }

  return {
    root,
    isOnPage: () => holders().length > 0 || hasWidget(),
    whenAnswered,
    spend() {
      const answer = answerOnPage();
      if (!answer) return;
      spent.add(answer);
      renew();
      draw();
    },
    release() {
      changes.disconnect();
      looks.disconnect();
      cancel();
      release();
      root.hidden = true;
    },
  };
}
